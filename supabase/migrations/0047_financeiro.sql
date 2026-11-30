-- Financeiro do treinador: planos (mensalidade fixa), cobranças, pacotes de aulas avulsas e chave Pix.
-- Só o treinador enxerga (RLS). Só ACRESCENTA tabelas e uma função; nada existente muda.
create table if not exists fin_settings (
  id smallint primary key default 1 check (id = 1),
  pix_key text,
  pix_name text,
  updated_at timestamptz not null default now()
);

-- Plano com mensalidade fixa. start_month/end_month = primeiro dia do mês (end_month nulo = em vigor).
create table if not exists fin_plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  tier text not null default 'padrao' check (tier in ('padrao', 'premium', 'online', 'outro')),
  amount numeric(10,2) not null check (amount > 0),
  due_day smallint not null check (due_day between 1 and 31),
  per_week smallint check (per_week between 1 and 7),
  start_month date not null,
  end_month date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists fin_plans_client_idx on fin_plans (client_id);

-- Pacote de aulas avulsas. O uso é calculado pela agenda (veio / faltou sem direito a reposição).
--  scope: 'todas' = qualquer aula do aluno desconta · 'avulsas' = só treinos avulsos (aluno que também tem plano)
create table if not exists fin_packages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  total_classes smallint not null check (total_classes between 1 and 500),
  price numeric(10,2) not null check (price >= 0),
  purchased_on date not null,
  expires_on date,
  scope text not null default 'todas' check (scope in ('todas', 'avulsas')),
  closed boolean not null default false,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists fin_packages_client_idx on fin_packages (client_id);

-- Ajuste manual do saldo (delta +1 = usou uma aula · -1 = devolveu uma aula)
create table if not exists fin_package_adjusts (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references fin_packages(id) on delete cascade,
  delta smallint not null check (delta <> 0),
  on_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists fin_charges (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  plan_id uuid references fin_plans(id) on delete set null,
  package_id uuid references fin_packages(id) on delete set null,
  kind text not null check (kind in ('mensalidade', 'pacote', 'avulso')),
  description text not null,
  competence date not null,
  due_date date not null,
  amount numeric(10,2) not null check (amount >= 0),
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'cancelado')),
  paid_on date,
  paid_amount numeric(10,2),
  method text check (method in ('pix', 'dinheiro', 'cartao', 'transferencia', 'outro')),
  note text,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists fin_charges_plan_month_uq on fin_charges (plan_id, competence) where plan_id is not null and kind = 'mensalidade';
create index if not exists fin_charges_due_idx on fin_charges (due_date);
create index if not exists fin_charges_competence_idx on fin_charges (competence);

alter table fin_settings enable row level security;
alter table fin_plans enable row level security;
alter table fin_packages enable row level security;
alter table fin_package_adjusts enable row level security;
alter table fin_charges enable row level security;
drop policy if exists "trainer manages fin settings" on fin_settings;
drop policy if exists "trainer manages fin plans" on fin_plans;
drop policy if exists "trainer manages fin packages" on fin_packages;
drop policy if exists "trainer manages fin adjusts" on fin_package_adjusts;
drop policy if exists "trainer manages fin charges" on fin_charges;
create policy "trainer manages fin settings" on fin_settings for all using (is_trainer()) with check (is_trainer());
create policy "trainer manages fin plans" on fin_plans for all using (is_trainer()) with check (is_trainer());
create policy "trainer manages fin packages" on fin_packages for all using (is_trainer()) with check (is_trainer());
create policy "trainer manages fin adjusts" on fin_package_adjusts for all using (is_trainer()) with check (is_trainer());
create policy "trainer manages fin charges" on fin_charges for all using (is_trainer()) with check (is_trainer());

-- Cria as mensalidades do mês para os planos em vigor (alunos ativos). Idempotente: o que já existe
-- (pago, cancelado ou editado) não é recriado nem alterado.
create or replace function fin_generate(p_month date) returns integer
language plpgsql as $$
declare
  m date := date_trunc('month', p_month)::date;
  last_day int := extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::int;
  n integer;
begin
  with ins as (
    insert into fin_charges (client_id, plan_id, kind, description, competence, due_date, amount)
    select pl.client_id, pl.id, 'mensalidade', pl.name, m, m + (least(pl.due_day, last_day) - 1), pl.amount
    from fin_plans pl
    join profiles p on p.id = pl.client_id and p.active
    where pl.start_month <= m and (pl.end_month is null or pl.end_month >= m)
    on conflict (plan_id, competence) where plan_id is not null and kind = 'mensalidade' do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;
