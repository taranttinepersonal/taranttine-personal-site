-- Teste de força (dinamômetro): força máxima isométrica por movimento e por lado, digitada ou lida do sensor.
-- Guardamos todas as tentativas (e não só a melhor) para o histórico e para recalcular se as regras mudarem.
-- Só ACRESCENTA uma tabela; nada existente muda. Pode rodar mais de uma vez. Rodar no SQL Editor do Supabase.
--   results: {"tests": {"extensao_joelho": {"l": [41.2, 42.0], "r": [45.1], "angle": 90, "arm": 34, "pain": false,
--             "curve": {"l": [[0, 0.3], [0.1, 12.4]]}}}, "device": "Progressor", "contexto": "dormiu 5h"}
create table if not exists public.strength_assessments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  recorded_at date not null default current_date,
  weight_kg numeric(5,2) check (weight_kg between 20 and 350),  -- peso no dia, para a força relativa
  results jsonb not null,
  general_note text,
  created_at timestamptz not null default now()
);
create index if not exists strength_assessments_client_idx on public.strength_assessments (client_id, recorded_at desc);

alter table public.strength_assessments enable row level security;
drop policy if exists "client reads own strength assessments" on public.strength_assessments;
drop policy if exists "trainer manages strength assessments" on public.strength_assessments;
create policy "client reads own strength assessments" on public.strength_assessments for select
  using (client_id = auth.uid() or is_trainer());
create policy "trainer manages strength assessments" on public.strength_assessments for all
  using (is_trainer()) with check (is_trainer());

grant select, insert, update, delete on public.strength_assessments to authenticated, service_role;
