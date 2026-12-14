-- Migração 005 (Fase 4): metas mensais.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Só ACRESCENTA: não apaga dados, colunas nem tabelas. Pode rodar de novo sem problema.
-- No fim aparecem 3 colunas: devem estar todas "true".
--
-- O que faz:
-- 1. Tabela metas: uma meta por mês e por tipo (faturamento, contratos, marcas novas, vídeos
--    produzidos, vídeos publicados, propostas, parcerias pagas). O resultado NÃO é gravado:
--    o app calcula na hora a partir dos dados reais.
-- 2. Restaurar backup / apagar tudo passam a incluir as metas. Backup antigo não apaga as metas.

begin;

create table if not exists public.metas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),   -- sempre o dia 1 do mês
  tipo text not null check (tipo in ('faturamento','contratos','novas_marcas','videos_produzidos','videos_publicados','propostas','parcerias_pagas')),
  valor numeric(12,2) not null check (valor > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, mes, tipo)
);

revoke all on public.metas from anon;
revoke truncate, trigger, references on public.metas from authenticated;
grant select, insert, update, delete on public.metas to authenticated;
alter table public.metas enable row level security;
drop policy if exists "metas proprias" on public.metas;
create policy "metas proprias" on public.metas for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop trigger if exists metas_updated_at on public.metas;
create trigger metas_updated_at before update on public.metas for each row execute function public.definir_updated_at();

-- ---------- restaurar backup / apagar tudo (agora com as metas) ----------
create or replace function public.substituir_tudo(d jsonb)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  eu uuid := auth.uid();
  n jsonb := '{}'::jsonb; k int;
  v_marcas jsonb; v_conteudos jsonb; v_tarefas jsonb; v_inter jsonb; v_dir jsonb; v_notas jsonb; v_bib jsonb; v_metas jsonb;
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

  v_metas     := case when d ? 'metas'         then coalesce(d->'metas', '[]'::jsonb)         else (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.metas x where x.user_id = eu) end;

  delete from public.metas where user_id = eu;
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

  insert into public.metas (id, user_id, mes, tipo, valor, created_at)
  select coalesce(x.id, gen_random_uuid()), eu, date_trunc('month', x.mes)::date, x.tipo, x.valor, coalesce(x.created_at, now())
  from jsonb_populate_recordset(null::public.metas, v_metas) x
  where x.mes is not null and x.valor is not null
  on conflict (user_id, mes, tipo) do nothing;
  get diagnostics k = row_count; n := n || jsonb_build_object('metas', k);

  return n;
end $$;

revoke execute on function public.substituir_tudo(jsonb) from public, anon;
grant execute on function public.substituir_tudo(jsonb) to authenticated;

-- ---------- tempo real ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'metas') then
    alter publication supabase_realtime add table public.metas;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';

-- Conferência: as três precisam dar true.
select to_regclass('public.metas') is not null as tem_metas,
       exists (select 1 from pg_policies where tablename = 'metas' and policyname = 'metas proprias') as regras_ok,
       exists (select 1 from pg_proc where proname = 'substituir_tudo' and prosrc like '%public.metas%') as backup_ok;
