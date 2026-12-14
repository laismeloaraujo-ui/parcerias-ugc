-- Migração 006 (Fase 5): planos e limites (sem cobrança) + revisão de segurança.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Só ACRESCENTA: não apaga dados. Pode rodar de novo sem problema.
-- No fim aparecem 5 colunas: devem estar todas "true".
--
-- O que faz:
-- 1. Tabela planos: o que cada plano libera e os limites. Os valores do plano gratuito são um ponto de
--    partida e mudam com uma linha de SQL (não precisa mexer no app).
-- 2. Todas as contas que já existem ficam no plano "fundadora": tudo liberado, sem limite e sem prazo.
--    Contas novas começam no "gratuito". A usuária não consegue trocar o próprio plano (só o servidor).
-- 3. Os limites são conferidos NO BANCO (não só na tela):
--    - quantidade de parcerias;
--    - metas mensais;
--    - envio de arquivos para a biblioteca.
-- 4. Revisão de segurança: garante regras (RLS) em todas as tabelas e nenhum acesso sem login.
-- Não existe cobrança nem assinatura: o campo "assinatura_ate" só fica pronto para o futuro.

begin;

-- ---------- 1. planos ----------
create table if not exists public.planos (
  id text primary key,
  nome text not null,
  descricao text,
  limites jsonb not null default '{}'::jsonb,    -- número máximo; sem a chave (ou null) = sem limite
  recursos jsonb not null default '{}'::jsonb,   -- true/false; sem a chave = liberado
  ordem int not null default 0
);
insert into public.planos (id, nome, descricao, limites, recursos, ordem) values
  ('gratuito', 'Gratuito', 'Para começar: parcerias, agenda, tarefas, produção, finanças e marcas.',
     '{"parcerias": 30}', '{"metas": false, "arquivos": false}', 1),
  ('pago', 'Completo', 'Tudo liberado: parcerias sem limite, metas e arquivos na biblioteca.', '{}', '{}', 2),
  ('fundadora', 'Fundadora', 'Conta da criadora do app: tudo liberado, sem limite e sem prazo.', '{}', '{}', 3)
on conflict (id) do nothing;   -- rodar de novo não desfaz ajustes feitos depois

revoke all on public.planos from anon;
revoke insert, update, delete, truncate, trigger, references on public.planos from authenticated;
grant select on public.planos to authenticated;
alter table public.planos enable row level security;
drop policy if exists "planos: todos leem" on public.planos;
create policy "planos: todos leem" on public.planos for select to authenticated using (true);

-- ---------- 2. plano de cada conta ----------
alter table public.perfis drop constraint if exists perfis_plano_check;
alter table public.perfis drop constraint if exists perfis_plano_fk;
alter table public.perfis add constraint perfis_plano_fk foreign key (plano) references public.planos(id);
-- Toda conta tem perfil (contas antigas podem não ter).
insert into public.perfis (id) select id from auth.users on conflict (id) do nothing;
-- Contas criadas até hoje = fundadora (só se estiverem no gratuito; não rebaixa ninguém).
-- A data fixa garante que rodar de novo no futuro não dá o plano fundadora para contas novas.
update public.perfis set plano = 'fundadora' where plano = 'gratuito' and criado_em < '2026-12-15';
-- Atenção: se as migrações 004 ou 005 forem rodadas de novo, rode esta (006) depois delas.

-- Plano em vigor: "pago" com assinatura vencida volta a valer como gratuito. Sem perfil = gratuito.
create or replace function public.plano_atual() returns public.planos
language sql stable security invoker set search_path = public as $$
  select pl.* from public.planos pl
   where pl.id = coalesce((
     select case when p.plano = 'pago' and p.assinatura_ate is not null and p.assinatura_ate < current_date then 'gratuito' else p.plano end
       from public.perfis p where p.id = auth.uid()), 'gratuito')
$$;
create or replace function public.recurso_liberado(r text) returns boolean
language sql stable security invoker set search_path = public as $$
  select coalesce(((select recursos from public.plano_atual()) ->> r)::boolean, true)
$$;
create or replace function public.limite_do_plano(r text) returns int
language sql stable security invoker set search_path = public as $$
  select ((select limites from public.plano_atual()) ->> r)::int
$$;
-- Para o app mostrar o plano e o que ele libera.
create or replace function public.meu_plano() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('id', pl.id, 'nome', pl.nome, 'descricao', pl.descricao, 'limites', pl.limites, 'recursos', pl.recursos,
    'contratado', (select plano from public.perfis where id = auth.uid()),
    'assinatura_ate', (select assinatura_ate from public.perfis where id = auth.uid()))
  from public.plano_atual() pl
$$;

-- ---------- 3. limites conferidos no banco ----------
-- Parcerias: ao criar uma nova, confere o limite do plano.
create or replace function public.conferir_limite_parcerias() returns trigger
language plpgsql security invoker set search_path = public as $$
declare lim int := public.limite_do_plano('parcerias'); n int;
begin
  if lim is not null and new.user_id = auth.uid() then
    select count(*) into n from public.parcerias where user_id = new.user_id;
    if n >= lim then
      raise exception 'Seu plano permite até % parcerias. Para cadastrar mais, é preciso o plano Completo.', lim using errcode = 'P0001', hint = 'limite_plano';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists parcerias_limite_plano on public.parcerias;
create trigger parcerias_limite_plano before insert on public.parcerias for each row execute function public.conferir_limite_parcerias();

-- Metas: só se o plano libera.
drop policy if exists "metas proprias" on public.metas;
create policy "metas proprias" on public.metas for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.recurso_liberado('metas'));

-- Biblioteca: textos e links sempre; arquivo enviado só se o plano libera.
drop policy if exists "biblioteca propria" on public.biblioteca;
create policy "biblioteca propria" on public.biblioteca for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.minha_marca(marca_id) and public.minha_parceria(parceria_id)
    and (arquivo_path is null or public.recurso_liberado('arquivos')));

-- Pasta de arquivos: ver e apagar os próprios sempre; enviar só se o plano libera.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "biblioteca: pasta propria" on storage.objects';
    execute 'drop policy if exists "biblioteca: ver e apagar" on storage.objects';
    execute 'drop policy if exists "biblioteca: apagar" on storage.objects';
    execute 'drop policy if exists "biblioteca: enviar" on storage.objects';
    execute 'drop policy if exists "biblioteca: atualizar" on storage.objects';
    execute $p$create policy "biblioteca: ver e apagar" on storage.objects for select to authenticated
      using (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "biblioteca: apagar" on storage.objects for delete to authenticated
      using (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy "biblioteca: enviar" on storage.objects for insert to authenticated
      with check (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text and public.recurso_liberado('arquivos'))$p$;
    execute $p$create policy "biblioteca: atualizar" on storage.objects for update to authenticated
      using (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text and public.recurso_liberado('arquivos'))$p$;
  end if;
end $$;

-- ---------- 4. revisão de segurança ----------
-- Nenhuma tabela do app acessível sem login; regras ligadas em todas.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on public.%I from anon', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
-- Funções: só usuárias logadas chamam (exceto o "ping" que mantém o banco acordado).
revoke execute on function public.plano_atual(), public.recurso_liberado(text), public.limite_do_plano(text), public.meu_plano(),
  public.conferir_limite_parcerias() from public, anon;
grant execute on function public.plano_atual(), public.recurso_liberado(text), public.limite_do_plano(text), public.meu_plano() to authenticated;
-- A usuária lê o próprio perfil e muda só o nome (plano e assinatura só pelo servidor).
revoke insert, update, delete on public.perfis from authenticated;
grant select on public.perfis to authenticated;
grant update (nome) on public.perfis to authenticated;

commit;

notify pgrst, 'reload schema';

-- Conferência: as cinco precisam dar true.
select
  exists (select 1 from public.planos where id = 'fundadora') as tem_planos,
  not exists (select 1 from public.perfis where plano = 'gratuito') and not exists (select 1 from auth.users u where not exists (select 1 from public.perfis p where p.id = u.id)) as contas_fundadora,
  not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) as rls_em_todas,
  not exists (select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public') as sem_acesso_anonimo,
  not exists (select 1 from pg_tables t where schemaname = 'public' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)) as regras_em_todas;
