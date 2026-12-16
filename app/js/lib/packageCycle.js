// Pacote de aulas com semana extra: funções puras (sem Supabase) pra testar sozinhas.
// Regra: o aluno paga N aulas (frequência × 4 semanas) adiantado. Falta avisada (24h) não consome a aula:
// ele repõe no próprio horário fixo, na semana extra. O pacote termina na N-ésima aula consumida,
// então a data de vencimento é a data dessa aula (anda sozinha a cada falta).
// A mesma conta existe em netlify/functions/_lib/packageCycle.js (aviso das 8h): se mudar aqui, mude lá.
import { addDays, dowOf, fromIso, DOW_SHORT, isTrip } from './agenda.js';
import { brl, cashPrice, CASH_DISCOUNT_PCT, shortDate } from './finance.js';

export const PRICE_TARGET = 85;          // valor da aula de tabela (a partir de jan/2027)
export const WEEKS = 4;                  // semanas de treino do pacote (+1 de semana extra)
export const NOTICE_HOURS = 24;          // aviso mínimo pra falta virar reposição
export const TRIP_MAX_DAYS = 7;          // trancamento por viagem: no máximo 1 semana
export const TRIP_MAX_PER_YEAR = 2;      // e no máximo 2 vezes por ano por aluno
export const RENEW_NOTICE_DAYS = 30;     // quem não vai renovar avisa com 30 dias
export const WARN_REMAINING = 2;         // "acabando": faltam 2 aulas ou menos
const HORIZON_DAYS = 120;

export const classesFor = (perWeek) => Math.max(1, Number(perWeek) || 1) * WEEKS;
// reposições que cabem na semana extra = aulas por semana do aluno
export const allowanceOf = (p) => Math.max(1, Number(p.per_week) || Math.round((Number(p.total_classes) || WEEKS) / WEEKS) || 1);
// reajuste gradual: sobe um degrau por pacote até a tabela (R$5 pra quem está bem abaixo, R$10 pra quem está perto). Nunca reduz.
export function nextPrice(current, target = PRICE_TARGET) {
  const c = Number(current) || 0;
  if (c >= target) return c;
  const step = c < 60 ? 5 : 10;
  return Math.min(target, Math.round((c + step) * 100) / 100);
}

const LIVE = ['agendado', 'feito'];
const key = (e) => `${e.on_date}${String(e.start_time || '').slice(0, 5)}`;

// Percorre as aulas do aluno desde o início do pacote e diz o que já foi, o que falta e quando termina.
// events: agenda_events do aluno (qualquer status) · slots: agenda_slots do aluno (pra projetar o futuro)
export function projectCycle(pack, events, slots, today) {
  const N = Number(pack.total_classes) || 0;
  const allow = allowanceOf(pack);
  const start = pack.purchased_on;
  const own = events
    .filter(e => e.client_id === pack.client_id && ['treino', 'reposicao'].includes(e.kind) && e.on_date >= start)
    .sort((a, b) => key(a).localeCompare(key(b)));
  const makeups = own.filter(e => e.makeup_for && LIVE.includes(e.status));
  const makeupOf = new Map(makeups.map(m => [m.makeup_for, m]));
  const occ = own.map(e => ({ ...e }));
  // futuro que a agenda ainda não gerou: projeta pelos horários fixos, a partir do último atendimento conhecido
  const last = own.length ? own[own.length - 1].on_date : addDays(start, -1);
  const mine = slots.filter(s => s.client_id === pack.client_id && s.active !== false && (s.kind || 'treino') === 'treino')
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
  for (let i = 1; i <= HORIZON_DAYS; i++) {
    const d = addDays(last, i), w = dowOf(d);
    for (const s of mine) {
      if (s.weekday === w && d >= s.valid_from && (!s.valid_until || d <= s.valid_until)) occ.push({ on_date: d, start_time: s.start_time, status: 'projetada', kind: 'treino', projected: true });
    }
  }

  const rows = [], credits = [];
  let consumed = 0, real = 0, used = 0, end = null;
  for (const e of occ) {
    if (consumed >= N) break;
    const r = { id: e.id || null, date: e.on_date, time: String(e.start_time || '').slice(0, 5), kind: e.kind, projected: !!e.projected };
    const st = e.status;
    if (st === 'feito') { r.type = 'feita'; consumed++; real++; }
    else if (st === 'projetada') { r.type = 'projetada'; consumed++; }
    else if (st === 'agendado') { r.type = e.on_date < today ? 'sem-check' : 'agendada'; consumed++; }
    else if (st === 'faltou' && !e.generates_credit) { r.type = 'sem-aviso'; consumed++; real++; }
    else if (st === 'cancelado') r.type = 'cancelada';
    else if (st === 'desmarcou' && isTrip(e)) r.type = 'viagem';
    else if (makeupOf.has(e.id)) { r.type = 'avisada'; r.repostaEm = makeupOf.get(e.id).on_date; }
    else if (used < allow) { used++; r.type = 'avisada'; credits.push(r); }
    else { r.type = 'perdida'; consumed++; real++; }
    rows.push(r);
    if (consumed >= N) end = r.date;
  }
  const complete = consumed >= N;
  // as reposições são as últimas aulas do pacote: ligo cada falta avisada à primeira dessas aulas que vem depois dela
  if (complete && credits.length) {
    const reps = rows.filter(r => ['feita', 'projetada', 'agendada', 'sem-check'].includes(r.type) && r.kind !== 'reposicao').slice(-credits.length);
    const free = [...reps];
    for (const c of credits) {
      const i = free.findIndex(r => r.date > c.date);
      const pick = i >= 0 ? free.splice(i, 1)[0] : free.shift();
      if (pick) { c.repostaEm = pick.date; pick.reposicao = true; }
    }
  }
  const count = (t) => rows.filter(r => r.type === t).length;
  return {
    N, rows, end: complete ? end : null, complete, allowance: allow, creditsLeft: allow - used,
    done: count('feita'), real, remaining: Math.max(0, N - real),
    semAviso: count('sem-aviso'), perdidas: count('perdida'), canceladas: count('cancelada'), viagens: count('viagem'),
    repostas: rows.filter(r => r.type === 'avisada' && r.repostaEm).length,
    pendingMark: rows.filter(r => r.type === 'sem-check'),
  };
}

// ativo · acabando · hoje (última aula hoje) · vencido (terminou e não renovou) · concluido (já tem o próximo) · aguardando · encerrado
export function cycleState(pack, proj, today, successor = null) {
  if (pack.closed) return 'encerrado';
  if (pack.purchased_on > today && !proj.real) return 'aguardando';
  if (proj.complete && proj.end < today) return successor ? 'concluido' : 'vencido';
  if (proj.complete && proj.end === today) return 'hoje';
  return proj.remaining <= WARN_REMAINING ? 'acabando' : 'ativo';
}
export const STATE_UI = {
  ativo: ['Em dia', 'up'], acabando: ['Acabando', 'warn'], hoje: ['Última aula hoje', 'warn'], vencido: ['Renovar', 'down'],
  concluido: ['Concluído', 'muted'], aguardando: ['Aguardando início', 'phase'], encerrado: ['Encerrado', 'muted'],
};
export const URGENCY = { vencido: 0, hoje: 1, acabando: 2, ativo: 3, aguardando: 4, concluido: 5, encerrado: 6 };

// primeira aula do horário fixo depois de uma data (início do próximo pacote)
export function nextStartAfter(dateIso, slots, clientId) {
  const mine = slots.filter(s => s.client_id === clientId && s.active !== false && (s.kind || 'treino') === 'treino');
  for (let i = 1; i <= 21; i++) {
    const d = addDays(dateIso, i), w = dowOf(d);
    const s = mine.filter(x => x.weekday === w && d >= x.valid_from && (!x.valid_until || d <= x.valid_until)).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))[0];
    if (s) return { date: d, time: String(s.start_time).slice(0, 5) };
  }
  return null;
}

// ---------- viagem (trancamento): máx. 7 dias, 2x por ano ----------
export const daysBetween = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 86400000);
// agrupa os atendimentos marcados como viagem em viagens (datas a até 7 dias uma da outra = mesma viagem)
export function tripsOf(tripEvents) {
  const dates = [...new Set(tripEvents.map(e => e.on_date))].sort();
  const out = [];
  for (const d of dates) {
    const t = out[out.length - 1];
    if (t && daysBetween(t.to, d) <= TRIP_MAX_DAYS) t.to = d; else out.push({ from: d, to: d });
  }
  return out;
}
export const tripsInYear = (tripEvents, year) => tripsOf(tripEvents.filter(e => String(e.on_date).startsWith(String(year))));

// ---------- mensagens (WhatsApp) ----------
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export const dayLabel = (iso) => `${shortDate(iso)} (${DOW_SHORT[dowOf(iso)].toLowerCase()})`;
const pixLine = (s) => (s?.pix_key ? `\n🔑 *Chave Pix:* ${s.pix_key}${s.pix_name ? ` (${s.pix_name})` : ''}` : '');
const priceLines = (n, amount) => `⭐ *Pacote de ${n} aulas:* ${brl(amount)}\n💵 *Pagando em dinheiro (${CASH_DISCOUNT_PCT}% de desconto):* ${brl(cashPrice(amount))}`;

function rowLine(r, today) {
  const d = dayLabel(r.date), rep = r.kind === 'reposicao' || r.reposicao;
  switch (r.type) {
    case 'feita': return `✅ ${d} — ${rep ? 'reposição' : 'feita'}`;
    case 'agendada': case 'projetada': return `🗓 ${d} — ${rep ? 'reposição agendada' : 'agendada'}`;
    case 'sem-check': return `🗓 ${d} — a confirmar`;
    case 'avisada': return `🔄 ${d} — falta avisada${r.repostaEm ? ` → ${r.repostaEm > today ? 'reposição em' : 'reposta em'} ${shortDate(r.repostaEm)}` : ''}`;
    case 'sem-aviso': return `⚠️ ${d} — falta sem aviso, aula contada`;
    case 'perdida': return `⚠️ ${d} — falta avisada acima do limite de reposições, aula contada`;
    case 'cancelada': return `🛠 ${d} — cancelada por mim (não conta no pacote)`;
    case 'viagem': return `✈️ ${d} — pausa de viagem`;
    default: return `• ${d}`;
  }
}

// Relatório de fechamento do pacote (com as datas de cada aula) + convite pra renovar
export function reportMessage({ name, pack, proj, today, next, settings }) {
  const from = proj.rows[0]?.date || pack.purchased_on, to = proj.end || proj.rows[proj.rows.length - 1]?.date || from;
  const sem = proj.semAviso + proj.perdidas;
  const lines = proj.rows.map(r => rowLine(r, today)).join('\n');
  const tail = next
    ? `\n\n*Próximo pacote*\n📆 Início: ${shortDate(next.start)}${next.time ? ` • mesmo horário` : ''}\n💳 Renovação até ${shortDate(next.dueDate)} para manter seu horário fixo\n${priceLines(next.classes, next.amount)}${pixLine(settings)}\n\nAssim que fizer o pagamento, me envia o comprovante, por favor ✅`
    : '';
  return `📋 *Relatório do seu pacote — ${first(name)}*\nPacote de ${proj.N} aulas • ${shortDate(from)} a ${shortDate(to)}\n\n${lines}\n\n*Resumo*\n✅ Aulas realizadas: ${proj.done} de ${proj.N}\n🔄 Faltas repostas: ${proj.repostas}\n⚠️ Aulas contadas sem reposição: ${sem}\n🛠 Canceladas por mim: ${proj.canceladas}${tail}`;
}
// Faltam poucas aulas: avisa a data prevista e o valor da renovação
export function preMessage({ name, proj, next, settings }) {
  const quando = proj.end ? `deve terminar em *${dayLabel(proj.end)}*` : 'está terminando';
  const body = next ? `\n\n${priceLines(next.classes, next.amount)}\n📆 *Renovação até:* ${shortDate(next.dueDate)}${pixLine(settings)}` : '';
  return `Oi, ${first(name)}! Tudo bem? 😊\n\nSeu pacote está nas últimas ${proj.remaining === 1 ? 'aula' : `${proj.remaining} aulas`} e ${quando}.\nRenovando até a última aula, seu horário fixo continua garantido ✅${body}\n\nSe não pretende continuar, me avise com ${RENEW_NOTICE_DAYS} dias de antecedência, combinado? 🙏`;
}
// Passou da última aula e não pagou
export function lateMessage({ name, next, settings }) {
  const body = next ? `\n\n${priceLines(next.classes, next.amount)}${pixLine(settings)}` : '';
  return `Oi, ${first(name)}! Tudo bem? 😊\n\nSeu pacote chegou ao fim e ainda não localizei a renovação.\nPara manter seu horário fixo, preciso do pagamento do próximo pacote 🙏${body}\n\nSe já pagou, me envia o comprovante, por favor ✅`;
}
// Falta avisada registrada: nova data de término
export function makeupMessage({ name, missed, proj }) {
  const nova = proj.end ? `\n📆 Seu pacote agora termina em *${dayLabel(proj.end)}*.` : '';
  return `Oi, ${first(name)}! Tudo bem? 😊\n\nRegistrei sua aula de *${dayLabel(missed)}* como falta avisada ✅\nVocê repõe no seu horário normal, na semana extra do pacote.${nova}`;
}
// Proposta de apresentação do novo modelo (vale pra todos; o valor entra se informado)
export function introMessage({ name, startDate, perClass, perWeek, transition }) {
  const n = perWeek ? classesFor(perWeek) : null;
  const values = perClass
    ? `\n\n*Valores:*\n⭐ Aula: ${brl(perClass)}${n ? ` • pacote de ${n} aulas: ${brl(perClass * n)}` : ''}\n💵 Pagando em dinheiro: ${CASH_DISCOUNT_PCT}% de desconto${transition ? `\n🤝 ${transition}` : ''}`
    : '';
  return `Oi, ${first(name)}! Tudo bem? 😊

A partir de *${startDate || 'janeiro'}*, seus treinos passam a funcionar como *Pacote de Aulas*. Criei esse modelo para ficar mais justo e mais simples para você — principalmente nas reposições.

*O que você ganha:*
✅ Faltou avisando? Você *não perde a aula*: repõe no seu próprio horário, na semana extra
✅ Seu horário fixo continua garantido
✅ Ao final de cada pacote, você recebe um *relatório com todas as suas aulas e datas*
✅ Aula que eu cancelar (ou feriado): reposição garantida, sem custo
✅ Viagem: o pacote pausa por até ${TRIP_MAX_DAYS} dias, ${TRIP_MAX_PER_YEAR}x por ano

*Como funciona:*
📦 Pacote de aulas pago adiantado (${n ? `${n} aulas = ${WEEKS} semanas` : `frequência × ${WEEKS} semanas`})
🔄 A *semana extra só existe se houver faltas avisadas*: ela serve para repor essas aulas. Sem faltas, o pacote termina em ${WEEKS} semanas e você renova a cada ${WEEKS} semanas
⏰ Aviso da falta com *${NOTICE_HOURS}h de antecedência*
⚠️ Sem aviso, ou além da semana extra (até as aulas de 1 semana), a aula é contada
💳 Renovando até a última aula, o horário fixo é seu
📣 Se não pretende continuar, me avise com *${RENEW_NOTICE_DAYS} dias de antecedência* para eu reorganizar a agenda${values}

Qualquer dúvida, é só me chamar 💪`;
}
