-- Consultório de bolso: registro de cada consulta de nutrição (só o treinador vê).
-- Uma linha por consulta. Fica como rascunho enquanto você conduz e vira "concluida" ao fechar.
--   medidas   = {peso, cintura, quadril, gordura, obs}
--   citacoes  = [{id, frase, ref}]  (estudos do Radar usados na conversa, copiados como foto do momento)
--   acoes     = [{texto, feito}]    (os combinados da consulta)
--   notas     = anotações privadas, nunca vão para o resumo do paciente
create table if not exists consultas (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references profiles(id) on delete cascade,
  data date not null default current_date,
  status text not null default 'rascunho' check (status in ('rascunho', 'concluida')),
  queixa text not null default '',
  objetivo text not null default '',
  medidas jsonb not null default '{}'::jsonb,
  notas text not null default '',
  citacoes jsonb not null default '[]'::jsonb,
  acoes jsonb not null default '[]'::jsonb,
  orientacoes text not null default '',
  retorno date,
  concluida_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists consultas_client_data on consultas (client_id, data desc);
create index if not exists consultas_retorno on consultas (retorno) where status = 'concluida';

alter table consultas enable row level security;

create policy "trainer manages consultas" on consultas for all using (is_trainer()) with check (is_trainer());
