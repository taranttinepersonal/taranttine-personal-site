-- Pacote de aulas com semana extra (modelo de cobrança a partir de jan/2027).
-- Reaproveita fin_packages: só ACRESCENTA colunas. Pacote "ciclo" = N aulas (frequência × 4 semanas) pagas adiantado;
-- o fim do pacote é calculado pela agenda (última aula consumida), e falta avisada é reposta na semana extra.
--  cycle: pacote do novo modelo (false = pacote avulso antigo, que continua funcionando igual)
--  per_week: aulas por semana do aluno (define o limite de reposições na semana extra)
--  price_per_class: valor da aula neste pacote (controle de reajuste gradual)
--  renews_id: pacote anterior que este renova (a data de início/vencimento acompanha o fim do anterior)
alter table fin_packages add column if not exists cycle boolean not null default false;
alter table fin_packages add column if not exists per_week smallint check (per_week between 1 and 7);
alter table fin_packages add column if not exists price_per_class numeric(10,2) check (price_per_class >= 0);
alter table fin_packages add column if not exists renews_id uuid references fin_packages(id) on delete set null;
create index if not exists fin_packages_cycle_idx on fin_packages (cycle) where cycle;
