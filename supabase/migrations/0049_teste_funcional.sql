-- Teste funcional (triagem de movimento): 7 padrões pontuados de 0 a 3 (0 = dor), com lado esquerdo/direito
-- nos testes bilaterais. Guardamos as notas brutas (e não só o total) para o histórico e para recalcular os
-- corretivos se as regras mudarem. Só ACRESCENTA uma tabela; nada existente muda.
--   results: {"agachamento": {"s": 2, "pain": false}, "barreira": {"l": 2, "r": 3, "pain": false}, ...}
create table if not exists functional_assessments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  recorded_at date not null default current_date,
  results jsonb not null,
  total smallint,                 -- soma das 7 notas finais (só quando os 7 testes foram feitos)
  general_note text,
  created_at timestamptz not null default now()
);
create index if not exists functional_assessments_client_idx on functional_assessments (client_id, recorded_at desc);

alter table functional_assessments enable row level security;
drop policy if exists "client reads own functional assessments" on functional_assessments;
drop policy if exists "trainer manages functional assessments" on functional_assessments;
create policy "client reads own functional assessments" on functional_assessments for select
  using (client_id = auth.uid() or is_trainer());
create policy "trainer manages functional assessments" on functional_assessments for all
  using (is_trainer()) with check (is_trainer());
