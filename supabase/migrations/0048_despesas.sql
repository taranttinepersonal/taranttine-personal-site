-- Despesas do treinador: contas fixas (que se repetem todo mês) e os lançamentos de cada mês.
-- Cobre gastos do negócio (plataforma, estúdio, material...) e pessoais. Só o treinador enxerga (RLS).
-- Só ACRESCENTA tabelas e uma função; nada existente muda.

-- Conta fixa: gera um lançamento por mês. start_month/end_month = primeiro dia do mês (end_month nulo = em vigor).
create table if not exists exp_recurring (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  scope text not null default 'negocio' check (scope in ('negocio', 'pessoal')),
  amount numeric(10,2) not null check (amount > 0),
  amount_usd numeric(10,2) check (amount_usd is null or amount_usd >= 0),
  due_day smallint not null check (due_day between 1 and 31),
  start_month date not null,
  end_month date,
  note text,
  created_at timestamptz not null default now()
);

-- Lançamento: um gasto de um mês. recurring_id preenchido = veio de uma conta fixa.
--  status: pendente (a pagar) · pago · cancelado (conta fixa pulada naquele mês; não é gerada de novo)
create table if not exists exp_items (
  id uuid primary key default gen_random_uuid(),
  recurring_id uuid references exp_recurring(id) on delete set null,
  name text not null,
  category text not null,
  scope text not null default 'negocio' check (scope in ('negocio', 'pessoal')),
  amount numeric(10,2) not null check (amount >= 0),
  amount_usd numeric(10,2) check (amount_usd is null or amount_usd >= 0),
  competence date not null,
  due_date date not null,
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'cancelado')),
  paid_on date,
  paid_amount numeric(10,2),
  method text check (method in ('pix', 'dinheiro', 'cartao', 'transferencia', 'outro')),
  note text,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists exp_items_recurring_month_uq on exp_items (recurring_id, competence) where recurring_id is not null;
create index if not exists exp_items_due_idx on exp_items (due_date);
create index if not exists exp_items_competence_idx on exp_items (competence);

alter table exp_recurring enable row level security;
alter table exp_items enable row level security;
drop policy if exists "trainer manages exp recurring" on exp_recurring;
drop policy if exists "trainer manages exp items" on exp_items;
create policy "trainer manages exp recurring" on exp_recurring for all using (is_trainer()) with check (is_trainer());
create policy "trainer manages exp items" on exp_items for all using (is_trainer()) with check (is_trainer());

-- Cria os lançamentos do mês para as contas fixas em vigor. Idempotente: o que já existe
-- (pago, cancelado ou editado) não é recriado nem alterado.
create or replace function exp_generate(p_month date) returns integer
language plpgsql as $$
declare
  m date := date_trunc('month', p_month)::date;
  last_day int := extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::int;
  n integer;
begin
  with ins as (
    insert into exp_items (recurring_id, name, category, scope, amount, amount_usd, competence, due_date)
    select r.id, r.name, r.category, r.scope, r.amount, r.amount_usd, m, m + (least(r.due_day, last_day) - 1)
    from exp_recurring r
    where r.start_month <= m and (r.end_month is null or r.end_month >= m)
    on conflict (recurring_id, competence) where recurring_id is not null do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;
