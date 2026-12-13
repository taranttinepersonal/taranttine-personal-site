-- Programa de estudo do treinador (fichas da linha carnívora em /admin/estudo/).
-- Uma linha por ficha: status (l = li, v = revisei), nota e marcações de
-- marca-texto em jsonb [{s, e, c}] (offsets no texto da ficha, cor g/r/b/p/y).
create table study_progress (
  user_id uuid not null references profiles(id) on delete cascade,
  ficha text not null,
  status text not null default '',
  nota text not null default '',
  hl jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, ficha)
);

alter table study_progress enable row level security;

create policy "trainer manages own study" on study_progress for all
  using (user_id = auth.uid() and is_trainer())
  with check (user_id = auth.uid() and is_trainer());
