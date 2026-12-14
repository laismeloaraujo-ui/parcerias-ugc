-- Migração 002 (Fase 1): conteúdos (cada vídeo/story/foto com etapa e datas), tarefas e sincronização em tempo real.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Só ACRESCENTA: não apaga dados, colunas nem tabelas. Pode rodar de novo sem problema.
--
-- O que faz:
-- 1. Tabela conteudos: cada entrega de uma parceria (vídeo, story, foto) com etapa e datas.
-- 2. Tabela tarefas: lembretes que você cria (as pendências automáticas são calculadas pelo app, não ficam gravadas).
-- 3. salvar_parceria() passa a gravar também os conteúdos da parceria, tudo de uma vez.
-- 4. substituir_tudo() (restaurar backup / apagar tudo) passa a incluir conteúdos e tarefas.
--    Backup antigo (sem conteúdos/tarefas) não apaga os que já existem.
-- 5. Tempo real: uma mudança feita no celular aparece no computador sem recarregar.

begin;

-- ---------- 1. conteúdos ----------
create table if not exists public.conteudos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parceria_id uuid not null references public.parcerias(id) on delete cascade,
  tipo text not null default 'video' check (tipo in ('video','story','foto','outro')),
  titulo text,
  etapa text not null default 'a_fazer' check (etapa in ('a_fazer','roteiro','gravacao','edicao','aprovacao','ajustes','aprovado','postado')),
  gravacao_prevista date,
  entrega_prevista date,
  postagem_prevista date,
  postado_em date,
  link text,
  observacoes text,
  ordem int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conteudos_parceria on public.conteudos(parceria_id);
create index if not exists conteudos_user on public.conteudos(user_id);

-- ---------- 2. tarefas ----------
create table if not exists public.tarefas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) > 0),
  data date,
  hora time,
  parceria_id uuid references public.parcerias(id) on delete set null,
  feita boolean not null default false,
  feita_em timestamptz,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tarefas_user_data on public.tarefas(user_id, data);

-- ---------- permissões e regras (cada usuária só vê e mexe no que é dela) ----------
revoke all on public.conteudos, public.tarefas from anon;
revoke truncate, trigger, references on public.conteudos, public.tarefas from authenticated;
grant select, insert, update, delete on public.conteudos, public.tarefas to authenticated;
alter table public.conteudos enable row level security;
alter table public.tarefas enable row level security;

drop policy if exists "conteudos proprios" on public.conteudos;
create policy "conteudos proprios" on public.conteudos for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.parcerias p where p.id = parceria_id and p.user_id = auth.uid()));
drop policy if exists "tarefas proprias" on public.tarefas;
create policy "tarefas proprias" on public.tarefas for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and (parceria_id is null or exists (select 1 from public.parcerias p where p.id = parceria_id and p.user_id = auth.uid())));

drop trigger if exists conteudos_updated_at on public.conteudos;
create trigger conteudos_updated_at before update on public.conteudos for each row execute function public.definir_updated_at();
drop trigger if exists tarefas_updated_at on public.tarefas;
create trigger tarefas_updated_at before update on public.tarefas for each row execute function public.definir_updated_at();

-- ---------- 3. salvar parceria + recebimentos + conteúdos (tudo ou nada) ----------
-- conts = null: não mexe nos conteúdos (o app antigo continua funcionando).
drop function if exists public.salvar_parceria(jsonb, jsonb);
create or replace function public.salvar_parceria(p jsonb, pags jsonb default '[]'::jsonb, conts jsonb default null)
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
  if conts is not null and jsonb_typeof(conts) <> 'array' then raise exception 'Conteúdos inválidos.'; end if;
  pags := coalesce(pags, '[]'::jsonb);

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

  -- Conteúdos: mesma lógica, só quando a lista vem junto.
  if conts is not null then
    delete from public.conteudos c
     where c.parceria_id = v_id
       and c.id not in (select (x->>'id')::uuid from jsonb_array_elements(conts) x where nullif(x->>'id', '') is not null);

    insert into public.conteudos as t (id, user_id, parceria_id, tipo, titulo, etapa,
      gravacao_prevista, entrega_prevista, postagem_prevista, postado_em, link, observacoes, ordem)
    select coalesce(c.id, gen_random_uuid()), eu, v_id, coalesce(c.tipo, 'video'), c.titulo, coalesce(c.etapa, 'a_fazer'),
           c.gravacao_prevista, c.entrega_prevista, c.postagem_prevista, c.postado_em, c.link, c.observacoes, c.ordem
      from jsonb_populate_recordset(null::public.conteudos, conts) c
    on conflict (id) do update set
      parceria_id = excluded.parceria_id, tipo = excluded.tipo, titulo = excluded.titulo, etapa = excluded.etapa,
      gravacao_prevista = excluded.gravacao_prevista, entrega_prevista = excluded.entrega_prevista,
      postagem_prevista = excluded.postagem_prevista, postado_em = excluded.postado_em,
      link = excluded.link, observacoes = excluded.observacoes, ordem = excluded.ordem;
  end if;

  return resultado;
end;
$$;

-- ---------- 4. restaurar backup / apagar tudo (tudo ou nada) ----------
create or replace function public.substituir_tudo(d jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  eu uuid := auth.uid();
  n_parc int; n_pag int; n_cont int; n_tar int;
  v_conteudos jsonb;
  v_tarefas jsonb;
begin
  if eu is null then raise exception 'Sessão expirada. Entre de novo.'; end if;

  -- Backup antigo (sem conteúdos ou sem tarefas): mantém os que já existem.
  -- Os de parcerias que não estão no backup somem (conteúdo) ou ficam sem parceria (tarefa).
  if d ? 'conteudos' then v_conteudos := coalesce(d->'conteudos', '[]'::jsonb);
  else select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_conteudos from public.conteudos c where c.user_id = eu;
  end if;
  if d ? 'tarefas' then v_tarefas := coalesce(d->'tarefas', '[]'::jsonb);
  else select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_tarefas from public.tarefas t where t.user_id = eu;
  end if;

  delete from public.tarefas where user_id = eu;
  delete from public.conteudos where user_id = eu;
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

  insert into public.conteudos (id, user_id, parceria_id, tipo, titulo, etapa,
    gravacao_prevista, entrega_prevista, postagem_prevista, postado_em, link, observacoes, ordem, created_at)
  select coalesce(c.id, gen_random_uuid()), eu, c.parceria_id, coalesce(c.tipo, 'video'), c.titulo, coalesce(c.etapa, 'a_fazer'),
    c.gravacao_prevista, c.entrega_prevista, c.postagem_prevista, c.postado_em, c.link, c.observacoes, c.ordem, coalesce(c.created_at, now())
  from jsonb_populate_recordset(null::public.conteudos, v_conteudos) c
  where exists (select 1 from public.parcerias p where p.id = c.parceria_id and p.user_id = eu);
  get diagnostics n_cont = row_count;

  insert into public.tarefas (id, user_id, titulo, data, hora, parceria_id, feita, feita_em, observacoes, created_at)
  select coalesce(t.id, gen_random_uuid()), eu, t.titulo, t.data, t.hora,
    case when exists (select 1 from public.parcerias p where p.id = t.parceria_id and p.user_id = eu) then t.parceria_id end,
    coalesce(t.feita, false), t.feita_em, t.observacoes, coalesce(t.created_at, now())
  from jsonb_populate_recordset(null::public.tarefas, v_tarefas) t;
  get diagnostics n_tar = row_count;

  return jsonb_build_object('parcerias', n_parc, 'pagamentos', n_pag, 'conteudos', n_cont, 'tarefas', n_tar);
end;
$$;

-- ---------- quem pode chamar cada função ----------
revoke execute on function public.salvar_parceria(jsonb, jsonb, jsonb), public.substituir_tudo(jsonb) from public, anon;
grant execute on function public.salvar_parceria(jsonb, jsonb, jsonb), public.substituir_tudo(jsonb) to authenticated;

-- ---------- 5. tempo real (só existe no Supabase; cada usuária só recebe as próprias mudanças) ----------
do $$
declare tb text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tb in array array['parcerias','pagamentos','conteudos','tarefas'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tb) then
        execute format('alter publication supabase_realtime add table public.%I', tb);
      end if;
    end loop;
  end if;
end $$;

commit;

-- Avisa a API que as tabelas e funções mudaram.
notify pgrst, 'reload schema';

-- Para conferir depois: deve aparecer "ok".
select 'ok' as resultado;
