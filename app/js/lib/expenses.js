// Despesas do treinador: funções puras (sem Supabase) pra testar sozinhas.
// Mesmas convenções do finance.js: datas ISO locais, mês = primeiro dia, dinheiro em reais.
import { addMonths, chargeState, cashReport } from './finance.js';

export const SCOPES = { negocio: 'Negócio', pessoal: 'Pessoal' };
export const CATS = {
  negocio: ['Plataforma e app', 'Estúdio e espaço', 'Equipamentos e material', 'Marketing e anúncios', 'Cursos e estudo', 'Impostos e taxas', 'Deslocamento', 'Outros do negócio'],
  pessoal: ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Lazer e jogos', 'Assinaturas', 'Educação', 'Família', 'Outros pessoais'],
};
// nomes sugeridos ao digitar (só ajuda; pode escrever qualquer nome)
export const NAME_HINTS = ['Supabase', 'Netlify', 'Claude (Anthropic)', 'Domínio', 'Firebase', 'Greenn (taxas)', 'HeyGen', 'CapCut Pro', 'Canva', 'Meta Ads (anúncios)', 'Internet', 'Celular', 'Aluguel', 'Energia', 'Água', 'Mercado'];
export const EXP_STATE_LABEL = { pago: 'Pago', cancelado: 'Cancelado', atrasado: 'Atrasado', hoje: 'Vence hoje', aberto: 'A pagar' };

export const expState = (e, today) => chargeState(e, today); // mesmos campos: status + due_date
const round = (n) => Math.round(n * 100) / 100;
const sum = (list, f) => round(list.reduce((t, x) => t + f(x), 0));
const value = (e) => (e.status === 'pago' ? Number(e.paid_amount ?? e.amount) : Number(e.amount)) || 0;
const inScope = (e, scope) => scope === 'todos' || e.scope === scope;

// Resumo do mês (pela competência) + atrasados de qualquer mês
export function monthExpenses(items, month, today, scope = 'todos') {
  const list = items.filter(e => inScope(e, scope));
  const inMonth = list.filter(e => e.competence === month && e.status !== 'cancelado');
  const paid = inMonth.filter(e => e.status === 'pago');
  const open = inMonth.filter(e => e.status === 'pendente');
  const overdue = list.filter(e => expState(e, today) === 'atrasado');
  return {
    total: sum(inMonth, value),
    paid: sum(paid, value), paidCount: paid.length,
    open: sum(open, e => Number(e.amount)), openCount: open.length,
    overdue: sum(overdue, e => Number(e.amount)), overdueCount: overdue.length,
    usd: sum(inMonth, e => Number(e.amount_usd) || 0),
    count: inMonth.length,
  };
}

// Gastos do mês por categoria (pagos + a pagar), do maior pro menor
export function byCategory(items, month, scope = 'todos') {
  const m = new Map();
  for (const e of items) {
    if (e.competence !== month || e.status === 'cancelado' || !inScope(e, scope)) continue;
    m.set(e.category, (m.get(e.category) || 0) + value(e));
  }
  return [...m.entries()].map(([label, v]) => ({ label, value: round(v) })).sort((a, b) => b.value - a.value);
}

// Resultado do mês: entrou (recebido, pela data do pagamento) − despesas do mês (competência, pagas + a pagar).
// Lucro do negócio = entrou − despesas do negócio. Sobra = lucro − despesas pessoais.
export function monthResult(charges, items, month, today) {
  const entrou = cashReport(charges, month).total;
  const negocio = monthExpenses(items, month, today, 'negocio');
  const pessoal = monthExpenses(items, month, today, 'pessoal');
  return {
    entrou, negocio: negocio.total, pessoal: pessoal.total,
    lucro: round(entrou - negocio.total), sobra: round(entrou - negocio.total - pessoal.total),
    pago: round(negocio.paid + pessoal.paid), aPagar: round(negocio.open + pessoal.open),
  };
}
export function resultSeries(charges, items, month, today, n = 6) {
  return Array.from({ length: n }, (_, i) => { const m = addMonths(month, i - (n - 1)); return { month: m, ...monthResult(charges, items, m, today) }; });
}
