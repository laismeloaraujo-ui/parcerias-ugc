-- Banco de dados para as etapas 2 e 3 (Supabase / PostgreSQL).
-- Rodar uma vez em: Supabase > SQL Editor > New query > colar > Run.
-- Cada linha tem user_id (dona). As regras RLS fazem cada usuária ver e editar só o que é dela.

create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text,
  plano text not null default 'gratuito' check (plano in ('gratuito','pago')),  -- assinatura futura
  assinatura_ate date,
  criado_em timestamptz not null default now()
);

create table if not exists public.parcerias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  marca text not null,
  formato text check (formato in ('paga','permuta','hibrida')),
  data_fechamento date not null,
  data_aproximada text,            -- ex.: 'JUL/AGO' quando a planilha só tinha o mês
  plataforma text,
  qtd_videos int, qtd_stories int, qtd_fotos int,
  produto_prevista date, produto_efetiva date, produto_recebido boolean not null default false,
  entrega_prevista date, entrega_efetiva date,
  pagamento_previsto date,         -- datas efetivas ficam na tabela pagamentos
  valor_produto numeric(12,2),     -- permuta: nunca é faturamento
  cache_contratado numeric(12,2),  -- o que foi combinado em dinheiro
  recorrencia text check (recorrencia in ('novo','recorrente')),
  status text not null default 'Fechada' check (status in ('Fechada','Aguardando produto','Produto recebido','Em produção','Aguardando aprovação','Entregue','Aguardando pagamento','Finalizada','Cancelada')),
  cupom text, link text, observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Recebimentos em dinheiro: vários por parceria (parciais), sem duplicar o contratado.
create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parceria_id uuid not null references public.parcerias(id) on delete cascade,
  valor numeric(12,2) not null check (valor > 0),
  data date,
  observacao text,
  created_at timestamptz not null default now()
);

create index if not exists parcerias_user_data on public.parcerias(user_id, data_fechamento);
create index if not exists pagamentos_parceria on public.pagamentos(parceria_id);

-- Só usuárias logadas acessam as tabelas pela API (e as regras abaixo limitam às próprias linhas).
revoke all on public.perfis, public.parcerias, public.pagamentos from anon;
grant select, insert, update, delete on public.perfis, public.parcerias, public.pagamentos to authenticated;

alter table public.perfis enable row level security;
alter table public.parcerias enable row level security;
alter table public.pagamentos enable row level security;

create policy "perfil proprio" on public.perfis for all using (id = auth.uid()) with check (id = auth.uid());
create policy "parcerias proprias" on public.parcerias for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "pagamentos proprios" on public.pagamentos for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.parcerias p where p.id = parceria_id and p.user_id = auth.uid()));

-- Cria o perfil automaticamente quando uma usuária nova se cadastra.
create or replace function public.criar_perfil() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.perfis (id) values (new.id) on conflict do nothing; return new; end; $$;
drop trigger if exists ao_criar_usuaria on auth.users;
create trigger ao_criar_usuaria after insert on auth.users for each row execute function public.criar_perfil();
