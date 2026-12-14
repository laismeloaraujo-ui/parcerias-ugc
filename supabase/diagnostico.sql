-- Diagnóstico do banco: SÓ LÊ, não altera nada.
-- Supabase > SQL Editor > New query > colar > Run. Depois copie o resultado (uma tabela com 1 coluna "item") e envie.
-- Não mostra marcas, valores nem e-mails: só a estrutura e as contagens.

select item from (
  select 1 o, 'TABELA ' || table_name || ': ' || string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) item
    from information_schema.columns where table_schema = 'public' group by table_name
  union all
  select 2, 'RLS ' || relname || ': ' || case when relrowsecurity then 'ligado' else 'DESLIGADO' end
    from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all
  select 3, 'REGRA ' || tablename || ' / ' || policyname || ' / ' || cmd || ' / using: ' || coalesce(qual, '-') || ' / check: ' || coalesce(with_check, '-')
    from pg_policies where schemaname = 'public'
  union all
  select 4, 'PERMISSAO ' || grantee || ' ' || table_name || ': ' || string_agg(privilege_type, ',' order by privilege_type)
    from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated')
    group by grantee, table_name
  union all
  select 5, 'FUNCAO ' || p.proname || case when p.prosecdef then ' (security definer)' else '' end
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all
  select 6, 'GATILHO ' || event_object_schema || '.' || event_object_table || ': ' || trigger_name
    from information_schema.triggers where event_object_schema in ('public', 'auth')
  union all select 7, 'CONTAGEM usuarias: ' || count(*) from auth.users
  union all select 7, 'CONTAGEM perfis: ' || count(*) from public.perfis
  union all select 7, 'CONTAGEM parcerias: ' || count(*) from public.parcerias
  union all select 7, 'CONTAGEM pagamentos: ' || count(*) from public.pagamentos
  union all select 7, 'CONTAGEM parcerias por usuaria: ' || string_agg(n::text, ', ') from (select count(*) n from public.parcerias group by user_id) x
  union all select 7, 'CONTAGEM pagamentos orfaos (parceria de outra dona): ' || count(*)
    from public.pagamentos g join public.parcerias p on p.id = g.parceria_id where p.user_id <> g.user_id
) t order by o, item;
