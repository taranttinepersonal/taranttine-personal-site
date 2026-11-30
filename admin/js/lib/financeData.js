// Leitura e gravação do financeiro (as regras puras ficam em app/js/lib/finance.js).
import { supabase } from '../../../app/js/supabaseClient.js';
import { addMonths, monthOf } from '../../../app/js/lib/finance.js';
import { toIso } from '../../../app/js/lib/agenda.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingFinance = (e) => !!e && (['42P01', '42883', 'PGRST205', 'PGRST202'].includes(e.code) || /fin_/.test(e.message || ''));
export const todayIso = () => toIso(new Date());

// o Supabase devolve no máximo 1000 linhas por vez: busca em páginas
async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function loadClients() {
  return must(await supabase.from('profiles').select('id, full_name, phone, active, modalidade').eq('role', 'client').order('full_name'));
}
// gera as mensalidades do mês (só até o mês que vem, pra não encher o futuro ao navegar)
export async function generateMonth(month) {
  if (month > addMonths(monthOf(todayIso()), 1)) return 0;
  return must(await supabase.rpc('fin_generate', { p_month: month }));
}
export const loadCharges = () => all(() => supabase.from('fin_charges').select('*').order('due_date').order('id'));
export const loadPlans = () => all(() => supabase.from('fin_plans').select('*').order('start_month').order('id'));
export const loadPackages = () => all(() => supabase.from('fin_packages').select('*').order('purchased_on').order('id'));
export const loadAdjusts = () => all(() => supabase.from('fin_package_adjusts').select('*').order('on_date').order('id'));
export async function loadPackageEvents(packages) {
  if (!packages.length) return [];
  const ids = [...new Set(packages.map(p => p.client_id))];
  const since = packages.map(p => p.purchased_on).sort()[0];
  return all(() => supabase.from('agenda_events').select('id, client_id, kind, status, generates_credit, slot_id, on_date, start_time')
    .in('client_id', ids).in('status', ['feito', 'faltou']).gte('on_date', since).order('on_date').order('id'));
}
export async function loadSettings() {
  return must(await supabase.from('fin_settings').select('*').eq('id', 1))[0] || null;
}
export async function saveSettings(patch) {
  const cur = await loadSettings();
  const row = { ...patch, updated_at: new Date().toISOString() };
  if (cur) must(await supabase.from('fin_settings').update(row).eq('id', 1).select('id'));
  else must(await supabase.from('fin_settings').insert({ id: 1, ...row }).select('id'));
}

// ---- cobranças ----
export async function createCharge(row) {
  return must(await supabase.from('fin_charges').insert(row).select('*').single());
}
export async function updateCharge(id, patch) {
  must(await supabase.from('fin_charges').update(patch).eq('id', id).select('id'));
}
export const markPaid = (id, { paidOn, method, amount }) => updateCharge(id, { status: 'pago', paid_on: paidOn, method: method || null, paid_amount: amount });
export const reopenCharge = (id) => updateCharge(id, { status: 'pendente', paid_on: null, method: null, paid_amount: null, notified_at: null });

// ---- planos ----
export async function createPlan(row) {
  return must(await supabase.from('fin_plans').insert(row).select('*').single());
}
// Muda o plano e acerta as mensalidades AINDA EM ABERTO a partir do mês informado (pagas não mudam)
export async function updatePlan(plan, patch, fromMonth, dueFor) {
  must(await supabase.from('fin_plans').update(patch).eq('id', plan.id).select('id'));
  const open = must(await supabase.from('fin_charges').select('id, competence').eq('plan_id', plan.id).eq('status', 'pendente').gte('competence', fromMonth));
  for (const c of open) {
    await updateCharge(c.id, { amount: patch.amount ?? plan.amount, description: patch.name ?? plan.name, due_date: dueFor(c.competence, patch.due_day ?? plan.due_day), notified_at: null });
  }
  return open.length;
}
// Encerra o plano: lastMonth é o último mês cobrado; o que estiver em aberto depois dele é cancelado
export async function endPlan(plan, lastMonth) {
  must(await supabase.from('fin_plans').update({ end_month: lastMonth }).eq('id', plan.id).select('id'));
  const later = must(await supabase.from('fin_charges').select('id').eq('plan_id', plan.id).eq('status', 'pendente').gt('competence', lastMonth));
  for (const c of later) await updateCharge(c.id, { status: 'cancelado' });
  return later.length;
}

// ---- pacotes ----
export async function createPackage(pack, charge) {
  const p = must(await supabase.from('fin_packages').insert(pack).select('*').single());
  if (charge) {
    try { await createCharge({ ...charge, package_id: p.id, client_id: p.client_id }); }
    catch (e) { await supabase.from('fin_packages').delete().eq('id', p.id); throw e; } // não deixa pacote sem cobrança
  }
  return p;
}
export async function updatePackage(id, patch) {
  must(await supabase.from('fin_packages').update(patch).eq('id', id).select('id'));
}
export async function addAdjust(row) {
  must(await supabase.from('fin_package_adjusts').insert(row).select('id'));
}
export async function removeAdjust(id) {
  must(await supabase.from('fin_package_adjusts').delete().eq('id', id).select('id'));
}
