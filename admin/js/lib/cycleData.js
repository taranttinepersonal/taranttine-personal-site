// Leitura e gravação dos pacotes de aulas com semana extra (a conta fica em app/js/lib/packageCycle.js).
import { supabase } from '../../../app/js/supabaseClient.js';
import { addDays, toIso } from '../../../app/js/lib/agenda.js';
import { monthOf, shortDate } from '../../../app/js/lib/finance.js';
import { projectCycle, nextStartAfter } from '../../../app/js/lib/packageCycle.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingCycle = (e) => !!e && (['42703', '42P01', 'PGRST204', 'PGRST205'].includes(e.code) || /cycle|per_week|price_per_class|renews_id|fin_/.test(e.message || ''));
export const todayIso = () => toIso(new Date());

async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export const loadClients = () => all(() => supabase.from('profiles').select('id, full_name, phone, active').eq('role', 'client').order('full_name'));
export const loadCyclePacks = () => all(() => supabase.from('fin_packages').select('*').eq('cycle', true).order('purchased_on').order('id'));
export const loadSettings = async () => must(await supabase.from('fin_settings').select('*').eq('id', 1))[0] || null;
export const loadPlans = () => all(() => supabase.from('fin_plans').select('*').order('start_month'));
export const loadPackCharges = (packIds) => packIds.length ? all(() => supabase.from('fin_charges').select('*').in('package_id', packIds).order('due_date')) : Promise.resolve([]);
export const loadSlots = (clientIds) => clientIds.length ? all(() => supabase.from('agenda_slots').select('*').in('client_id', clientIds).eq('kind', 'treino').order('weekday')) : Promise.resolve([]);
// todos os atendimentos dos alunos desde o início do pacote mais antigo (qualquer status, pois falta/aviso/cancelamento mudam a conta)
export function loadEvents(clientIds, since) {
  if (!clientIds.length) return Promise.resolve([]);
  return all(() => supabase.from('agenda_events').select('id, client_id, kind, status, generates_credit, makeup_for, note, slot_id, on_date, start_time')
    .in('client_id', clientIds).in('kind', ['treino', 'reposicao']).gte('on_date', since).order('on_date').order('id'));
}
// viagens do aluno (desmarcou com observação "viagem") pra conferir o limite de 2 por ano
export const loadTrips = (clientId, from) => all(() => supabase.from('agenda_events').select('id, on_date, note, status')
  .eq('client_id', clientId).eq('status', 'desmarcou').ilike('note', '%viag%').gte('on_date', from).order('on_date'));

// ---- escrita ----
export async function createCharge(row) { return must(await supabase.from('fin_charges').insert(row).select('*').single()); }
export async function updateCharge(id, patch) { must(await supabase.from('fin_charges').update(patch).eq('id', id).select('id')); }
export const markPaid = (id, { paidOn, method, amount }) => updateCharge(id, { status: 'pago', paid_on: paidOn, method: method || null, paid_amount: amount });
export const reopenCharge = (id) => updateCharge(id, { status: 'pendente', paid_on: null, method: null, paid_amount: null, notified_at: null });
export async function updatePack(id, patch) { must(await supabase.from('fin_packages').update(patch).eq('id', id).select('id')); }

export const packName = (classes, from, to) => `Pacote ${classes} aulas · ${shortDate(from)}${to ? ` a ${shortDate(to)}` : ''}`;

// Cria o pacote do novo modelo + a cobrança (vence no vencimento informado). Se a cobrança falhar, não deixa pacote sem cobrança.
export async function createCyclePack({ clientId, classes, perWeek, pricePerClass, start, dueDate, renewsId = null, paid = null }) {
  const amount = Math.round(classes * pricePerClass * 100) / 100;
  const p = must(await supabase.from('fin_packages').insert({
    client_id: clientId, name: packName(classes, start), total_classes: classes, price: amount, purchased_on: start,
    scope: 'todas', cycle: true, per_week: perWeek, price_per_class: pricePerClass, renews_id: renewsId,
  }).select('*').single());
  if (amount > 0) {
    try {
      await createCharge({
        client_id: clientId, package_id: p.id, kind: 'pacote', description: p.name, competence: monthOf(dueDate), due_date: dueDate, amount,
        ...(paid ? { status: 'pago', paid_on: paid.date, paid_amount: paid.amount ?? amount, method: paid.method || null } : {}),
      });
    } catch (e) { await supabase.from('fin_packages').delete().eq('id', p.id); throw e; }
  }
  return p;
}

// Quando o pacote anterior muda de fim (falta, reposição, cancelamento), o próximo acompanha: início = 1ª aula depois do fim,
// vencimento da cobrança (se ainda aberta) = data da última aula do anterior. Devolve quantos pacotes foram acertados.
export async function syncSuccessors(packs, charges, events, slots, today) {
  let n = 0;
  const byId = new Map(packs.map(p => [p.id, p]));
  for (const p of packs) {
    if (!p.renews_id || p.closed) continue;
    const prev = byId.get(p.renews_id);
    if (!prev) continue;
    const proj = projectCycle(prev, events, slots, today);
    if (!proj.complete || !proj.end) continue;
    const next = nextStartAfter(proj.end, slots, p.client_id);
    if (!next) continue;
    const started = p.purchased_on <= today;
    const ch = charges.find(c => c.package_id === p.id && c.status === 'pendente');
    const patch = {};
    if (!started && p.purchased_on !== next.date) patch.purchased_on = next.date;
    if (Object.keys(patch).length) { patch.name = packName(p.total_classes, patch.purchased_on || p.purchased_on); await updatePack(p.id, patch); Object.assign(p, patch); n++; }
    if (ch && (ch.due_date !== proj.end)) {
      await updateCharge(ch.id, { due_date: proj.end, competence: monthOf(proj.end), description: p.name, notified_at: null });
      Object.assign(ch, { due_date: proj.end, competence: monthOf(proj.end), description: p.name }); n++;
    }
  }
  return n;
}
export { addDays };
