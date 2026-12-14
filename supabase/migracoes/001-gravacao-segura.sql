-- Migração 001 (Fase 0): gravação segura e travas para o futuro SaaS.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Não apaga dados nem colunas. Pode rodar de novo sem problema.
--
-- O que faz:
-- 1. salvar_parceria(): grava a parceria e os recebimentos dela de uma vez só.
--    Se algo falhar no meio, nada muda (antes, os recebimentos podiam sumir).
-- 2. substituir_tudo(): "Restaurar backup" e "Apagar tudo" também viram tudo-ou-nada.
-- 3. perfis: a usuária pode ler o próprio perfil e mudar só o nome (não o plano).
-- 4. updated_at da parceria passa a ser preenchido pelo próprio banco.
-- 5. ping(): usado pela rotina do GitHub que impede o projeto de pausar.

begin;

-- ---------- 1. salvar parceria + recebimentos (tudo ou nada) ----------
create or replace function public.salvar_parceria(p jsonb, pags jsonb default '[]'::jsonb)
returns public.parcerias
language plpgsql
security invoker            -- roda com as permissões da usuária: as regras RLS continuam valendo
set search_path = public
as $$
declare
  eu uuid := auth.uid();
  v_id uuid := coalesce(nullif(p->>'id', '')::uuid, gen_random_uuid());
  r public.parcerias;
  resultado public.parcerias;
begin
  if eu is null then raise exception 'Sessão expirada. Entre de novo.'; end if;
  if jsonb_typeof(coalesce(pags, '[]'::jsonb)) <> 'array' then raise exception 'Recebimentos inválidos.'; end if;

  r := jsonb_populate_record(null::public.parcerias, p);

  insert into public.parcerias as t (
    id, user_id, marca, formato, data_fechamento, data_aproximada, plataforma,
    qtd_videos, qtd_stories, qtd_fotos,
    produto_prevista, produto_efetiva, produto_recebido,
    entrega_prevista, entrega_efetiva, pagamento_previsto,
    valor_produto, cache_contratado, recorrencia, status,
    cupom, link, observacoes, created_at, updated_at)
  values (
    v_id, eu, r.marca, r.formato, r.data_fechamento, r.data_aproximada, r.plataforma,
    r.qtd_videos, r.qtd_stories, r.qtd_fotos,
    r.produto_prevista, r.produto_efetiva, coalesce(r.produto_recebido, false),
    r.entrega_prevista, r.entrega_efetiva, r.pagamento_previsto,
    r.valor_produto, r.cache_contratado, r.recorrencia, coalesce(r.status, 'Fechada'),
    r.cupom, r.link, r.observacoes, coalesce(r.created_at, now()), now())
  on conflict (id) do update set
    marca = excluded.marca, formato = excluded.formato, data_fechamento = excluded.data_fechamento,
    data_aproximada = excluded.data_aproximada, plataforma = excluded.plataforma,
    qtd_videos = excluded.qtd_videos, qtd_stories = excluded.qtd_stories, qtd_fotos = excluded.qtd_fotos,
    produto_prevista = excluded.produto_prevista, produto_efetiva = excluded.produto_efetiva,
    produto_recebido = excluded.produto_recebido,
    entrega_prevista = excluded.entrega_prevista, entrega_efetiva = excluded.entrega_efetiva,
    pagamento_previsto = excluded.pagamento_previsto,
    valor_produto = excluded.valor_produto, cache_contratado = excluded.cache_contratado,
    recorrencia = excluded.recorrencia, status = excluded.status,
    cupom = excluded.cupom, link = excluded.link, observacoes = excluded.observacoes,
    updated_at = now()
  returning * into resultado;

  -- Recebimentos: tira os que saíram da lista, atualiza os que ficaram e cria os novos.
  delete from public.pagamentos g
   where g.parceria_id = v_id
     and g.id not in (select (x->>'id')::uuid from jsonb_array_elements(pags) x where nullif(x->>'id', '') is not null);

  insert into public.pagamentos as t (id, user_id, parceria_id, valor, data, observacao)
  select coalesce(nullif(x->>'id', '')::uuid, gen_random_uuid()), eu, v_id,
         (x->>'valor')::numeric, nullif(x->>'data', '')::date, nullif(x->>'observacao', '')
    from jsonb_array_elements(pags) x
  on conflict (id) do update set
    parceria_id = excluded.parceria_id, valor = excluded.valor, data = excluded.data, observacao = excluded.observacao;

  return resultado;
end;
$$;

-- ---------- 2. restaurar backup / apagar tudo (tudo ou nada) ----------
create or replace function public.substituir_tudo(d jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  eu uuid := auth.uid();
  n_parc int; n_pag int;
begin
  if eu is null then raise exception 'Sessão expirada. Entre de novo.'; end if;

  delete from public.pagamentos where user_id = eu;
  delete from public.parcerias where user_id = eu;

  insert into public.parcerias (
    id, user_id, marca, formato, data_fechamento, data_aproximada, plataforma,
    qtd_videos, qtd_stories, qtd_fotos,
    produto_prevista, produto_efetiva, produto_recebido,
    entrega_prevista, entrega_efetiva, pagamento_previsto,
    valor_produto, cache_contratado, recorrencia, status,
    cupom, link, observacoes, created_at, updated_at)
  select coalesce(r.id, gen_random_uuid()), eu, r.marca, r.formato, r.data_fechamento, r.data_aproximada, r.plataforma,
    r.qtd_videos, r.qtd_stories, r.qtd_fotos,
    r.produto_prevista, r.produto_efetiva, coalesce(r.produto_recebido, false),
    r.entrega_prevista, r.entrega_efetiva, r.pagamento_previsto,
    r.valor_produto, r.cache_contratado, r.recorrencia, coalesce(r.status, 'Fechada'),
    r.cupom, r.link, r.observacoes, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
  from jsonb_populate_recordset(null::public.parcerias, coalesce(d->'parcerias', '[]'::jsonb)) r;
  get diagnostics n_parc = row_count;

  insert into public.pagamentos (id, user_id, parceria_id, valor, data, observacao, created_at)
  select coalesce(g.id, gen_random_uuid()), eu, g.parceria_id, g.valor, g.data, g.observacao, coalesce(g.created_at, now())
  from jsonb_populate_recordset(null::public.pagamentos, coalesce(d->'pagamentos', '[]'::jsonb)) g;
  get diagnostics n_pag = row_count;

  return jsonb_build_object('parcerias', n_parc, 'pagamentos', n_pag);
end;
$$;

-- ---------- 3. perfis: só o nome é editável pela usuária ----------
drop policy if exists "perfil proprio" on public.perfis;
drop policy if exists "perfil: ler o proprio" on public.perfis;
drop policy if exists "perfil: editar o proprio" on public.perfis;
create policy "perfil: ler o proprio" on public.perfis for select using (id = auth.uid());
create policy "perfil: editar o proprio" on public.perfis for update using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.perfis from authenticated;
grant select on public.perfis to authenticated;
grant update (nome) on public.perfis to authenticated;   -- plano e assinatura_ate só mudam pelo servidor

-- ---------- 4. updated_at automático ----------
create or replace function public.definir_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end; $$;
drop trigger if exists parcerias_updated_at on public.parcerias;
create trigger parcerias_updated_at before update on public.parcerias
  for each row execute function public.definir_updated_at();

-- ---------- 5. ping (mantém o projeto acordado) ----------
create or replace function public.ping() returns int language sql stable set search_path = public as $$ select 1 $$;

-- ---------- tira permissões que o app não usa (o Supabase dá por padrão) ----------
-- TRUNCATE ignora as regras RLS; nenhuma usuária precisa dele.
revoke truncate, trigger, references on public.perfis, public.parcerias, public.pagamentos from anon, authenticated;

-- ---------- quem pode chamar cada função ----------
revoke execute on function public.salvar_parceria(jsonb, jsonb), public.substituir_tudo(jsonb),
  public.definir_updated_at(), public.criar_perfil(), public.ping() from public, anon;
grant execute on function public.salvar_parceria(jsonb, jsonb), public.substituir_tudo(jsonb) to authenticated;
grant execute on function public.ping() to anon, authenticated;

commit;

-- Para conferir depois: deve aparecer "ok".
select 'ok' as resultado;
