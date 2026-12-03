// Leitura e gravação das despesas (as regras puras ficam em app/js/lib/expenses.js).
import { supabase } from '../../../app/js/supabaseClient.js';
import { addMonths, monthOf } from '../../../app/js/lib/finance.js';
import { toIso } from '../../../app/js/lib/agenda.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingExpenses = (e) => !!e && (['42P01', '42883', 'PGRST205', 'PGRST202'].includes(e.code) || /exp_/.test(e.message || ''));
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

// gera os lançamentos do mês (só até o mês que vem, pra não encher o futuro ao navegar)
export async function generateMonth(month) {
  if (month > addMonths(monthOf(todayIso()), 1)) return 0;
  return must(await supabase.rpc('exp_generate', { p_month: month }));
}
export const loadItems = () => all(() => supabase.from('exp_items').select('*').order('due_date').order('id'));
export const loadRecurring = () => all(() => supabase.from('exp_recurring').select('*').order('start_month').order('id'));

// ---- lançamentos ----
export async function createItem(row) {
  return must(await supabase.from('exp_items').insert(row).select('*').single());
}
export async function updateItem(id, patch) {
  must(await supabase.from('exp_items').update(patch).eq('id', id).select('id'));
}
export const markPaid = (id, { paidOn, method, amount }) => updateItem(id, { status: 'pago', paid_on: paidOn, method: method || null, paid_amount: amount });
export const reopenItem = (id) => updateItem(id, { status: 'pendente', paid_on: null, method: null, paid_amount: null, notified_at: null });
export async function deleteItem(id) {
  must(await supabase.from('exp_items').delete().eq('id', id).select('id'));
}

// ---- contas fixas ----
export async function createRecurring(row) {
  return must(await supabase.from('exp_recurring').insert(row).select('*').single());
}
// Muda a conta e acerta os lançamentos AINDA A PAGAR a partir do mês informado (pagos não mudam)
export async function updateRecurring(rec, patch, fromMonth, dueFor) {
  must(await supabase.from('exp_recurring').update(patch).eq('id', rec.id).select('id'));
  const open = must(await supabase.from('exp_items').select('id, competence').eq('recurring_id', rec.id).eq('status', 'pendente').gte('competence', fromMonth));
  const next = { ...rec, ...patch };
  for (const e of open) {
    await updateItem(e.id, { name: next.name, category: next.category, scope: next.scope, amount: next.amount, amount_usd: next.amount_usd ?? null, due_date: dueFor(e.competence, next.due_day), notified_at: null });
  }
  return open.length;
}
// Encerra a conta: lastMonth é o último mês cobrado; o que estiver a pagar depois dele é cancelado
export async function endRecurring(rec, lastMonth) {
  must(await supabase.from('exp_recurring').update({ end_month: lastMonth }).eq('id', rec.id).select('id'));
  const later = must(await supabase.from('exp_items').select('id').eq('recurring_id', rec.id).eq('status', 'pendente').gt('competence', lastMonth));
  for (const e of later) await updateItem(e.id, { status: 'cancelado' });
  return later.length;
}
