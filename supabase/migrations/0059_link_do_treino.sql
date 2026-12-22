-- Recuperação: o aluno cola o link do treino (Garmin, Strava...) no lugar do print.
-- Pode rodar mais de uma vez. Rodar no SQL Editor do Supabase.

alter table recovery_logs add column if not exists activity_url text;
alter table recovery_logs drop constraint if exists recovery_logs_activity_url_https;
alter table recovery_logs add constraint recovery_logs_activity_url_https
  check (activity_url is null or activity_url like 'https://%');
