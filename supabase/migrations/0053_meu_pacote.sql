-- "Meu pacote" no app do aluno. As tabelas fin_* e agenda_* são só do treinador (RLS); o aluno lê apenas os
-- dados DELE, por esta função (security definer): pacotes do novo modelo, horários fixos, atendimentos (sem observações,
-- só a marca "Viagem"), cobranças dos pacotes e a chave Pix. Devolve null se ele não tem pacote. Só ACRESCENTA uma função.
create or replace function my_cycle_package() returns jsonb
language sql stable security definer set search_path = public as $$
  with packs as (
    select p.id, p.client_id, p.total_classes, p.per_week, p.price, p.price_per_class, p.purchased_on, p.closed, p.renews_id
    from fin_packages p
    where p.client_id = auth.uid() and p.cycle and not p.closed
    order by p.purchased_on desc
    limit 4
  )
  select case when not exists (select 1 from packs) then null else jsonb_build_object(
    'packs', (select jsonb_agg(to_jsonb(k) order by k.purchased_on) from packs k),
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('client_id', s.client_id, 'weekday', s.weekday, 'start_time', s.start_time,
                'valid_from', s.valid_from, 'valid_until', s.valid_until, 'active', s.active, 'kind', s.kind)), '[]'::jsonb)
              from agenda_slots s where s.client_id = auth.uid() and s.kind = 'treino' and s.active),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'client_id', e.client_id, 'kind', e.kind, 'status', e.status,
                'generates_credit', e.generates_credit, 'makeup_for', e.makeup_for, 'on_date', e.on_date, 'start_time', e.start_time,
                'note', case when e.note ilike '%viag%' then 'Viagem' else null end)), '[]'::jsonb)
              from agenda_events e
              where e.client_id = auth.uid() and e.kind in ('treino', 'reposicao') and e.on_date >= (select min(purchased_on) from packs)),
    'charges', (select coalesce(jsonb_agg(jsonb_build_object('package_id', c.package_id, 'status', c.status, 'due_date', c.due_date,
                'amount', c.amount, 'paid_on', c.paid_on)), '[]'::jsonb)
              from fin_charges c where c.package_id in (select id from packs) and c.status <> 'cancelado'),
    'pix', (select jsonb_build_object('key', f.pix_key, 'name', f.pix_name) from fin_settings f where f.id = 1)
  ) end;
$$;
revoke all on function my_cycle_package() from public;
grant execute on function my_cycle_package() to authenticated;
