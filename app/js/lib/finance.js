// Financeiro do treinador: funções puras (sem Supabase) pra testar sozinhas.
// Datas em texto ISO local ("2026-12-05"); mês = primeiro dia ("2026-12-01"). Dinheiro em reais (número).

export const TIERS = { padrao: 'Padrão', premium: 'Premium', online: 'Online', outro: 'Outro' };
export const METHODS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência', outro: 'Outro' };
export const KIND_LABEL = { mensalidade: 'Mensalidade', pacote: 'Pacote de aulas', avulso: 'Cobrança avulsa' };
// valores sugeridos ao criar um plano (editáveis): por aula × aulas por semana × 4; online é mensalidade
export const PER_CLASS = { padrao: 85, premium: 100 };
export const ONLINE_MONTHLY = 99;
// desconto para pagamento em dinheiro (regra comercial; aparece na mensagem de cobrança e sugere o valor ao registrar)
export const CASH_DISCOUNT_PCT = 10;
export const cashPrice = (amount) => Math.round(Number(amount) * (100 - CASH_DISCOUNT_PCT)) / 100;

export function suggestAmount(tier, perWeek) {
  if (tier === 'online') return ONLINE_MONTHLY;
  const unit = PER_CLASS[tier];
  return unit && perWeek ? unit * perWeek * 4 : null;
}
export function suggestName(tier, perWeek) {
  if (tier === 'online') return 'Plano Online';
  if (tier === 'outro') return 'Plano';
  return `Plano ${TIERS[tier]}${perWeek ? ` ${perWeek}x na semana` : ''}`;
}

// "800" · "800,50" · "R$ 1.200,00" · 800 → número; inválido → null
export function parseMoney(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;
  let s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
export function brl(n) {
  const [i, d] = (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).split('.');
  return `R$ ${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
}
const pad = (n) => String(n).padStart(2, '0');
export function monthOf(iso) { return `${String(iso).slice(0, 7)}-01`; }
export function addMonths(month, n) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)) - 1 + n;
  return `${y + Math.floor(m / 12)}-${pad(((m % 12) + 12) % 12 + 1)}-01`;
}
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export function monthLabel(month) { return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`; }
export function shortDate(iso) { return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : ''; }
export function dueDate(month, day) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month.slice(0, 7)}-${pad(Math.min(Math.max(1, day), last))}`;
}

// ---------- cobranças ----------
export function chargeState(c, today) {
  if (c.status === 'pago') return 'pago';
  if (c.status === 'cancelado') return 'cancelado';
  if (c.due_date < today) return 'atrasado';
  return c.due_date === today ? 'hoje' : 'aberto';
}
export const STATE_LABEL = { pago: 'Pago', cancelado: 'Cancelado', atrasado: 'Atrasado', hoje: 'Vence hoje', aberto: 'A vencer' };
const paidValue = (c) => Number(c.paid_amount ?? c.amount) || 0;
const sum = (list, f) => Math.round(list.reduce((t, x) => t + f(x), 0) * 100) / 100;

// Resumo do mês (pela competência) + atrasados de qualquer mês
export function monthSummary(charges, month, today) {
  const inMonth = charges.filter(c => c.competence === month && c.status !== 'cancelado');
  const paid = inMonth.filter(c => c.status === 'pago');
  const open = inMonth.filter(c => c.status === 'pendente');
  const overdue = charges.filter(c => chargeState(c, today) === 'atrasado');
  return {
    expected: sum(inMonth, c => (c.status === 'pago' ? paidValue(c) : Number(c.amount))),
    received: sum(paid, paidValue),
    open: sum(open, c => Number(c.amount)),
    overdue: sum(overdue, c => Number(c.amount)),
    overdueCount: overdue.length,
    count: inMonth.length, paidCount: paid.length,
  };
}

// Dinheiro que ENTROU no mês (pela data do pagamento)
export function cashReport(charges, month, plansById = {}) {
  const got = charges.filter(c => c.status === 'pago' && c.paid_on && monthOf(c.paid_on) === month);
  const group = (keyOf) => {
    const m = new Map();
    for (const c of got) { const k = keyOf(c); m.set(k, (m.get(k) || 0) + paidValue(c)); }
    return [...m.entries()].map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 })).sort((a, b) => b.value - a.value);
  };
  return {
    total: sum(got, paidValue),
    count: got.length,
    byMethod: group(c => METHODS[c.method] || 'Sem forma informada'),
    byType: group(c => (c.kind === 'mensalidade' ? (plansById[c.plan_id] ? TIERS[plansById[c.plan_id].tier] : 'Mensalidade') : KIND_LABEL[c.kind])),
  };
}
export function cashSeries(charges, month, n = 6) {
  return Array.from({ length: n }, (_, i) => { const m = addMonths(month, i - (n - 1)); return { month: m, value: cashReport(charges, m).total }; });
}

// ---------- pacotes de aulas ----------
// Aula que desconta do pacote: veio, ou faltou sem direito a reposição. Quem avisou (desmarcou) não perde.
export function consumesClass(ev) {
  if (!['treino', 'reposicao'].includes(ev.kind)) return false;
  return ev.status === 'feito' || (ev.status === 'faltou' && !ev.generates_credit);
}
// Distribui as aulas da agenda nos pacotes do aluno (o mais antigo primeiro).
export function packageUsage(packages, events, adjusts = []) {
  const out = {};
  for (const p of packages) {
    const adj = adjusts.filter(a => a.package_id === p.id);
    out[p.id] = { adjust: adj.reduce((t, a) => t + a.delta, 0), adjusts: adj, events: [] };
  }
  const ordered = [...packages].sort((a, b) => (a.purchased_on + (a.created_at || '')).localeCompare(b.purchased_on + (b.created_at || '')));
  const used = (p) => out[p.id].events.length + out[p.id].adjust;
  const list = events.filter(consumesClass).sort((a, b) => (a.on_date + a.start_time).localeCompare(b.on_date + b.start_time));
  for (const ev of list) {
    const target = ordered.find(p => p.client_id === ev.client_id && ev.on_date >= p.purchased_on && (!p.expires_on || ev.on_date <= p.expires_on)
      && (p.scope !== 'avulsas' || (!ev.slot_id && ev.kind === 'treino')) && used(p) < p.total_classes);
    if (target) out[target.id].events.push(ev);
  }
  return out;
}
export function packageState(p, usage, today) {
  const used = Math.max(0, (usage?.events.length || 0) + (usage?.adjust || 0));
  const remaining = Math.max(0, p.total_classes - used);
  const expired = !!p.expires_on && p.expires_on < today;
  const status = p.closed ? 'encerrado' : remaining === 0 ? 'acabou' : expired ? 'vencido' : remaining <= 2 ? 'acabando' : 'ativo';
  return { used, remaining, expired, status };
}

// ---------- WhatsApp ----------
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export function waChargeMessage(c, clientName, settings, today) {
  const late = chargeState(c, today) === 'atrasado';
  const pix = settings?.pix_key ? `\n🔑 *Chave Pix:* ${settings.pix_key}${settings.pix_name ? ` (${settings.pix_name})` : ''}` : '';
  const head = late
    ? `Oi, ${first(clientName)}! Tudo bem? 😊\n\nPassando para lembrar do pagamento abaixo, com vencimento em ${shortDate(c.due_date)}:`
    : `Oi, ${first(clientName)}! Tudo bem? 😊\n\nSegue a sua cobrança:`;
  const tail = late ? 'Se já pagou, me envia o comprovante, por favor 🙏' : 'Assim que fizer o pagamento, me envia o comprovante, por favor ✅';
  const cash = Number(c.amount) > 0 ? `\n💵 *Pagando em dinheiro (${CASH_DISCOUNT_PCT}% de desconto):* ${brl(cashPrice(c.amount))}` : '';
  return `${head}\n\n⭐ *${c.description}*\n💰 *Valor:* ${brl(c.amount)}${cash}\n📆 *Vencimento:* ${shortDate(c.due_date)}${pix}\n\n${tail}`;
}
