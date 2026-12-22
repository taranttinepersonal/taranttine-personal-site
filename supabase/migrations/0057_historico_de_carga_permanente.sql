-- Histórico de carga permanente: apagar ou trocar um exercício na ficha deixa de apagar as cargas.
-- Cada registro passa a guardar qual foi o exercício e em qual treino ele foi feito.
-- Pode rodar mais de uma vez. Rodar no SQL Editor do Supabase.

alter table load_history add column if not exists exercise_id text references exercises(id);
alter table load_history add column if not exists day_label text;
alter table load_history add column if not exists day_title text;

create or replace function load_history_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.workout_exercise_id is not null then
    if new.exercise_id is null then
      select exercise_id into new.exercise_id from workout_exercises where id = new.workout_exercise_id;
    end if;
    if new.day_label is null then
      -- "ARQ" é o arquivo dos exercícios trocados, não é um treino
      select d.label, d.title into new.day_label, new.day_title
        from workout_exercises w
        join workout_days d on d.id = coalesce(w.extra_day_id, w.workout_day_id)
       where w.id = new.workout_exercise_id and d.label <> 'ARQ';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists load_history_snapshot on load_history;
create trigger load_history_snapshot before insert or update on load_history
  for each row execute function load_history_snapshot();

-- preenche os registros que já existem (o gatilho acima faz o trabalho)
update load_history set exercise_id = exercise_id where exercise_id is null or day_label is null;

-- remover da ficha passa a só desligar o registro, sem apagar
alter table load_history alter column workout_exercise_id drop not null;
alter table load_history drop constraint if exists load_history_workout_exercise_id_fkey;
alter table load_history add constraint load_history_workout_exercise_id_fkey
  foreign key (workout_exercise_id) references workout_exercises(id) on delete set null;

-- o mesmo para as marcações de "feito" (frequência)
alter table workout_completions alter column workout_exercise_id drop not null;
alter table workout_completions drop constraint if exists workout_completions_workout_exercise_id_fkey;
alter table workout_completions add constraint workout_completions_workout_exercise_id_fkey
  foreign key (workout_exercise_id) references workout_exercises(id) on delete set null;
