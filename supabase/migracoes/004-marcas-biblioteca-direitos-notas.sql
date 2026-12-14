-- Migração 004 (Fase 3): marcas (CRM), conversas e follow-ups, direitos de uso, notas fiscais e biblioteca.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Só ACRESCENTA: não apaga dados, colunas nem tabelas. Pode rodar de novo sem problema.
-- No fim aparecem 4 colunas: devem estar todas "true".
--
-- O que faz:
-- 1. Tabela marcas: cada marca uma vez só, com etapa comercial e contatos. As marcas das parcerias que
--    já existem são criadas sozinhas (agrupando nomes iguais, com ou sem acento/maiúscula).
-- 2. Cada parceria fica ligada à sua marca (marca_id), automaticamente, inclusive quando salva pelo app antigo.
-- 3. Conversas (histórico com a marca) com data de follow-up.
-- 4. Direitos de uso com prazo, vencimento e renovações (sem prazo = "prazo não informado", nunca ilimitado).
-- 5. Notas fiscais por parceria (não mexem em nenhum número de faturamento).
-- 6. Biblioteca: briefings, roteiros, referências, legendas e arquivos (pasta privada de cada usuária).
-- 7. Restaurar backup / apagar tudo passam a incluir tudo isso. Backup antigo não apaga o que é novo.

begin;

-- ---------- chave da marca: igual ao app (sem espaços nas pontas, maiúscula, sem acento) ----------
create or replace function public.chave_marca(t text) returns text
language sql immutable set search_path = public as $$
  select upper(translate(btrim(coalesce(t, '')),
    'áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ',
    'aaaaaaeeeeiiiiooooouuuucnyyAAAAAAEEEEIIIIOOOOOUUUUCNY'))
$$;

-- ---------- 1. marcas ----------
create table if not exists public.marcas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (length(btrim(nome)) > 0),
  chave text not null default '',
  etapa text not null default 'prospectar' check (etapa in ('prospectar','em_contato','negociando','proposta','parceira','sem_retorno','pausada')),
  segmento text,
  instagram text,
  site text,
  contatos jsonb not null default '[]'::jsonb check (jsonb_typeof(contatos) = 'array'),
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace function public.definir_chave_marca() returns trigger language plpgsql set search_path = public as $$
begin new.nome := btrim(new.nome); new.chave := public.chave_marca(new.nome); return new; end $$;
drop trigger if exists marcas_chave on public.marcas;
create trigger marcas_chave before insert or update of nome on public.marcas for each row execute function public.definir_chave_marca();
create unique index if not exists marcas_user_chave on public.marcas(user_id, chave);

-- ---------- 2. parceria ligada à marca ----------
alter table public.parcerias add column if not exists marca_id uuid references public.marcas(id) on delete set null;
create index if not exists parcerias_marca on public.parcerias(marca_id);

-- Marcas das parcerias que já existem (o nome usado é o da parceria mais recente).
-- Sem mexer na data de "atualizado em" das parcerias.
insert into public.marcas (user_id, nome, etapa)
select distinct on (user_id, public.chave_marca(marca)) user_id, btrim(marca), 'parceira'
  from public.parcerias where public.chave_marca(marca) <> ''
 order by user_id, public.chave_marca(marca), data_fechamento desc nulls last, created_at desc
on conflict (user_id, chave) do nothing;
alter table public.parcerias disable trigger parcerias_updated_at;
update public.parcerias p set marca_id = m.id
  from public.marcas m
 where p.marca_id is null and m.user_id = p.user_id and m.chave = public.chave_marca(p.marca);
alter table public.parcerias enable trigger parcerias_updated_at;

-- Daqui pra frente: ao salvar uma parceria (por qualquer versão do app), liga à marca pelo nome; se a marca não existe, cria.
create or replace function public.ligar_marca() returns trigger
language plpgsql security invoker set search_path = public as $$
declare k text := public.chave_marca(new.marca); m uuid;
begin
  if k = '' then new.marca_id := null; return new; end if;
  if new.marca_id is not null and exists (select 1 from public.marcas where id = new.marca_id and user_id = new.user_id and chave = k) then
    return new;
  end if;
  select id into m from public.marcas where user_id = new.user_id and chave = k;
  if m is null then
    insert into public.marcas (user_id, nome, etapa) values (new.user_id, btrim(new.marca), 'parceira')
    on conflict (user_id, chave) do update set nome = public.marcas.nome
    returning id into m;
  end if;
  new.marca_id := m;
  return new;
end $$;
drop trigger if exists parcerias_ligar_marca on public.parcerias;
create trigger parcerias_ligar_marca before insert or update of marca, marca_id on public.parcerias
  for each row execute function public.ligar_marca();

-- ---------- 3. conversas com a marca ----------
create table if not exists public.interacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  marca_id uuid not null references public.marcas(id) on delete cascade,
  parceria_id uuid references public.parcerias(id) on delete set null,
  data date not null default current_date,
  tipo text not null default 'mensagem' check (tipo in ('mensagem','email','ligacao','reuniao','proposta','outro')),
  resumo text not null check (length(btrim(resumo)) > 0),
  valor_proposto numeric(12,2) check (valor_proposto is null or valor_proposto >= 0),
  followup date,
  followup_feito boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists interacoes_marca on public.interacoes(marca_id);

-- ---------- 4. direitos de uso ----------
create table if not exists public.direitos_uso (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parceria_id uuid not null references public.parcerias(id) on delete cascade,
  conteudo_id uuid references public.conteudos(id) on delete set null,
  tipo text not null default 'anuncio' check (tipo in ('organico','anuncio','whitelisting','outro')),
  descricao text,
  inicio date,
  fim date,                       -- vazio = prazo não informado (nunca é tratado como ilimitado)
  valor numeric(12,2) check (valor is null or valor >= 0),
  renovacao_de uuid references public.direitos_uso(id) on delete set null,
  encerrado boolean not null default false,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio)
);
create index if not exists direitos_parceria on public.direitos_uso(parceria_id);

-- ---------- 5. notas fiscais ----------
create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parceria_id uuid not null references public.parcerias(id) on delete cascade,
  numero text,
  data_emissao date,
  valor numeric(12,2) check (valor is null or valor >= 0),
  link text,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notas_parceria on public.notas_fiscais(parceria_id);

-- ---------- 6. biblioteca ----------
create table if not exists public.biblioteca (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  marca_id uuid references public.marcas(id) on delete set null,
  parceria_id uuid references public.parcerias(id) on delete set null,
  tipo text not null default 'outro' check (tipo in ('briefing','roteiro','referencia','legenda','contrato','arquivo','outro')),
  titulo text not null check (length(btrim(titulo)) > 0),
  texto text,
  link text,
  arquivo_path text,
  arquivo_nome text,
  arquivo_tipo text,
  arquivo_tamanho bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists biblioteca_user on public.biblioteca(user_id);

-- Tarefas podem ser ligadas a uma marca (ex.: "responder a marca").
alter table public.tarefas add column if not exists marca_id uuid references public.marcas(id) on delete set null;

-- ---------- permissões e regras (cada usuária só vê e mexe no que é dela) ----------
revoke all on public.marcas, public.interacoes, public.direitos_uso, public.notas_fiscais, public.biblioteca from anon;
revoke truncate, trigger, references on public.marcas, public.interacoes, public.direitos_uso, public.notas_fiscais, public.biblioteca from authenticated;
grant select, insert, update, delete on public.marcas, public.interacoes, public.direitos_uso, public.notas_fiscais, public.biblioteca to authenticated;
alter table public.marcas enable row level security;
alter table public.interacoes enable row level security;
alter table public.direitos_uso enable row level security;
alter table public.notas_fiscais enable row level security;
alter table public.biblioteca enable row level security;

create or replace function public.minha_marca(m uuid) returns boolean language sql stable security invoker set search_path = public as $$
  select m is null or exists (select 1 from public.marcas x where x.id = m and x.user_id = auth.uid()) $$;
create or replace function public.minha_parceria(p uuid) returns boolean language sql stable security invoker set search_path = public as $$
  select p is null or exists (select 1 from public.parcerias x where x.id = p and x.user_id = auth.uid()) $$;

-- Renovação aponta para outro direito da mesma tabela: a conferência é feita por uma função própria
-- (só responde "é meu?" para um id; não devolve dados), para a regra não consultar a si mesma em loop.
create or replace function public.meu_direito(x uuid) returns boolean language sql stable security definer set search_path = public as $$
  select x is null or exists (select 1 from public.direitos_uso d where d.id = x and d.user_id = auth.uid()) $$;
revoke execute on function public.meu_direito(uuid) from public, anon;
grant execute on function public.meu_direito(uuid) to authenticated;

drop policy if exists "marcas proprias" on public.marcas;
create policy "marcas proprias" on public.marcas for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "interacoes proprias" on public.interacoes;
create policy "interacoes proprias" on public.interacoes for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and marca_id is not null and public.minha_marca(marca_id) and public.minha_parceria(parceria_id));
drop policy if exists "direitos proprios" on public.direitos_uso;
create policy "direitos proprios" on public.direitos_uso for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and parceria_id is not null and public.minha_parceria(parceria_id)
    and (conteudo_id is null or exists (select 1 from public.conteudos c where c.id = conteudo_id and c.user_id = auth.uid()))
    and public.meu_direito(renovacao_de));
drop policy if exists "notas proprias" on public.notas_fiscais;
create policy "notas proprias" on public.notas_fiscais for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and parceria_id is not null and public.minha_parceria(parceria_id));
drop policy if exists "biblioteca propria" on public.biblioteca;
create policy "biblioteca propria" on public.biblioteca for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.minha_marca(marca_id) and public.minha_parceria(parceria_id));
drop policy if exists "tarefas proprias" on public.tarefas;
create policy "tarefas proprias" on public.tarefas for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.minha_parceria(parceria_id) and public.minha_marca(marca_id));

do $$
declare tb text;
begin
  foreach tb in array array['marcas','interacoes','direitos_uso','notas_fiscais','biblioteca'] loop
    execute format('drop trigger if exists %I on public.%I', tb || '_updated_at', tb);
    execute format('create trigger %I before update on public.%I for each row execute function public.definir_updated_at()', tb || '_updated_at', tb);
  end loop;
end $$;

-- ---------- salvar marca (ao trocar o nome, as parcerias dela passam a mostrar o nome novo) ----------
create or replace function public.salvar_marca(m jsonb)
returns public.marcas
language plpgsql security invoker set search_path = public as $$
declare
  eu uuid := auth.uid();
  v_id uuid := coalesce(nullif(m->>'id', '')::uuid, gen_random_uuid());
  r public.marcas;
  resultado public.marcas;
begin
  if eu is null then raise exception 'Sessão expirada. Entre de novo.'; end if;
  r := jsonb_populate_record(null::public.marcas, m);
  if coalesce(btrim(r.nome), '') = '' then raise exception 'Escreva o nome da marca.'; end if;
  if exists (select 1 from public.marcas x where x.user_id = eu and x.chave = public.chave_marca(r.nome) and x.id <> v_id) then
    raise exception 'Já existe uma marca chamada "%".', btrim(r.nome);
  end if;
  insert into public.marcas as t (id, user_id, nome, etapa, segmento, instagram, site, contatos, observacoes)
  values (v_id, eu, r.nome, coalesce(r.etapa, 'prospectar'), r.segmento, r.instagram, r.site, coalesce(r.contatos, '[]'::jsonb), r.observacoes)
  on conflict (id) do update set nome = excluded.nome, etapa = excluded.etapa, segmento = excluded.segmento,
    instagram = excluded.instagram, site = excluded.site, contatos = excluded.contatos, observacoes = excluded.observacoes
  returning * into resultado;
  update public.parcerias set marca = resultado.nome where marca_id = resultado.id and marca is distinct from resultado.nome;
  return resultado;
end $$;

-- ---------- 7. restaurar backup / apagar tudo (tudo ou nada) ----------
-- Cada parte que não vier no backup (backup antigo) é mantida como está.
create or replace function public.substituir_tudo(d jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  eu uuid := auth.uid();
  n jsonb := '{}'::jsonb; k int;
  v_marcas jsonb; v_conteudos jsonb; v_tarefas jsonb; v_inter jsonb; v_dir jsonb; v_notas jsonb; v_bib jsonb;
  ids_dir uuid[];
begin
  if eu is null then raise exception 'Sessão expirada. Entre de novo.'; end if;

  v_marcas    := case when d ? 'marcas'        then coalesce(d->'marcas', '[]'::jsonb)        else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.marcas x where x.user_id = eu) end;
  v_conteudos := case when d ? 'conteudos'     then coalesce(d->'conteudos', '[]'::jsonb)     else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.conteudos x where x.user_id = eu) end;
  v_tarefas   := case when d ? 'tarefas'       then coalesce(d->'tarefas', '[]'::jsonb)       else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.tarefas x where x.user_id = eu) end;
  v_inter     := case when d ? 'interacoes'    then coalesce(d->'interacoes', '[]'::jsonb)    else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.interacoes x where x.user_id = eu) end;
  v_dir       := case when d ? 'direitos_uso'  then coalesce(d->'direitos_uso', '[]'::jsonb)  else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.direitos_uso x where x.user_id = eu) end;
  v_notas     := case when d ? 'notas_fiscais' then coalesce(d->'notas_fiscais', '[]'::jsonb) else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.notas_fiscais x where x.user_id = eu) end;
  v_bib       := case when d ? 'biblioteca'    then coalesce(d->'biblioteca', '[]'::jsonb)    else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.biblioteca x where x.user_id = eu) end;

  delete from public.tarefas where user_id = eu;
  delete from public.biblioteca where user_id = eu;
  delete from public.notas_fiscais where user_id = eu;
  delete from public.direitos_uso where user_id = eu;
  delete from public.interacoes where user_id = eu;
  delete from public.conteudos where user_id = eu;
  delete from public.pagamentos where user_id = eu;
  delete from public.parcerias where user_id = eu;
  delete from public.marcas where user_id = eu;

  insert into public.marcas (id, user_id, nome, etapa, segmento, instagram, site, contatos, observacoes, created_at)
  select coalesce(x.id, gen_random_uuid()), eu, x.nome, coalesce(x.etapa, 'prospectar'), x.segmento, x.instagram, x.site,
         coalesce(x.contatos, '[]'::jsonb), x.observacoes, coalesce(x.created_at, now())
    from jsonb_populate_recordset(null::public.marcas, v_marcas) x
   where coalesce(btrim(x.nome), '') <> ''
  on conflict (user_id, chave) do nothing;
  get diagnostics k = row_count; n := n || jsonb_build_object('marcas', k);

  -- A marca de cada parceria é ligada pelo nome (gatilho ligar_marca).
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
  get diagnostics k = row_count; n := n || jsonb_build_object('parcerias', k);

  insert into public.pagamentos (id, user_id, parceria_id, valor, data, observacao, created_at)
  select coalesce(g.id, gen_random_uuid()), eu, g.parceria_id, g.valor, g.data, g.observacao, coalesce(g.created_at, now())
  from jsonb_populate_recordset(null::public.pagamentos, coalesce(d->'pagamentos', '[]'::jsonb)) g;
  get diagnostics k = row_count; n := n || jsonb_build_object('pagamentos', k);

  insert into public.conteudos (id, user_id, parceria_id, tipo, titulo, etapa,
    gravacao_prevista, entrega_prevista, postagem_prevista, postado_em, link, observacoes, ordem, created_at,
    postagem_hora, rede, legenda)
  select coalesce(c.id, gen_random_uuid()), eu, c.parceria_id, coalesce(c.tipo, 'video'), c.titulo, coalesce(c.etapa, 'a_fazer'),
    c.gravacao_prevista, c.entrega_prevista, c.postagem_prevista, c.postado_em, c.link, c.observacoes, c.ordem, coalesce(c.created_at, now()),
    c.postagem_hora, c.rede, c.legenda
  from jsonb_populate_recordset(null::public.conteudos, v_conteudos) c
  where exists (select 1 from public.parcerias p where p.id = c.parceria_id and p.user_id = eu);
  get diagnostics k = row_count; n := n || jsonb_build_object('conteudos', k);

  insert into public.interacoes (id, user_id, marca_id, parceria_id, data, tipo, resumo, valor_proposto, followup, followup_feito, created_at)
  select coalesce(i.id, gen_random_uuid()), eu, i.marca_id,
    case when exists (select 1 from public.parcerias p where p.id = i.parceria_id and p.user_id = eu) then i.parceria_id end,
    coalesce(i.data, current_date), coalesce(i.tipo, 'mensagem'), i.resumo, i.valor_proposto, i.followup, coalesce(i.followup_feito, false), coalesce(i.created_at, now())
  from jsonb_populate_recordset(null::public.interacoes, v_inter) i
  where exists (select 1 from public.marcas m where m.id = i.marca_id and m.user_id = eu) and coalesce(btrim(i.resumo), '') <> '';
  get diagnostics k = row_count; n := n || jsonb_build_object('interacoes', k);

  select coalesce(array_agg(x.id), '{}') into ids_dir from jsonb_populate_recordset(null::public.direitos_uso, v_dir) x
   where exists (select 1 from public.parcerias p where p.id = x.parceria_id and p.user_id = eu);
  insert into public.direitos_uso (id, user_id, parceria_id, conteudo_id, tipo, descricao, inicio, fim, valor, renovacao_de, encerrado, observacoes, created_at)
  select x.id, eu, x.parceria_id,
    case when exists (select 1 from public.conteudos c where c.id = x.conteudo_id and c.user_id = eu) then x.conteudo_id end,
    coalesce(x.tipo, 'anuncio'), x.descricao, x.inicio, x.fim, x.valor,
    null,
    coalesce(x.encerrado, false), x.observacoes, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.direitos_uso, v_dir) x
  where x.id = any(ids_dir);
  get diagnostics k = row_count; n := n || jsonb_build_object('direitos_uso', k);
  -- Renovações: ligadas depois que todos os direitos já existem.
  update public.direitos_uso d set renovacao_de = x.renovacao_de
    from jsonb_populate_recordset(null::public.direitos_uso, v_dir) x
   where d.id = x.id and d.user_id = eu and x.renovacao_de = any(ids_dir) and x.renovacao_de <> x.id;

  insert into public.notas_fiscais (id, user_id, parceria_id, numero, data_emissao, valor, link, observacao, created_at)
  select coalesce(x.id, gen_random_uuid()), eu, x.parceria_id, x.numero, x.data_emissao, x.valor, x.link, x.observacao, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.notas_fiscais, v_notas) x
  where exists (select 1 from public.parcerias p where p.id = x.parceria_id and p.user_id = eu);
  get diagnostics k = row_count; n := n || jsonb_build_object('notas_fiscais', k);

  insert into public.biblioteca (id, user_id, marca_id, parceria_id, tipo, titulo, texto, link, arquivo_path, arquivo_nome, arquivo_tipo, arquivo_tamanho, created_at)
  select coalesce(x.id, gen_random_uuid()), eu,
    case when exists (select 1 from public.marcas m where m.id = x.marca_id and m.user_id = eu) then x.marca_id end,
    case when exists (select 1 from public.parcerias p where p.id = x.parceria_id and p.user_id = eu) then x.parceria_id end,
    coalesce(x.tipo, 'outro'), x.titulo, x.texto, x.link, x.arquivo_path, x.arquivo_nome, x.arquivo_tipo, x.arquivo_tamanho, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.biblioteca, v_bib) x
  where coalesce(btrim(x.titulo), '') <> '';
  get diagnostics k = row_count; n := n || jsonb_build_object('biblioteca', k);

  insert into public.tarefas (id, user_id, titulo, data, hora, parceria_id, marca_id, feita, feita_em, observacoes, created_at)
  select coalesce(t.id, gen_random_uuid()), eu, t.titulo, t.data, t.hora,
    case when exists (select 1 from public.parcerias p where p.id = t.parceria_id and p.user_id = eu) then t.parceria_id end,
    case when exists (select 1 from public.marcas m where m.id = t.marca_id and m.user_id = eu) then t.marca_id end,
    coalesce(t.feita, false), t.feita_em, t.observacoes, coalesce(t.created_at, now())
  from jsonb_populate_recordset(null::public.tarefas, v_tarefas) t;
  get diagnostics k = row_count; n := n || jsonb_build_object('tarefas', k);

  return n;
end $$;

-- ---------- quem pode chamar cada função ----------
revoke execute on function public.salvar_marca(jsonb), public.substituir_tudo(jsonb) from public, anon;
grant execute on function public.salvar_marca(jsonb), public.substituir_tudo(jsonb) to authenticated;

-- ---------- arquivos da biblioteca: pasta privada (só existe no Supabase) ----------
-- Cada usuária só lê e grava dentro da pasta com o próprio id. Limite de 20 MB por arquivo.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit) values ('biblioteca', 'biblioteca', false, 20971520)
    on conflict (id) do update set public = false, file_size_limit = 20971520;
    execute 'drop policy if exists "biblioteca: pasta propria" on storage.objects';
    execute $p$create policy "biblioteca: pasta propria" on storage.objects for all to authenticated
      using (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'biblioteca' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $$;

-- ---------- tempo real ----------
do $$
declare tb text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tb in array array['marcas','interacoes','direitos_uso','notas_fiscais','biblioteca'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tb) then
        execute format('alter publication supabase_realtime add table public.%I', tb);
      end if;
    end loop;
  end if;
end $$;

commit;

-- Avisa a API que as tabelas e funções mudaram.
notify pgrst, 'reload schema';

-- Conferência: as quatro precisam dar true.
select to_regclass('public.marcas') is not null and to_regclass('public.biblioteca') is not null as tem_tabelas,
       not exists (select 1 from public.parcerias where marca_id is null and public.chave_marca(marca) <> '') as parcerias_ligadas,
       exists (select 1 from pg_proc where proname = 'salvar_marca') and exists (select 1 from pg_proc where proname = 'substituir_tudo' and prosrc like '%biblioteca%') as funcoes_ok,
       (select count(*) = 0 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets')
         or exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'biblioteca: pasta propria') as arquivos_ok;
