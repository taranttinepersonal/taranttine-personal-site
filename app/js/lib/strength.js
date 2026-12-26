// Teste de força com dinamômetro: lista de testes e contas (puro, sem tela e sem banco).
// Valores em kgf. Cada lado guarda até 3 tentativas; vale a melhor.

export const MAX_ATTEMPTS = 3;
export const MAX_KGF = 500;
const G = 9.80665;

export const GROUPS = { perna: 'Joelho e quadril', ombro: 'Ombro e costas', geral: 'Força geral' };

// bilateral: mede cada lado. setup: como montar. care: quando não fazer.
export const TESTS = [
  { key: 'extensao_joelho', group: 'perna', label: 'Extensão de joelho', bilateral: true, angle: 90,
    setup: 'Sentado, quadril e joelho a 90°, tronco apoiado. Fita logo acima do tornozelo, sensor preso atrás, em linha reta com a perna.' },
  { key: 'flexao_joelho', group: 'perna', label: 'Flexão de joelho', bilateral: true, angle: 90,
    setup: 'Sentado, joelho a 90°. Fita logo acima do tornozelo, sensor preso à frente, em linha reta. O aluno puxa o calcanhar para trás.' },
  { key: 'abducao_quadril', group: 'perna', label: 'Abdução de quadril', bilateral: true, angle: 0,
    setup: 'Deitado de costas, pernas estendidas. Fita acima do tornozelo, sensor preso do lado da outra perna. O aluno abre a perna sem girar o pé.' },
  { key: 'aducao_quadril', group: 'perna', label: 'Adução de quadril', bilateral: true, angle: 0,
    setup: 'Deitado de costas, pernas estendidas. Fita acima do tornozelo, sensor preso do lado de fora. O aluno fecha a perna.' },
  { key: 'extensao_quadril', group: 'perna', label: 'Extensão de quadril', bilateral: true, angle: 0,
    setup: 'Em pé, tronco apoiado à frente. Fita acima do joelho, sensor preso à frente. O aluno leva a coxa para trás sem arquear a lombar.',
    care: 'Com dor lombar ou dor que desce pela perna, não faça força máxima aqui.' },
  { key: 'rot_externa_ombro', group: 'ombro', label: 'Rotação externa de ombro', bilateral: true, angle: 90,
    setup: 'Cotovelo a 90° colado no corpo, com uma toalha dobrada entre os dois. Alça na mão, sensor preso do lado da barriga. O aluno gira para fora.' },
  { key: 'rot_interna_ombro', group: 'ombro', label: 'Rotação interna de ombro', bilateral: true, angle: 90,
    setup: 'Mesma posição, com o sensor preso do lado de fora. O aluno gira para dentro.' },
  { key: 'remada', group: 'ombro', label: 'Remada isométrica', bilateral: true, angle: 90,
    setup: 'Sentado, peito apoiado, cotovelo a 90°. Alça na mão, sensor preso à frente na altura do cotovelo. O aluno puxa sem girar o tronco.' },
  { key: 'puxada_chao', group: 'geral', label: 'Puxada isométrica do meio da coxa', bilateral: false, angle: 135,
    setup: 'Em pé, barra presa no meio da coxa, joelhos pouco flexionados e tronco reto. O aluno empurra o chão e puxa a barra parada.',
    care: 'Passa fácil de 200 kgf: use sensor de 500 kg. Não faça em quem tem dor lombar ou hérnia sem liberação médica.' },
  { key: 'preensao', group: 'geral', label: 'Preensão palmar', bilateral: true, angle: 90,
    setup: 'Sentado, cotovelo a 90° sem apoio, punho reto. Precisa do dinamômetro de mão: o sensor de tração não mede este teste.' },
];
const BY_KEY = Object.fromEntries(TESTS.map(t => [t.key, t]));

const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
export const customKey = (name) => `x_${slug(name)}`;
// o teste criado por ele guarda o nome dentro do resultado
export function testInfo(key, result = {}) {
  return BY_KEY[key] || { key, label: result.name || key.replace(/^x_/, '').replace(/_/g, ' '), bilateral: true, custom: true, setup: 'Teste seu: anote a montagem na observação para repetir igual da próxima vez.' };
}
export const orderKeys = (tests) => { const pos = (k) => { const i = TESTS.findIndex(t => t.key === k); return i < 0 ? 99 : i; }; return Object.keys(tests || {}).sort((a, b) => pos(a) - pos(b) || a.localeCompare(b)); };
export const sidesOf = (info) => (info.bilateral ? ['l', 'r'] : ['b']);
export const SIDE_LABEL = { l: 'Esquerdo', r: 'Direito', b: 'Os dois juntos' };

// aceita "42,5" e "42.5"; fora da faixa vira null
export function parseKgf(v) {
  if (v == null || v === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= MAX_KGF ? Math.round(n * 10) / 10 : null;
}
const valid = (list) => (list || []).map(Number).filter(n => Number.isFinite(n) && n > 0);
export const best = (list) => { const v = valid(list); return v.length ? Math.max(...v) : null; };

// diferença entre as duas melhores tentativas, em %: alta = o número ainda não é confiável
export function spread(list) {
  const v = valid(list).sort((a, b) => b - a);
  return v.length < 2 ? null : (v[0] - v[1]) / v[0] * 100;
}
export const REPEAT_LIMIT = 10;

export function asymmetry(l, r) {
  if (!l || !r) return null;
  const pct = Math.abs(l - r) / Math.max(l, r) * 100;
  return { pct, weak: l === r ? null : l < r ? 'esquerdo' : 'direito' };
}
// Faixas de leitura, por convenção. A revisão de Parkinson et al. (2021) mostra que o corte de 10-15%
// tem pouca base: serve para acompanhar o aluno, não para classificar risco.
export function asymmetryLevel(pct) {
  if (pct == null) return null;
  if (pct < 10) return { cls: 'up', label: 'lados parecidos' };
  if (pct < 15) return { cls: 'warn', label: 'diferença para acompanhar' };
  return { cls: 'down', label: 'diferença grande' };
}
export const torqueNm = (kgf, armCm) => (kgf && armCm ? kgf * G * armCm / 100 : null);

export function summarizeTest(key, r = {}, weightKg = null) {
  const info = testInfo(key, r), sides = {};
  for (const s of sidesOf(info)) {
    const b = best(r[s]);
    sides[s] = { best: b, spread: spread(r[s]), perKg: b && weightKg ? b / weightKg : null, torque: torqueNm(b, r.arm) };
  }
  const asym = info.bilateral && !r.pain ? asymmetry(sides.l.best, sides.r.best) : null;
  return { key, info, sides, asym, level: asym ? asymmetryLevel(asym.pct) : null, pain: !!r.pain, done: Object.values(sides).some(s => s.best) };
}

export function summarize(results, weightKg = null) {
  const tests = results?.tests || {};
  const list = orderKeys(tests).map(k => summarizeTest(k, tests[k], weightKg)).filter(t => t.done || t.pain);
  return { list, ratios: hamQuad(tests), done: list.length };
}

// isquiotibiais ÷ quadríceps do mesmo lado: só para comparar o aluno com ele mesmo
export function hamQuad(tests) {
  const q = tests?.extensao_joelho, h = tests?.flexao_joelho;
  if (!q || !h || q.pain || h.pain) return null;
  const out = {};
  for (const s of ['l', 'r']) { const a = best(h[s]), b = best(q[s]); if (a && b) out[s] = a / b * 100; }
  return Object.keys(out).length ? out : null;
}

export const CHANGE_LIMIT = 10;
// mudança desde o teste anterior; sameSetup=false quando ângulo ou distância da fita mudaram
export function compareTest(key, cur, prev) {
  if (!cur || !prev || cur.pain || prev.pain) return null;
  const info = testInfo(key, cur), sides = {};
  for (const s of sidesOf(info)) {
    const a = best(prev[s]), b = best(cur[s]);
    if (a && b) { const pct = (b - a) / a * 100; sides[s] = { prev: a, pct, real: Math.abs(pct) >= CHANGE_LIMIT }; }
  }
  if (!Object.keys(sides).length) return null;
  const diff = (x, y, tol) => x != null && y != null && Math.abs(x - y) > tol;
  return { sides, sameSetup: !diff(cur.angle, prev.angle, 5) && !diff(cur.arm, prev.arm, 1) };
}
// o registro mais recente ANTES dele que tenha o mesmo teste (history: do mais novo para o mais antigo)
export function previousOf(history, key, beforeDate, ignoreId = null) {
  const h = (history || []).find(x => x.id !== ignoreId && x.recorded_at < beforeDate && x.results?.tests?.[key] && !x.results.tests[key].pain);
  return h ? { date: h.recorded_at, result: h.results.tests[key] } : null;
}
export function seriesOf(history, key) {
  const rows = [...(history || [])].reverse();
  const pts = (s) => rows.map(h => ({ date: h.recorded_at, r: h.results?.tests?.[key] })).filter(x => x.r && !x.r.pain && best(x.r[s])).map(x => ({ date: x.date, value: best(x.r[s]) }));
  return { l: pts('l'), r: pts('r'), b: pts('b') };
}

// Preensão palmar baixa em idosos: consenso europeu EWGSOP2 (Cruz-Jentoft et al., 2019): < 27 kg homens, < 16 kg mulheres.
export function gripAlert({ results, age, sexo }) {
  const r = results?.tests?.preensao;
  if (!r || r.pain || age == null || age < 60 || !['M', 'F'].includes(sexo)) return null;
  const top = Math.max(best(r.l) || 0, best(r.r) || 0), cut = sexo === 'M' ? 27 : 16;
  return top && top < cut ? `Preensão de ${fmt(top)} kgf, abaixo da referência do consenso europeu para idosos (${cut} kg). Vale conversar com o médico.` : null;
}

// ---- curva de força (sensor) ----
// samples: [{t: segundos, f: kgf}] em ordem
export function analyzeCurve(samples) {
  if (!samples || samples.length < 5) return null;
  let peak = 0, peakAt = 0;
  for (const s of samples) if (s.f > peak) { peak = s.f; peakAt = s.t; }
  if (peak < 1) return null;
  const thr = Math.max(1, peak * 0.05);
  let on = samples.findIndex((s, i) => s.f >= thr && samples.slice(i, i + 4).every(x => x.f >= thr));
  if (on < 0) on = 0;
  let off = samples.length - 1;
  while (off > on && samples[off].f < thr) off--;
  const t0 = samples[on].t;
  const at = (t) => {
    const i = samples.findIndex(s => s.t >= t);
    if (i < 0) return null; if (i === 0) return samples[0].f;
    const a = samples[i - 1], b = samples[i];
    return b.t === a.t ? b.f : a.f + (b.f - a.f) * (t - a.t) / (b.t - a.t);
  };
  const f200 = at(t0 + 0.2);
  // melhor média de 1 segundo seguido
  let mean1s = null;
  for (let i = on, j = on, sum = 0; j <= off; j++) {
    sum += samples[j].f;
    while (samples[j].t - samples[i].t > 1) sum -= samples[i++].f;
    if (samples[j].t - samples[i].t >= 0.95) mean1s = Math.max(mean1s ?? 0, sum / (j - i + 1));
  }
  return { peak, timeToPeak: peakAt - t0, contraction: samples[off].t - t0, mean1s, rfd: f200 == null ? null : (f200 - samples[on].f) * G / 0.2, onset: t0 };
}
// versão leve da curva para guardar no banco (até 60 pontos, começando no início da força)
export function compactCurve(samples, max = 60) {
  const a = analyzeCurve(samples); if (!a) return null;
  const part = samples.filter(s => s.t >= a.onset - 0.2 && s.t <= a.onset + a.contraction + 0.2);
  const step = Math.max(1, Math.ceil(part.length / max));
  return part.filter((_, i) => i % step === 0).map(s => [Math.round((s.t - a.onset) * 100) / 100, Math.round(Math.max(0, s.f) * 10) / 10]);
}

export const COLORS = { l: '#c98a14', r: '#2f9a6f', b: '#2f9a6f' };
export function curveSvg(curves, { w = 600, h = 150 } = {}) {
  const list = Object.entries(curves || {}).filter(([, c]) => Array.isArray(c) && c.length > 3);
  if (!list.length) return '';
  const all = list.flatMap(([, c]) => c), t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0])), top = Math.max(...all.map(p => p[1])) || 1;
  const x = (t) => 8 + (t - t0) / ((t1 - t0) || 1) * (w - 16), y = (f) => h - 8 - f / top * (h - 20);
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block" role="img" aria-label="Curva de força"><line x1="8" x2="${w - 8}" y1="${h - 8}" y2="${h - 8}" stroke="#999" stroke-width="1" opacity=".5"/>${list.map(([s, c]) => `<polyline fill="none" stroke="${COLORS[s] || COLORS.r}" stroke-width="2.5" stroke-linejoin="round" points="${c.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}"/>`).join('')}</svg>`;
}

export const fmt = (n, d = 1) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d }));
