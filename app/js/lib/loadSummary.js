// Resumo de cargas para o relatório: um valor por exercício, por treino e por mês.
// O histórico completo continua no banco; aqui só se escolhe o que aparece.
// Cada registro que entra: { exerciseId, name, muscle, dayLabel, dayTitle, date, load, estimated, deload }
import { parseNum } from './progression.js';

export const MAX_MONTHS = 6;
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthLabel = (ym) => `${MES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

// O valor do mês é a maior carga dele (um dia ruim ou um deload não derruba o mês).
// Registro estimado (planilha antiga, carga de partida) só vale se o mês não tiver um real.
function pickMonth(logs) {
  const real = logs.filter(l => !l.estimated);
  const pool = real.length ? real : logs;
  const nums = pool.map(l => ({ l, v: parseNum(l.load) })).filter(x => x.v != null);
  if (nums.length) {
    const best = nums.reduce((a, b) => (b.v > a.v || (b.v === a.v && b.l.date > a.l.date) ? b : a));
    return { value: best.v, text: null, date: best.l.date, estimated: !real.length };
  }
  const last = pool.reduce((a, b) => (b.date > a.date ? b : a));
  return { value: null, text: String(last.load), estimated: !real.length }; // "PC", "livre"...
}

export function monthlySummary(records) {
  const months = [...new Set(records.map(r => r.date.slice(0, 7)))].sort();
  const treinos = new Map();
  for (const r of records) {
    const key = r.dayLabel ? `${r.dayLabel}|${r.dayTitle || ''}` : '~';
    if (!treinos.has(key)) treinos.set(key, { key, label: r.dayLabel || '', title: r.dayTitle || '', ex: new Map() });
    const t = treinos.get(key);
    if (!t.ex.has(r.exerciseId)) t.ex.set(r.exerciseId, { name: r.name, muscle: r.muscle, logs: [] });
    t.ex.get(r.exerciseId).logs.push(r);
  }
  const shown = months.slice(-MAX_MONTHS);
  return {
    months: shown,
    hasStart: months.length > shown.length, // histórico longo: coluna "Início" com o primeiro mês
    treinos: [...treinos.values()].sort((a, b) => a.key.localeCompare(b.key, 'pt-BR', { numeric: true })).map(t => ({
      label: t.label,
      title: t.title,
      rows: [...t.ex.values()].map(e => {
        const cells = {};
        for (const m of months) {
          const logs = e.logs.filter(l => l.date.startsWith(m));
          if (logs.length) cells[m] = pickMonth(logs);
        }
        const used = Object.values(cells);
        const first = used[0], last = used[used.length - 1];
        const pct = used.length > 1 && first.value > 0 && last.value > 0 ? (last.value - first.value) / first.value * 100 : null;
        return { name: e.name, muscle: e.muscle, cells, first, pct };
      }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    })),
  };
}

// Série por exercício (somando todos os treinos e fichas), para destaques e gráficos.
// Mesmo critério da tabela: um ponto por mês. Quando só há um mês de histórico, um ponto por treino.
// Precisa de 2 pontos; semanas de deload não entram (a queda é planejada).
export function exerciseSeries(records) {
  const by = new Map();
  for (const r of records) {
    const v = parseNum(r.load);
    if (r.deload || v == null || !(v > 0)) continue;
    if (!by.has(r.exerciseId)) by.set(r.exerciseId, { nome: r.name, grupo: r.muscle, dia: r.dayLabel || '', logs: [] });
    by.get(r.exerciseId).logs.push(r);
  }
  const onePer = (logs, keyOf) => {
    const groups = new Map();
    for (const l of logs) { const k = keyOf(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
    return [...groups.values()].map(pickMonth).map(({ date, value }) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
  };
  return [...by.values()].map(({ logs, ...e }) => {
    let points = onePer(logs, l => l.date.slice(0, 7));
    if (points.length < 2) points = onePer(logs, l => l.date);
    if (points.length < 2) return null;
    const de = points[0].value, para = points[points.length - 1].value;
    return { ...e, points, sessoes: new Set(logs.map(l => l.date)).size, de, para, pct: (para - de) / de * 100 };
  }).filter(Boolean);
}
