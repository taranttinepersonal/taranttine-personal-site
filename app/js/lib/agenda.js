// Agenda de atendimentos do treinador: funções puras (sem Supabase) pra testar sozinhas.
// Datas e horas são sempre locais (Dourados), em texto: "2026-11-10" e "07:00".

export const DOW_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DOW_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const KINDS = {
  treino:    { label: 'Treino', needsClient: true },
  reposicao: { label: 'Reposição', needsClient: true },
  avaliacao: { label: 'Avaliação', needsClient: true },
  consulta:  { label: 'Consulta', needsClient: true },
  bloqueio:  { label: 'Bloqueio', needsClient: false },
  lembrete:  { label: 'Lembrete', needsClient: false },
};
export const STATUS = {
  agendado:  { label: 'Agendado', cls: 'muted' },
  feito:     { label: 'Compareceu', cls: 'up' },
  faltou:    { label: 'Faltou', cls: 'down' },
  desmarcou: { label: 'Desmarcou', cls: 'down' },
  cancelado: { label: 'Cancelado', cls: 'warn' },
};
export const ABSENCES = ['faltou', 'desmarcou', 'cancelado'];
export const DEFAULT_REMIND_MIN = 30;
export const NO_REMINDER = -1;

// ---------- datas ----------
const pad = (n) => String(n).padStart(2, '0');
export function toIso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function fromIso(iso) { return new Date(String(iso).slice(0, 10) + 'T12:00:00'); }
export function addDays(iso, n) { const d = fromIso(iso); d.setDate(d.getDate() + n); return toIso(d); }
export function dowOf(iso) { return fromIso(iso).getDay(); }
// semana de segunda a domingo
export function weekStart(iso) { const dow = dowOf(iso); return addDays(iso, dow === 0 ? -6 : 1 - dow); }
export function weekDays(iso) { const s = weekStart(iso); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
export function fmtDay(iso) { const d = fromIso(iso); return `${DOW_SHORT[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; }
export function fmtDayLong(iso) { const d = fromIso(iso); return `${DOW_LONG[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; }
export function hm(t) { return String(t || '').slice(0, 5); }
export function toMin(t) { const [h, m] = hm(t).split(':').map(Number); return h * 60 + (m || 0); }
export function fromMin(n) { const x = ((n % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; }
export function endTime(start, dur) { return fromMin(toMin(start) + (Number(dur) || 0)); }

// ---------- conflitos e pendências ----------
const ACTIVE = ['agendado', 'feito'];
export function overlaps(a, b) {
  if (a.on_date !== b.on_date) return false;
  const a0 = toMin(a.start_time), a1 = a0 + Math.max(1, Number(a.duration_min) || 0);
  const b0 = toMin(b.start_time), b1 = b0 + Math.max(1, Number(b.duration_min) || 0);
  return a0 < b1 && b0 < a1;
}
// compromissos ativos que batem com o horário `cand` (ignora o próprio, cancelados, faltas e lembretes)
export function conflictsWith(cand, events) {
  return events.filter(e => e.id !== cand.id && ACTIVE.includes(e.status) && e.kind !== 'lembrete' && overlaps(cand, e));
}

// Faltas que geraram crédito de reposição e ainda não foram repostas. Reposição cancelada/faltada devolve o crédito.
export function pendingCredits(events) {
  const live = new Set(events.filter(e => e.makeup_for && ACTIVE.includes(e.status)).map(e => e.makeup_for));
  return events
    .filter(e => ABSENCES.includes(e.status) && e.generates_credit && !live.has(e.id))
    .sort((a, b) => (a.on_date + a.start_time).localeCompare(b.on_date + b.start_time));
}

// passou do horário e ninguém marcou se veio ou não
export function needsMark(ev, nowIso, nowHm) {
  if (ev.status !== 'agendado' || !['treino', 'reposicao'].includes(ev.kind)) return false;
  const end = endTime(ev.start_time, ev.duration_min);
  return ev.on_date < nowIso || (ev.on_date === nowIso && toMin(end) <= toMin(nowHm));
}

// ---------- lembretes (push pro treinador) ----------
// minutos de antecedência do aviso; null = sem aviso
export function remindMinutes(ev) {
  if (ev.remind_before_min === NO_REMINDER) return null;
  if (ev.remind_before_min != null) return ev.remind_before_min;
  if (ev.kind === 'bloqueio') return null;
  return ev.kind === 'lembrete' ? 0 : DEFAULT_REMIND_MIN;
}
// nowLocalMs = relógio local de Dourados como "ms UTC" (Date.UTC com a hora local)
export function localMs(iso, time) { const [y, m, d] = iso.split('-').map(Number); const [h, mi] = hm(time).split(':').map(Number); return Date.UTC(y, m - 1, d, h, mi); }
export function reminderDue(ev, nowLocalMs, graceMin = 60) {
  if (ev.status !== 'agendado' || ev.notified_at) return false;
  const mins = remindMinutes(ev);
  if (mins == null) return false;
  const start = localMs(ev.on_date, ev.start_time);
  return nowLocalMs >= start - mins * 60000 && nowLocalMs < start + graceMin * 60000;
}

// ---------- mensagens de WhatsApp pro aluno ----------
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export function waMessage(type, ev, clientName, extra = {}) {
  const nome = first(clientName);
  const quando = `${DOW_LONG[dowOf(ev.on_date)].toLowerCase()} (${pad(fromIso(ev.on_date).getDate())}/${pad(fromIso(ev.on_date).getMonth() + 1)}) às ${hm(ev.start_time)}`;
  const kind = ev.kind === 'avaliacao' ? 'avaliação' : ev.kind === 'consulta' ? 'consulta' : ev.kind === 'reposicao' ? 'reposição' : 'treino';
  if (type === 'remarcado') {
    const antes = ev.orig_date ? ` (antes: ${fmtDay(ev.orig_date)} às ${hm(ev.orig_time)})` : '';
    return `Oi, ${nome}! Remarcamos seu ${kind} ✅\n📅 Novo horário: ${quando}${antes}\nConfirma pra mim?`;
  }
  if (type === 'novo-fixo') return `Oi, ${nome}! Atualizei o seu horário fixo ✅\n📅 A partir de agora: toda ${DOW_LONG[dowOf(ev.on_date)].toLowerCase()} às ${hm(ev.start_time)} (começando em ${pad(fromIso(ev.on_date).getDate())}/${pad(fromIso(ev.on_date).getMonth() + 1)})\nPode confirmar pra mim?`;
  if (type === 'reposicao') return `Oi, ${nome}! Sua reposição está marcada ✅\n📅 ${quando}\nConfirma pra mim?`;
  if (type === 'falta') return `Oi, ${nome}! Senti sua falta no treino de hoje. Está tudo bem? Quer que eu marque uma reposição${extra.suggest ? ` ${extra.suggest}` : ''}?`;
  if (type === 'cancelado') return `Oi, ${nome}! Precisei cancelar o treino de ${quando}. Vamos marcar a reposição? Me diz qual horário fica melhor pra você.`;
  return `Oi, ${nome}! Confirmando seu ${kind}:\n📅 ${quando}\nPosso contar com você? ✅`;
}
export function waLink(phone, text) {
  let n = String(phone || '').replace(/\D/g, '');
  if (n && n.length <= 11) n = '55' + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

// ---------- horários fixos ----------
export function slotLabel(s) { return `${DOW_SHORT[s.weekday]} ${hm(s.start_time)}`; }
// Só treino de horário fixo que ainda está agendado pode virar definitivo (avulso não tem "daqui pra frente")
export function canFix(ev) { return !!ev.slot_id && ev.kind === 'treino' && ev.status === 'agendado'; }
// Horários fixos que batem com um horário fixo novo: mesmo dia da semana, horas sobrepostas e período em comum.
// ignoreIds = horários que estão sendo trocados/encerrados (não contam como choque).
export function slotClashes(slots, cand, ignoreIds = []) {
  const c0 = toMin(cand.start_time), c1 = c0 + Math.max(1, Number(cand.duration_min) || 60);
  return slots.filter(s => {
    if (!s.active || ignoreIds.includes(s.id) || s.weekday !== cand.weekday) return false;
    if (s.valid_until && s.valid_until < cand.valid_from) return false;
    if (cand.valid_until && s.valid_from > cand.valid_until) return false;
    const s0 = toMin(s.start_time), s1 = s0 + Math.max(1, Number(s.duration_min) || 60);
    return c0 < s1 && s0 < c1;
  });
}

// ---------- viagem / aviso de que não vem ----------
// "Viagem" é um desmarcou (o aluno avisou) com a observação "Viagem": não precisa de status novo no banco.
export const TRIP_NOTE = 'Viagem';
export const ATTEND_KINDS = ['treino', 'reposicao', 'avaliacao', 'consulta'];
// Bloqueio de almoço: ganha cor própria na agenda pra aparecer de longe
export function isLunch(ev) { return ev.kind === 'bloqueio' && /almo[cç]o/i.test(ev.title || ''); }
export function isTrip(ev) { return ev.status === 'desmarcou' && /viag/i.test(ev.note || ''); }
// atendimentos do aluno, ainda agendados, entre duas datas (inclusive): os que a viagem tira da agenda
export function tripTargets(events, clientId, fromIso, toIso) {
  return events.filter(e => e.client_id === clientId && e.status === 'agendado' && ATTEND_KINDS.includes(e.kind) && e.on_date >= fromIso && e.on_date <= toIso)
    .sort((a, b) => (a.on_date + a.start_time).localeCompare(b.on_date + b.start_time));
}

// ---------- arrastar / trocar de lugar ----------
// Quem pode ser arrastado: atendimento ainda agendado (bloqueio e lembrete não trocam de lugar)
export function canReorder(ev) { return ev.status === 'agendado' && ATTEND_KINDS.includes(ev.kind); }
// Troca de horário entre dois atendimentos: cada um assume o dia e a hora do outro; a duração de cada um não muda.
export function planSwap(a, b) {
  return [
    { id: a.id, on_date: b.on_date, start_time: hm(b.start_time) },
    { id: b.id, on_date: a.on_date, start_time: hm(a.start_time) },
  ];
}
// Vizinho de quem está no dia, na ordem do horário (dir = -1 sobe, +1 desce), só entre os que podem trocar
export function neighbor(dayEvents, ev, dir) {
  const list = dayEvents.filter(canReorder).sort((x, y) => (x.start_time + x.id).localeCompare(y.start_time + y.id));
  const i = list.findIndex(e => e.id === ev.id);
  return i < 0 ? null : (list[i + dir] || null);
}
// Depois da troca, quem fica sobreposto a outro compromisso ativo do dia (ignora os dois trocados)
export function swapConflicts(a, b, dayEvents) {
  const plan = planSwap(a, b);
  const ids = new Set([a.id, b.id]);
  const rest = dayEvents.filter(e => !ids.has(e.id));
  const out = [];
  for (const [ev, p] of [[a, plan[0]], [b, plan[1]]]) {
    const cand = { ...ev, on_date: p.on_date, start_time: p.start_time };
    for (const c of conflictsWith(cand, rest)) if (!out.includes(c)) out.push(c);
    const other = ev === a ? { ...b, on_date: plan[1].on_date, start_time: plan[1].start_time } : { ...a, on_date: plan[0].on_date, start_time: plan[0].start_time };
    if (overlaps(cand, other)) out.push(other);
  }
  return out;
}

// ---------- horários vagos (verdes) ----------
// Quem ocupa um horário: atendimento ainda ativo (agendado/feito) de qualquer tipo, menos lembrete.
const OCCUPIES = ['agendado', 'feito'];
// Vagas da semana que continuam livres: não passou, e nenhum compromisso ativo bate com o horário.
// vagas: [{id, weekday, start_time, duration_min, active}] · days: datas ISO da semana
export function openVagas(vagas, events, days, todayIso, nowHm) {
  const out = [];
  for (const d of days) {
    if (d < todayIso) continue;
    const dayEvents = events.filter(e => e.on_date === d && OCCUPIES.includes(e.status) && e.kind !== 'lembrete');
    for (const v of vagas) {
      if (v.active === false) continue;
      if (v.on_date ? v.on_date !== d : v.weekday !== dowOf(d)) continue; // vaga de um dia só ou semanal
      if (d === todayIso && toMin(v.start_time) < toMin(nowHm)) continue;
      const cand = { on_date: d, start_time: v.start_time, duration_min: v.duration_min };
      if (dayEvents.some(e => overlaps(cand, e))) continue;
      out.push({ vaga_id: v.id, on_date: d, start_time: hm(v.start_time), duration_min: v.duration_min });
    }
  }
  return out.sort((a, b) => (a.on_date + a.start_time).localeCompare(b.on_date + b.start_time));
}

// ---------- reorganizar o dia ----------
// Horário que ficou livre só neste dia: quem estava nele não vem (ou o bloqueio foi liberado)
// e ninguém ocupou ainda. Serve pra soltar outro nome em cima ou colocar outro aluno.
export function isFreed(ev, events) {
  if (!ABSENCES.includes(ev.status) || ev.kind === 'lembrete') return false;
  return conflictsWith(ev, events).length === 0;
}
// Pode receber um nome arrastado: troca (atendimento agendado) ou ocupa o lugar (quem não vem)
export function canDropOn(target) { return canReorder(target) || (ABSENCES.includes(target.status) && target.kind !== 'lembrete'); }
// Horários que ficaram vazios porque o atendimento foi movido dali: aparecem em verde naquele dia.
// taken = vagas verdes já na tela (pra não repetir).
export function movedOutSpots(events, days, todayIso, taken = []) {
  const out = [];
  for (const e of events) {
    if (!e.orig_date || !ATTEND_KINDS.includes(e.kind) || !days.includes(e.orig_date) || e.orig_date < todayIso) continue;
    const spot = { on_date: e.orig_date, start_time: hm(e.orig_time), duration_min: e.duration_min || 60 };
    const here = (x) => x.on_date === spot.on_date && overlaps(spot, x);
    // quem já está no horário (ativo ou marcado como ausente, que tem o próprio cartão) conta
    if (events.some(x => x.kind !== 'lembrete' && here(x)) || taken.some(here) || out.some(here)) continue;
    out.push(spot);
  }
  return out;
}
