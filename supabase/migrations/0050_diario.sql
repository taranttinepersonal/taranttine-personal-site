-- Diário do dia a dia (alimentação adaptada, treino, trabalho e bem-estar).
-- Uma linha por aluno por dia; respostas em jsonb (campos em
-- app/js/lib/diario.js). profiles.diario libera a aba no app.
alter table profiles add column diario boolean not null default false;

create table daily_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  data date not null,
  respostas jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (client_id, data)
);
create index on daily_logs (client_id, data desc);

alter table daily_logs enable row level security;

create policy "client and trainer manage daily logs" on daily_logs for all
  using (client_id = auth.uid() or is_trainer())
  with check (client_id = auth.uid() or is_trainer());
