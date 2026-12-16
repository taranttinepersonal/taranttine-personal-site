// Conta do pacote de aulas com semana extra, versão do servidor (aviso das 8h).
// É a mesma regra de app/js/lib/packageCycle.js: se mudar lá, mude aqui (os testes comparam as duas).
const WARN_REMAINING = 2;
const HORIZON_DAYS = 120;
const pad = (n) => String(n).padStart(2, '0');
const toIso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return toIso(d); };
const dowOf = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const isTrip = (ev) => ev.status === 'desmarcou' && /viag/i.test(ev.note || '');
const LIVE = ['agendado', 'feito'];
const key = (e) => `${e.on_date}${String(e.start_time || '').slice(0, 5)}`;
const allowanceOf = (p) => Math.max(1, Number(p.per_week) || Math.round((Number(p.total_classes) || 4) / 4) || 1);

function projectCycle(pack, events, slots, today) {
  const N = Number(pack.total_classes) || 0;
  const allow = allowanceOf(pack);
  const start = pack.purchased_on;
  const own = events
    .filter(e => e.client_id === pack.client_id && ['treino', 'reposicao'].includes(e.kind) && e.on_date >= start)
    .sort((a, b) => key(a).localeCompare(key(b)));
  const makeupOf = new Map(own.filter(e => e.makeup_for && LIVE.includes(e.status)).map(m => [m.makeup_for, m]));
  const occ = own.map(e => ({ ...e }));
  const last = own.length ? own[own.length - 1].on_date : addDays(start, -1);
  const mine = slots.filter(s => s.client_id === pack.client_id && s.active !== false && (s.kind || 'treino') === 'treino')
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
  for (let i = 1; i <= HORIZON_DAYS; i++) {
    const d = addDays(last, i), w = dowOf(d);
    for (const s of mine) {
      if (s.weekday === w && d >= s.valid_from && (!s.valid_until || d <= s.valid_until)) occ.push({ on_date: d, start_time: s.start_time, status: 'projetada', kind: 'treino', projected: true });
    }
  }
  let consumed = 0, real = 0, used = 0, end = null;
  for (const e of occ) {
    if (consumed >= N) break;
    const st = e.status;
    if (st === 'feito') { consumed++; real++; }
    else if (st === 'projetada') consumed++;
    else if (st === 'agendado') consumed++;
    else if (st === 'faltou' && !e.generates_credit) { consumed++; real++; }
    else if (st === 'cancelado') { /* não conta */ }
    else if (st === 'desmarcou' && isTrip(e)) { /* pausa */ }
    else if (makeupOf.has(e.id)) { /* reposição explícita */ }
    else if (used < allow) used++;
    else { consumed++; real++; }
    if (consumed >= N) end = e.on_date;
  }
  const complete = consumed >= N;
  return { N, end: complete ? end : null, complete, real, remaining: Math.max(0, N - real) };
}

function cycleState(pack, proj, today, successor = null) {
  if (pack.closed) return 'encerrado';
  if (pack.purchased_on > today && !proj.real) return 'aguardando';
  if (proj.complete && proj.end < today) return successor ? 'concluido' : 'vencido';
  if (proj.complete && proj.end === today) return 'hoje';
  return proj.remaining <= WARN_REMAINING ? 'acabando' : 'ativo';
}

// separa quem precisa de atenção hoje
function classify(packs, events, slots, today) {
  const out = { hoje: [], acabando: [], vencido: [] };
  for (const p of packs) {
    if (p.closed) continue;
    const succ = packs.find(x => x.renews_id === p.id && !x.closed) || null;
    const proj = projectCycle(p, events, slots, today);
    const st = cycleState(p, proj, today, succ);
    if (st === 'vencido' || st === 'hoje') out[st].push({ pack: p, proj });
    else if (st === 'acabando' && !succ) out.acabando.push({ pack: p, proj });
  }
  return out;
}

function buildMessage(groups, names) {
  const first = (id) => (names[id] || '').split(' ')[0] || 'Aluno';
  const list = (arr, withLeft) => arr.slice(0, 4).map(x => `${first(x.pack.client_id)}${withLeft ? ` (${x.proj.remaining})` : ''}`).join(', ') + (arr.length > 4 ? ` +${arr.length - 4}` : '');
  const parts = [];
  if (groups.hoje.length) parts.push(`Última aula hoje: ${list(groups.hoje)}`);
  if (groups.acabando.length) parts.push(`Acabando: ${list(groups.acabando, true)}`);
  if (groups.vencido.length) parts.push(`Renovar: ${list(groups.vencido)}`);
  return parts.length ? { title: '📦 Pacotes de aulas', body: parts.join(' · ') } : null;
}

module.exports = { projectCycle, cycleState, classify, buildMessage, addDays, dowOf };
