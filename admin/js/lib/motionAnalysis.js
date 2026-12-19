// Análise de movimento a partir de pontos do corpo (MediaPipe Pose, 33 pontos).
// Módulo puro: não mexe em DOM nem em rede, para poder ser testado isoladamente.

// Índices dos pontos do MediaPipe Pose. "L" e "R" são o lado esquerdo/direito DA PESSOA.
export const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_FOOT: 31, R_FOOT: 32,
};

// Ligações usadas para desenhar o esqueleto.
export const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [27, 29], [28, 30], [29, 31], [30, 32],
];

// Cada métrica é um ângulo entre 3 pontos (a–vértice–c), ou a inclinação do tronco.
// grupo = articulação (esq/dir juntas); lado = L/R.
export const METRICS = {
  knee_L:     { group: 'knee',     side: 'L', label: 'Joelho',   pts: [23, 25, 27] },
  knee_R:     { group: 'knee',     side: 'R', label: 'Joelho',   pts: [24, 26, 28] },
  hip_L:      { group: 'hip',      side: 'L', label: 'Quadril',  pts: [11, 23, 25] },
  hip_R:      { group: 'hip',      side: 'R', label: 'Quadril',  pts: [12, 24, 26] },
  elbow_L:    { group: 'elbow',    side: 'L', label: 'Cotovelo', pts: [11, 13, 15] },
  elbow_R:    { group: 'elbow',    side: 'R', label: 'Cotovelo', pts: [12, 14, 16] },
  shoulder_L: { group: 'shoulder', side: 'L', label: 'Ombro',    pts: [13, 11, 23] },
  shoulder_R: { group: 'shoulder', side: 'R', label: 'Ombro',    pts: [14, 12, 24] },
  trunk:      { group: 'trunk',    side: null, label: 'Tronco',  pts: null, kind: 'trunk' },
};

export const GROUP_LABEL = { knee: 'Joelho', hip: 'Quadril', elbow: 'Cotovelo', shoulder: 'Ombro', trunk: 'Tronco' };
const GROUPS = ['knee', 'hip', 'elbow', 'shoulder', 'trunk'];

// Predefinições por exercício. `groups` = articulações em destaque (vazio = automático).
// `flex`/`ext` = o que dizer quando o ângulo fecha / abre.
export const PRESETS = [
  { id: 'auto',       name: 'Automático (qualquer exercício)', groups: [], flex: 'FECHANDO', ext: 'ABRINDO' },
  { id: 'agachamento', name: 'Agachamento', groups: ['knee', 'hip', 'trunk'], flex: 'DESCIDA', ext: 'SUBIDA' },
  { id: 'afundo',     name: 'Afundo / Passada / Búlgaro', groups: ['knee', 'hip', 'trunk'], flex: 'DESCIDA', ext: 'SUBIDA' },
  { id: 'legpress',   name: 'Leg press', groups: ['knee', 'hip'], flex: 'DESCIDA', ext: 'EMPURRAR' },
  { id: 'terra',      name: 'Levantamento terra / Stiff', groups: ['hip', 'knee', 'trunk'], flex: 'DESCIDA', ext: 'SUBIDA' },
  { id: 'gluteo',     name: 'Elevação pélvica / Glúteo', groups: ['hip', 'knee'], flex: 'DESCIDA', ext: 'SUBIDA' },
  { id: 'extensora',  name: 'Cadeira extensora / flexora', groups: ['knee'], flex: 'FLEXÃO', ext: 'EXTENSÃO' },
  { id: 'supino',     name: 'Supino / Flexão de braço', groups: ['elbow', 'shoulder'], flex: 'DESCIDA', ext: 'EMPURRAR' },
  { id: 'desenv',     name: 'Desenvolvimento / Press', groups: ['elbow', 'shoulder'], flex: 'DESCIDA', ext: 'EMPURRAR' },
  { id: 'remada',     name: 'Remada / Puxada', groups: ['elbow', 'shoulder', 'trunk'], flex: 'PUXAR', ext: 'VOLTAR' },
  { id: 'rosca',      name: 'Rosca bíceps', groups: ['elbow', 'shoulder'], flex: 'CONTRAÇÃO', ext: 'DESCIDA' },
  { id: 'triceps',    name: 'Tríceps (testa / corda / banco)', groups: ['elbow', 'shoulder'], flex: 'DESCIDA', ext: 'EXTENSÃO' },
  { id: 'elevacao',   name: 'Elevação lateral / frontal', groups: ['shoulder', 'elbow'], flex: 'DESCIDA', ext: 'SUBIDA' },
  { id: 'abdominal',  name: 'Abdominal / Core', groups: ['hip', 'trunk'], flex: 'CONTRAÇÃO', ext: 'VOLTA' },
  { id: 'mobilidade', name: 'Mobilidade / Funcional / Outro', groups: [], flex: 'FECHANDO', ext: 'ABRINDO' },
];

export function presetById(id) { return PRESETS.find(p => p.id === id) || PRESETS[0]; }

// ---------- utilidades numéricas ----------

export function gaussianSmooth(arr, sigma = 1.6) {
  const n = arr.length;
  if (n < 3 || sigma <= 0) return arr.slice();
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i++) { const w = Math.exp(-(i * i) / (2 * sigma * sigma)); kernel.push(w); sum += w; }
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0, wsum = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue; // nas pontas usa só o que existe (sem puxar para zero)
      const v = arr[j];
      if (v == null || Number.isNaN(v)) continue;
      const w = kernel[k + radius];
      acc += v * w; wsum += w;
    }
    out[i] = wsum > 0 ? acc / wsum : null;
  }
  return out;
}

// Preenche buracos (null) por interpolação linear; pontas repetem o vizinho mais próximo.
export function fillGaps(arr) {
  const out = arr.slice();
  const n = out.length;
  let first = out.findIndex(v => v != null && !Number.isNaN(v));
  if (first === -1) return out.map(() => 0);
  for (let i = 0; i < first; i++) out[i] = out[first];
  let last = first;
  for (let i = first + 1; i < n; i++) {
    if (out[i] != null && !Number.isNaN(out[i])) {
      if (i - last > 1) {
        for (let k = last + 1; k < i; k++) out[k] = out[last] + (out[i] - out[last]) * ((k - last) / (i - last));
      }
      last = i;
    }
  }
  for (let i = last + 1; i < n; i++) out[i] = out[last];
  return out;
}

export function percentile(arr, p) {
  const s = arr.filter(v => v != null && !Number.isNaN(v)).sort((a, b) => a - b);
  if (!s.length) return 0;
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

function pearson(a, b) {
  const n = Math.min(a.length, b.length);
  const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const stdev = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };

// ---------- geometria ----------

function angle3(a, b, c) {
  // ângulo em b, entre os segmentos b→a e b→c (graus), em 2D ou 3D
  const v1 = a.map((x, i) => x - b[i]);
  const v2 = c.map((x, i) => x - b[i]);
  const dot = v1.reduce((s, x, i) => s + x * v2[i], 0);
  const n1 = Math.hypot(...v1), n2 = Math.hypot(...v2);
  if (n1 < 1e-6 || n2 < 1e-6) return null;
  return Math.acos(Math.max(-1, Math.min(1, dot / (n1 * n2)))) * 180 / Math.PI;
}

// Inclinação do tronco em relação à vertical (0° = em pé, 90° = horizontal).
function trunkAngle(world) {
  const sh = [(world[11][0] + world[12][0]) / 2, (world[11][1] + world[12][1]) / 2, (world[11][2] + world[12][2]) / 2];
  const hp = [(world[23][0] + world[24][0]) / 2, (world[23][1] + world[24][1]) / 2, (world[23][2] + world[24][2]) / 2];
  // No mundo do MediaPipe o eixo Y aponta para baixo; o tronco em pé vai do quadril (y maior) para o ombro (y menor).
  const v = [sh[0] - hp[0], sh[1] - hp[1], sh[2] - hp[2]];
  const up = [0, -1, 0];
  const n = Math.hypot(...v);
  if (n < 1e-6) return null;
  const dot = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
  return Math.acos(Math.max(-1, Math.min(1, dot / n))) * 180 / Math.PI;
}

// ---------- análise principal ----------

/**
 * frames: [{ t, lm: [[x,y,v]*33] (normalizado 0–1), world: [[x,y,z]*33] (metros), vis: [v*33] } | null]
 * opts: { presetId, trailChoice }
 */
export function analyze(frames, opts = {}) {
  const preset = presetById(opts.presetId);
  const n = frames.length;
  const times = frames.map(f => f ? f.t : null);
  const valid = frames.filter(Boolean);
  if (valid.length < Math.max(8, n * 0.35)) {
    return { ok: false, reason: 'Não consegui acompanhar o corpo na maior parte do vídeo. Grave com o corpo inteiro no quadro, câmera parada e boa luz.' };
  }

  // 1) Suaviza os pontos (zero atraso) para o esqueleto não tremer.
  const smoothLm = [];
  const smoothWorld = [];
  for (let p = 0; p < 33; p++) {
    const chans = [0, 1, 2].map(c => gaussianSmooth(fillGaps(frames.map(f => f ? f.lm[p][c] : null)), 1.4));
    smoothLm.push(chans);
    const wch = [0, 1, 2].map(c => gaussianSmooth(fillGaps(frames.map(f => f ? f.world[p][c] : null)), 2.0));
    smoothWorld.push(wch);
  }
  const lmAt = (i) => smoothLm.map(ch => [ch[0][i], ch[1][i]]);
  const worldAt = (i) => smoothWorld.map(ch => [ch[0][i], ch[1][i], ch[2][i]]);
  const visMean = (pts) => mean(frames.filter(Boolean).map(f => mean(pts.map(p => f.vis[p]))));

  // 2) Ângulos de todas as métricas por quadro.
  const series = {};
  const visOf = {};
  for (const [key, m] of Object.entries(METRICS)) {
    const raw = [];
    for (let i = 0; i < n; i++) {
      if (!frames[i]) { raw.push(null); continue; }
      const w = worldAt(i);
      raw.push(m.kind === 'trunk' ? trunkAngle(w) : angle3(w[m.pts[0]], w[m.pts[1]], w[m.pts[2]]));
    }
    series[key] = gaussianSmooth(fillGaps(raw), 1.8);
    visOf[key] = m.kind === 'trunk' ? visMean([11, 12, 23, 24]) : visMean(m.pts);
  }

  // 3) Amplitude de cada métrica (p95 − p5, ignora picos soltos).
  const rom = {};
  for (const key of Object.keys(series)) {
    rom[key] = percentile(series[key], 0.95) - percentile(series[key], 0.05);
  }

  // 4) Quais articulações destacar.
  let groups = preset.groups.slice();
  const groupRom = (g) => {
    const keys = Object.keys(METRICS).filter(k => METRICS[k].group === g);
    return Math.max(...keys.map(k => rom[k] * Math.min(1, visOf[k] / 0.6)));
  };
  if (!groups.length) {
    const ranked = GROUPS.map(g => ({ g, r: groupRom(g) })).sort((a, b) => b.r - a.r);
    groups = ranked.filter(x => x.r >= 18).slice(0, 3).map(x => x.g);
    if (!groups.length) groups = ranked.slice(0, 2).map(x => x.g);
  } else {
    // Mantém só as que realmente se mexem; sempre fica com pelo menos 1.
    const moving = groups.filter(g => groupRom(g) >= 12);
    groups = moving.length ? moving : groups.slice(0, 1);
    groups = groups.slice(0, 3);
  }

  // 5) Para cada articulação: usa o(s) lado(s) com boa visibilidade.
  const display = [];
  for (const g of groups) {
    if (g === 'trunk') { display.push({ group: g, label: GROUP_LABEL[g], keys: ['trunk'] }); continue; }
    const kL = `${g}_L`, kR = `${g}_R`;
    const okL = visOf[kL] >= 0.5, okR = visOf[kR] >= 0.5;
    let keys;
    if (okL && okR) keys = [kL, kR];
    else if (okL) keys = [kL];
    else if (okR) keys = [kR];
    else keys = [visOf[kL] >= visOf[kR] ? kL : kR];
    display.push({ group: g, label: GROUP_LABEL[g], keys });
  }
  // Ordem: maior amplitude primeiro.
  display.sort((a, b) => groupRom(b.group) - groupRom(a.group));

  // 6) Sinal principal para contar repetições.
  const primary = display[0];
  const warningsEarly = [];
  let alternating = false;
  let primarySeries;
  if (primary.keys.length === 2) {
    const [kA, kB] = primary.keys;
    const corr = pearson(series[kA], series[kB]);
    if (corr < 0.35) {
      // Lados em oposição (perna alternada, passada, marcha): a média some, então conta pelo lado mais ativo.
      alternating = true;
      const best = rom[kA] >= rom[kB] ? kA : kB;
      primarySeries = series[best].slice();
      warningsEarly.push(`Movimento alternado ou de um lado só: contei as repetições do lado ${METRICS[best].side === 'L' ? 'esquerdo' : 'direito'}, que se mexeu mais.`);
    } else {
      primarySeries = series[kA].map((v, i) => (v + series[kB][i]) / 2);
    }
  } else {
    primarySeries = series[primary.keys[0]].slice();
  }
  const times_ = times.map((t, i) => t ?? (i ? times[i - 1] : 0));
  const reps = detectReps(primarySeries, times_);

  // 7) Estatísticas finais.
  const stats = buildStats(reps, primarySeries, alternating ? display.map(d => ({ ...d, keys: d.group === primary.group ? [d.keys[0]] : d.keys })) : display, series, times_);
  stats.alternating = alternating;
  if (alternating) { stats.symmetry = null; stats.symmetryGroup = null; }

  // 8) Rastro (trajetória) — ponto que mais se desloca, medido pelo tamanho do tronco.
  const trail = pickTrail(smoothLm, n, opts.trailChoice || 'auto', display);

  // 9) Aviso de qualidade.
  const meanVis = mean([...Object.values(visOf)]);
  const coverage = valid.length / n;
  const warnings = [...warningsEarly];
  if (coverage < 0.9) warnings.push('Em parte do vídeo o corpo saiu do quadro ou ficou encoberto.');
  if (meanVis < 0.55) warnings.push('Alguns pontos do corpo ficaram pouco visíveis; os ângulos podem ter margem de erro maior.');
  if (reps.list.length === 0) warnings.push('Não identifiquei repetições completas. Os ângulos continuam valendo.');

  return {
    ok: true,
    presetId: preset.id,
    preset,
    n, times: times_,
    duration: times_[n - 1] - times_[0],
    smoothLm, // [ponto][canal][quadro]
    visFrames: frames.map(f => f ? f.vis : null),
    series, rom, visOf,
    display, primary: { ...primary, series: primarySeries },
    reps, stats, trail, warnings, coverage,
    lmAt, worldAt,
  };
}

// ---------- repetições ----------

export function detectReps(series, times) {
  const n = series.length;
  const lo = percentile(series, 0.05), hi = percentile(series, 0.95);
  const range = hi - lo;
  const empty = { list: [], valleys: [], peaks: [], range, lo, hi };
  if (n < 8 || range < 15) return empty;

  // Histerese: só aceita um extremo quando o sinal se afasta o bastante dele.
  const thr = Math.max(12, range * 0.4);
  const ext = []; // {i, type:'min'|'max'}
  let mode = null; // procurando 'min' ou 'max'
  let candI = 0, candV = series[0];
  let lastPeak = series[0], lastPeakI = 0, lastValley = series[0], lastValleyI = 0;
  for (let i = 1; i < n; i++) {
    const v = series[i];
    if (mode === null) {
      if (v > lastPeak) { lastPeak = v; lastPeakI = i; }
      if (v < lastValley) { lastValley = v; lastValleyI = i; }
      if (lastPeak - v >= thr && lastPeakI <= i) { ext.push({ i: lastPeakI, type: 'max' }); mode = 'min'; candI = i; candV = v; }
      else if (v - lastValley >= thr) { ext.push({ i: lastValleyI, type: 'min' }); mode = 'max'; candI = i; candV = v; }
    } else if (mode === 'min') {
      if (v < candV) { candV = v; candI = i; }
      if (v - candV >= thr) { ext.push({ i: candI, type: 'min' }); mode = 'max'; candV = v; candI = i; }
    } else {
      if (v > candV) { candV = v; candI = i; }
      if (candV - v >= thr) { ext.push({ i: candI, type: 'max' }); mode = 'min'; candV = v; candI = i; }
    }
  }
  // Extremo "em andamento" no fim conta se já passou de metade do caminho.
  if (mode === 'min' && series[candI] <= lo + range * 0.35) ext.push({ i: candI, type: 'min' });
  if (mode === 'max' && series[candI] >= hi - range * 0.35) ext.push({ i: candI, type: 'max' });

  const valleys = ext.filter(e => e.type === 'min').map(e => e.i);
  const peaks = ext.filter(e => e.type === 'max').map(e => e.i);

  // Uma repetição = ciclo completo; usa o vale (ponto de maior flexão) como âncora.
  const list = [];
  for (let k = 0; k < valleys.length; k++) {
    const vi = valleys[k];
    const prevPeak = [...peaks].reverse().find(p => p < vi);
    const nextPeak = peaks.find(p => p > vi);
    const startI = prevPeak != null ? prevPeak : (k === 0 ? 0 : valleys[k - 1]);
    const endI = nextPeak != null ? nextPeak : n - 1;
    // Só vale se tiver as duas fases (descida e subida) com amplitude de verdade.
    const topBefore = prevPeak != null ? series[prevPeak] : null;
    const topAfter = nextPeak != null ? series[nextPeak] : null;
    const depthBefore = topBefore != null ? topBefore - series[vi] : 0;
    const depthAfter = topAfter != null ? topAfter - series[vi] : 0;
    if (Math.max(depthBefore, depthAfter) < thr) continue;
    const t0 = times[startI], tv = times[vi], t1 = times[endI];
    list.push({
      n: list.length + 1, startI, valleyI: vi, endI,
      t0, tv, t1,
      tDown: tv - t0, tUp: t1 - tv, tTotal: t1 - t0,
      min: series[vi],
      top: Math.max(topBefore ?? -Infinity, topAfter ?? -Infinity),
      partial: prevPeak == null || nextPeak == null,
    });
  }
  return { list, valleys, peaks, range, lo, hi };
}

function buildStats(reps, primarySeries, display, series, times) {
  const full = reps.list.filter(r => !r.partial);
  const base = full.length >= 2 ? full : reps.list;
  const count = reps.list.length;
  const depth = base.map(r => r.top - r.min);
  const stats = {
    reps: count,
    rom: reps.range,
    romMin: reps.lo, romMax: reps.hi,
    avgDown: base.length ? mean(base.map(r => r.tDown)) : null,
    avgUp: base.length ? mean(base.map(r => r.tUp)) : null,
    avgTotal: base.length ? mean(base.map(r => r.tTotal)) : null,
    consistency: null,
    symmetry: null,
    symmetryGroup: null,
    bestRep: null,
  };
  if (base.length >= 2) {
    const cvDepth = stdev(base.map(r => r.min)) / Math.max(1, reps.range);
    const cvTime = stdev(base.map(r => r.tTotal)) / Math.max(0.1, mean(base.map(r => r.tTotal)));
    stats.consistency = Math.round(Math.max(0, Math.min(100, 100 - (cvDepth * 100 * 1.2 + cvTime * 100 * 0.8))));
  }
  // Simetria: compara esquerdo × direito nos pontos de maior flexão das repetições.
  const bi = display.find(d => d.keys.length === 2);
  if (bi && base.length) {
    const [kA, kB] = bi.keys;
    const diffs = base.map(r => Math.abs(series[kA][r.valleyI] - series[kB][r.valleyI]));
    const d = mean(diffs);
    stats.symmetry = Math.round(Math.max(0, Math.min(100, 100 - d * 2)));
    stats.symmetryDiff = d;
    stats.symmetryGroup = bi.label;
  }
  return stats;
}

// ---------- rastro ----------

function pickTrail(smoothLm, n, choice, display) {
  const cand = {
    wrist: { label: 'punhos', pts: [15, 16] },
    ankle: { label: 'tornozelos', pts: [27, 28] },
    hip: { label: 'quadril', pts: [23, 24] },
    shoulder: { label: 'ombros', pts: [11, 12] },
  };
  if (choice === 'none') return null;
  const path = (pts) => {
    const xs = [], ys = [];
    for (let i = 0; i < n; i++) {
      xs.push(mean(pts.map(p => smoothLm[p][0][i])));
      ys.push(mean(pts.map(p => smoothLm[p][1][i])));
    }
    return { xs, ys };
  };
  const spread = (pth) => (Math.max(...pth.ys) - Math.min(...pth.ys)) + (Math.max(...pth.xs) - Math.min(...pth.xs));
  let key = choice;
  if (!cand[key]) {
    const groups = display.map(d => d.group);
    const order = groups.includes('elbow') || groups.includes('shoulder') ? ['wrist', 'hip', 'shoulder'] : ['hip', 'shoulder', 'wrist'];
    key = order.map(k => ({ k, s: spread(path(cand[k].pts)) })).sort((a, b) => b.s - a.s)[0].k;
  }
  const p = path(cand[key].pts);
  return { key, label: cand[key].label, xs: p.xs, ys: p.ys };
}

// Valor interpolado de uma série em um instante.
export function sampleAt(series, times, t) {
  const n = series.length;
  if (!n) return 0;
  if (t <= times[0]) return series[0];
  if (t >= times[n - 1]) return series[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
  const f = (t - times[lo]) / Math.max(1e-6, times[hi] - times[lo]);
  return series[lo] + (series[hi] - series[lo]) * f;
}

export function indexAt(times, t) {
  const n = times.length;
  if (t <= times[0]) return 0;
  if (t >= times[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid; }
  return lo;
}

export function fmtNum(v, d = 0) {
  if (v == null || Number.isNaN(v)) return '–';
  return v.toFixed(d).replace('.', ',');
}
