-- Recuperação: o que o relógio mostra de manhã e depois do treino.
-- O aluno digita (e pode anexar o print); o treinador vê tudo. source='garmin' fica
-- reservado para quando o envio automático for aprovado.
-- Pode rodar mais de uma vez. Rodar no SQL Editor do Supabase.

create table if not exists recovery_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('manha', 'treino')),
  recorded_on date not null default current_date,
  sleep_hours numeric(4,2) check (sleep_hours between 0 and 16),
  sleep_score smallint check (sleep_score between 0 and 100),
  hrv smallint check (hrv between 0 and 300),
  body_battery smallint check (body_battery between 0 and 100),
  resting_hr smallint check (resting_hr between 25 and 150),
  duration_min smallint check (duration_min between 1 and 600),
  avg_hr smallint check (avg_hr between 40 and 230),
  max_hr smallint check (max_hr between 40 and 240),
  rpe smallint check (rpe between 0 and 10),
  note text,
  print_path text,
  source text not null default 'manual' check (source in ('manual', 'garmin')),
  created_at timestamptz not null default now(),
  unique (client_id, kind, recorded_on)
);
create index if not exists recovery_logs_client_date on recovery_logs (client_id, recorded_on desc);

alter table recovery_logs enable row level security;
drop policy if exists "client manages own recovery logs" on recovery_logs;
create policy "client manages own recovery logs" on recovery_logs for all
  using (client_id = auth.uid() or is_trainer())
  with check (client_id = auth.uid() or is_trainer());

-- autorização do aluno para enviar esses dados (uma por aluno)
create table if not exists recovery_consents (
  client_id uuid primary key references profiles(id) on delete cascade,
  versao text not null,
  accepted_at timestamptz not null default now(),
  user_agent text
);
alter table recovery_consents enable row level security;
drop policy if exists "client manages own recovery consent" on recovery_consents;
create policy "client manages own recovery consent" on recovery_consents for all
  using (client_id = auth.uid() or is_trainer())
  with check (client_id = auth.uid() or is_trainer());

-- prints do relógio (privado: só o dono da pasta e o treinador)
insert into storage.buckets (id, name, public) values ('wearable-prints', 'wearable-prints', false)
on conflict (id) do nothing;

drop policy if exists "wearable prints read" on storage.objects;
create policy "wearable prints read" on storage.objects for select
  using (bucket_id = 'wearable-prints' and ((storage.foldername(name))[1] = auth.uid()::text or is_trainer()));
drop policy if exists "wearable prints upload" on storage.objects;
create policy "wearable prints upload" on storage.objects for insert
  with check (bucket_id = 'wearable-prints' and ((storage.foldername(name))[1] = auth.uid()::text or is_trainer()));
drop policy if exists "wearable prints delete" on storage.objects;
create policy "wearable prints delete" on storage.objects for delete
  using (bucket_id = 'wearable-prints' and ((storage.foldername(name))[1] = auth.uid()::text or is_trainer()));
