-- Protocolo de acompanhamento da carnívora / base animal (só o treinador vê).
-- Uma linha por paciente.
--   inicio  = semana 0 do protocolo
--   linha   = 'adaptada' (base animal adaptada) ou 'estrita' (carnívora estrita)
--   dados   = { checks: {<marco>: 'AAAA-MM-DD'}, triagem: {...}, regra_doce, nota, decisao: {valor, nota, em} }
create table if not exists protocolo_carnivora (
  client_id uuid primary key references profiles(id) on delete cascade,
  inicio date,
  linha text not null default 'adaptada' check (linha in ('adaptada', 'estrita')),
  dados jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table protocolo_carnivora enable row level security;

create policy "trainer manages protocolo carnivora" on protocolo_carnivora for all using (is_trainer()) with check (is_trainer());
