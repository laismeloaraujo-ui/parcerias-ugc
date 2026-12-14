-- Migração 003 (Fase 2): calendário editorial. Conteúdos ganham horário de postagem, rede e legenda.
-- Rodar UMA vez em: Supabase > SQL Editor > New query > colar > Run.
-- Só ACRESCENTA colunas: não apaga dados. Pode rodar de novo sem problema.
-- No fim aparecem 3 colunas: devem estar todas "true".

begin;

alter table public.conteudos add column if not exists postagem_hora time;
alter table public.conteudos add column if not exists rede text;
alter table public.conteudos add column if not exists legenda text;

-- ---------- 3. salvar parceria + recebimentos + conteúdos (tudo ou nada) ----------
-- conts = null: não mexe nos conteúdos (o app antigo continua funcionando).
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

    -- Campos novos (hora, rede, legenda): se a lista vier de uma versão antiga do app, sem eles, mantém o que já estava gravado.
    insert into public.conteudos as t (id, user_id, parceria_id, tipo, titulo, etapa,
      gravacao_prevista, entrega_prevista, postagem_prevista, postado_em, link, observacoes, ordem,
      postagem_hora, rede, legenda)
    select coalesce(c.id, gen_random_uuid()), eu, v_id, coalesce(c.tipo, 'video'), c.titulo, coalesce(c.etapa, 'a_fazer'),
           c.gravacao_prevista, c.entrega_prevista, c.postagem_prevista, c.postado_em, c.link, c.observacoes, c.ordem,
           case when x ? 'postagem_hora' then c.postagem_hora else (select a.postagem_hora from public.conteudos a where a.id = c.id) end,
           case when x ? 'rede' then c.rede else (select a.rede from public.conteudos a where a.id = c.id) end,
           case when x ? 'legenda' then c.legenda else (select a.legenda from public.conteudos a where a.id = c.id) end
      from jsonb_array_elements(conts) x, jsonb_populate_record(null::public.conteudos, x) c
    on conflict (id) do update set
      parceria_id = excluded.parceria_id, tipo = excluded.tipo, titulo = excluded.titulo, etapa = excluded.etapa,
      gravacao_prevista = excluded.gravacao_prevista, entrega_prevista = excluded.entrega_prevista,
      postagem_prevista = excluded.postagem_prevista, postado_em = excluded.postado_em,
      link = excluded.link, observacoes = excluded.observacoes, ordem = excluded.ordem,
      postagem_hora = excluded.postagem_hora, rede = excluded.rede, legenda = excluded.legenda;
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
    gravacao_prevista, entrega_prevista, postagem_prevista, postado_em, link, observacoes, ordem, created_at,
    postagem_hora, rede, legenda)
  select coalesce(c.id, gen_random_uuid()), eu, c.parceria_id, coalesce(c.tipo, 'video'), c.titulo, coalesce(c.etapa, 'a_fazer'),
    c.gravacao_prevista, c.entrega_prevista, c.postagem_prevista, c.postado_em, c.link, c.observacoes, c.ordem, coalesce(c.created_at, now()),
    c.postagem_hora, c.rede, c.legenda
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

commit;

-- Avisa a API que as tabelas e funções mudaram.
notify pgrst, 'reload schema';

-- Conferência: as três precisam dar true.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conteudos' and column_name = 'legenda') as tem_legenda,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conteudos' and column_name = 'postagem_hora') as tem_horario,
       exists (select 1 from pg_proc where proname = 'salvar_parceria' and pronargs = 3 and prosrc like '%legenda%') as funcao_atualizada;
