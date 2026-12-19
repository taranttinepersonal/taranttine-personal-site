// Desenha cada quadro do Stories (1080×1920): vídeo + esqueleto + ângulos + dados + resumo final.
import { BONES, METRICS, sampleAt, indexAt, fmtNum } from './motionAnalysis.js';

export const W = 1080;
export const H = 1920;
export const OUTRO_SECONDS = 4.6;

const C = {
  ink: '#0a0b0d',
  panel: 'rgba(11,12,15,0.80)',
  line: 'rgba(255,255,255,0.13)',
  gold: '#cfa44e',
  goldHi: '#ecca7e',
  teal: '#7be0d2',
  silver: '#e3e6ea',
  dim: '#98a0aa',
  faint: '#5d646d',
};
const F_DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
const F_TEXT = '"Inter", "Helvetica Neue", Arial, sans-serif';

// ---------- utilidades de desenho ----------

function spaced(ctx, text, x, y, spacing, align = 'left') {
  // letter-spacing manual (ctx.letterSpacing não existe em todo navegador)
  if (!spacing) { ctx.textAlign = align; ctx.fillText(text, x, y); return; }
  ctx.textAlign = 'left';
  const chars = [...text];
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  chars.forEach((ch, i) => { ctx.fillText(ch, cx, y); cx += widths[i] + spacing; });
}

function setFont(ctx, weight, size, family = F_TEXT) { ctx.font = `${weight} ${size}px ${family}`; }

function fitDisplay(ctx, text, maxW, startSize, weight = 800) {
  let size = startSize;
  setFont(ctx, weight, size, F_DISPLAY);
  while (ctx.measureText(text).width > maxW && size > 34) { size -= 2; setFont(ctx, weight, size, F_DISPLAY); }
  return size;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);

// ---------- renderizador ----------

export function createRenderer({ canvas, video, analysis, options }) {
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;

  const A = analysis;
  const vw = video.videoWidth, vh = video.videoHeight;
  const ar = vw / vh;
  const cover = ar <= 0.78;
  let dx = 0, dy = 0, dw = W, dh = H;
  if (cover) {
    const s = Math.max(W / vw, H / vh);
    dw = vw * s; dh = vh * s; dx = (W - dw) / 2; dy = (H - dh) / 2;
  } else {
    const s = W / vw;
    dw = W; dh = vh * s; dx = 0; dy = (H - dh) / 2;
  }

  // Fundo desfocado (barato: reduz e amplia) para vídeos que não são verticais.
  const small = document.createElement('canvas');
  small.width = 36; small.height = 64;
  const sctx = small.getContext('2d');

  // Grade fina, pré-desenhada.
  const grid = document.createElement('canvas');
  grid.width = W; grid.height = H;
  (() => {
    const g = grid.getContext('2d');
    g.strokeStyle = 'rgba(255,255,255,0.055)'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 90) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    for (let y = 0; y <= H; y += 90) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  })();

  // Séries reduzidas para os mini-gráficos (≤ 140 pontos).
  const SPARK_N = 140;
  const stride = Math.max(1, Math.floor(A.n / SPARK_N));
  const sparkIdx = [];
  for (let i = 0; i < A.n; i += stride) sparkIdx.push(i);
  if (sparkIdx[sparkIdx.length - 1] !== A.n - 1) sparkIdx.push(A.n - 1);

  const metricCards = A.display.map(d => {
    const lines = d.keys.map(k => sparkIdx.map(i => A.series[k][i]));
    const all = lines.flat();
    const lo = Math.min(...all), hi = Math.max(...all);
    return { ...d, lines, lo, hi, pad: Math.max(4, (hi - lo) * 0.12) };
  });

  const title = (options.title || '').trim() || 'Movimento';
  const student = (options.student || '').trim();
  const brand = (options.brand || 'TARANTTINE PERSONAL').toUpperCase();
  const t0 = A.times[0];

  // ---- coordenadas ----
  const pt = (p, fi) => {
    const i0 = Math.floor(fi), i1 = Math.min(A.n - 1, i0 + 1), f = fi - i0;
    const ch = A.smoothLm[p];
    const x = ch[0][i0] + (ch[0][i1] - ch[0][i0]) * f;
    const y = ch[1][i0] + (ch[1][i1] - ch[1][i0]) * f;
    return [dx + x * dw, dy + y * dh];
  };
  const fracIndex = (t) => {
    const i = indexAt(A.times, t);
    if (i >= A.n - 1) return A.n - 1;
    const f = (t - A.times[i]) / Math.max(1e-6, A.times[i + 1] - A.times[i]);
    return i + Math.max(0, Math.min(1, f));
  };
  const visOk = (p, i) => { const v = A.visFrames[Math.min(A.n - 1, Math.round(i))]; return v ? v[p] >= 0.3 : false; };

  // ---- camadas ----
  function drawBackground(tv) {
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
    if (!cover) {
      sctx.drawImage(video, 0, 0, small.width, small.height);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(small, 0, 0, W, H);
      ctx.fillStyle = 'rgba(8,9,11,0.72)'; ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.drawImage(grid, 0, 0);
    // Escurece topo e base para o texto ficar legível.
    let g = ctx.createLinearGradient(0, 0, 0, 700);
    g.addColorStop(0, 'rgba(6,7,9,0.92)'); g.addColorStop(0.5, 'rgba(6,7,9,0.64)'); g.addColorStop(1, 'rgba(6,7,9,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 700);
    g = ctx.createLinearGradient(0, 1240, 0, H);
    g.addColorStop(0, 'rgba(6,7,9,0)'); g.addColorStop(0.55, 'rgba(6,7,9,0.86)'); g.addColorStop(1, 'rgba(6,7,9,0.94)');
    ctx.fillStyle = g; ctx.fillRect(0, 1240, W, H - 1240);
  }

  function drawTrail(fi, intro) {
    const tr = A.trail;
    if (!tr || options.trail === 'none') return;
    const upto = Math.floor(fi);
    const windowN = Math.max(8, Math.round(A.n * (A.duration > 0 ? Math.min(1, 3.2 / A.duration) : 1)));
    const from = Math.max(0, upto - windowN);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pos = (i) => [dx + tr.xs[i] * dw, dy + tr.ys[i] * dh];
    for (let i = from + 1; i <= upto; i++) {
      const age = (upto - i) / windowN;
      const a = (1 - age) * 0.95 * intro;
      const [x0, y0] = pos(i - 1), [x1, y1] = pos(i);
      ctx.strokeStyle = `rgba(236,202,126,${a.toFixed(3)})`;
      ctx.lineWidth = 3 + (1 - age) * 3;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    const [hx, hy] = pos(Math.min(upto, A.n - 1));
    ctx.fillStyle = C.goldHi;
    ctx.beginPath(); ctx.arc(hx, hy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; ctx.stroke();
  }

  function drawSkeleton(fi, intro) {
    ctx.globalAlpha = intro;
    ctx.lineCap = 'round';
    // contorno escuro + linha clara
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.5)' : C.teal;
      ctx.lineWidth = pass === 0 ? 8 : 3.5;
      for (const [a, b] of BONES) {
        if (!visOk(a, fi) || !visOk(b, fi)) continue;
        const [x0, y0] = pt(a, fi), [x1, y1] = pt(b, fi);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    // pescoço/cabeça
    if (visOk(0, fi) && visOk(11, fi) && visOk(12, fi)) {
      const [nx, ny] = pt(0, fi), [sx1, sy1] = pt(11, fi), [sx2, sy2] = pt(12, fi);
      const mx = (sx1 + sx2) / 2, my = (sy1 + sy2) / 2;
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.5)' : C.teal; ctx.lineWidth = pass === 0 ? 8 : 3.5;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(nx, ny); ctx.stroke();
      }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(nx, ny, 7, 0, 7); ctx.fill();
    }
    // articulações
    const joints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    for (const p of joints) {
      if (!visOk(p, fi)) continue;
      const [x, y] = pt(p, fi);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawArcs(fi, tv, intro) {
    ctx.globalAlpha = intro;
    for (const card of metricCards) {
      if (card.group === 'trunk') { drawTrunk(fi, tv, card); continue; }
      // arco em todos os lados exibidos; o valor flutua só no lado mais visível.
      let bestKey = card.keys[0], bestVis = -1;
      for (const k of card.keys) { if (A.visOf[k] > bestVis) { bestVis = A.visOf[k]; bestKey = k; } }
      for (const k of card.keys) {
        const m = METRICS[k];
        const [pa, pb, pc] = m.pts;
        if (!visOk(pb, fi)) continue;
        const [ax, ay] = pt(pa, fi), [bx, by] = pt(pb, fi), [cx, cy] = pt(pc, fi);
        const a1 = Math.atan2(ay - by, ax - bx), a2 = Math.atan2(cy - by, cx - bx);
        let diff = ((a2 - a1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        const r = k === bestKey ? 64 : 48;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.arc(bx, by, r, a1, a1 + diff, diff < 0); ctx.closePath();
        ctx.fillStyle = k === bestKey ? 'rgba(207,164,78,0.28)' : 'rgba(207,164,78,0.14)'; ctx.fill();
        ctx.beginPath(); ctx.arc(bx, by, r, a1, a1 + diff, diff < 0);
        ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 8; ctx.stroke();
        ctx.strokeStyle = C.goldHi; ctx.lineWidth = 4; ctx.stroke();
        // vértice destacado
        ctx.fillStyle = C.goldHi; ctx.beginPath(); ctx.arc(bx, by, 9, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 2; ctx.stroke();
        if (k === bestKey) {
          const am = a1 + diff / 2;
          const lx = bx + Math.cos(am) * (r + 62), ly = by + Math.sin(am) * (r + 62);
          pill(lx, ly, card.label, sampleAt(A.series[k], A.times, tv));
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTrunk(fi, tv, card) {
    if (!visOk(11, fi) || !visOk(23, fi)) return;
    const [s1x, s1y] = pt(11, fi), [s2x, s2y] = pt(12, fi), [h1x, h1y] = pt(23, fi), [h2x, h2y] = pt(24, fi);
    const sx = (s1x + s2x) / 2, sy = (s1y + s2y) / 2, hx = (h1x + h2x) / 2, hy = (h1y + h2y) / 2;
    // vertical de referência
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy - 300); ctx.stroke();
    ctx.setLineDash([]);
    // linha do tronco
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(sx, sy); ctx.stroke();
    ctx.strokeStyle = C.goldHi; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(sx, sy); ctx.stroke();
    const a1 = -Math.PI / 2, a2 = Math.atan2(sy - hy, sx - hx);
    let diff = ((a2 - a1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const r = 80;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.arc(hx, hy, r, a1, a1 + diff, diff < 0); ctx.closePath();
    ctx.fillStyle = 'rgba(207,164,78,0.24)'; ctx.fill();
    ctx.beginPath(); ctx.arc(hx, hy, r, a1, a1 + diff, diff < 0);
    ctx.strokeStyle = C.goldHi; ctx.lineWidth = 4; ctx.stroke();
    const am = a1 + diff / 2;
    pill(hx + Math.cos(am) * (r + 62), hy + Math.sin(am) * (r + 62), card.label, sampleAt(A.series.trunk, A.times, tv));
  }

  function pill(x, y, label, value) {
    const val = `${Math.round(value)}°`;
    setFont(ctx, 800, 38, F_DISPLAY);
    const vwid = ctx.measureText(val).width;
    setFont(ctx, 600, 15, F_TEXT);
    const lwid = ctx.measureText(label.toUpperCase()).width + label.length * 1.6;
    const w = Math.max(vwid, lwid) + 28, h = 66;
    x = Math.max(30 + w / 2, Math.min(W - 30 - w / 2, x));
    y = Math.max(300 + h / 2, Math.min(1290 - h / 2, y));
    rr(ctx, x - w / 2, y - h / 2, w, h, 8);
    ctx.fillStyle = 'rgba(8,9,11,0.86)'; ctx.fill();
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C.dim; setFont(ctx, 600, 15, F_TEXT);
    spaced(ctx, label.toUpperCase(), x, y - 14, 1.6, 'center');
    ctx.fillStyle = '#fff'; setFont(ctx, 800, 38, F_DISPLAY); ctx.textAlign = 'center';
    ctx.fillText(val, x, y + 22);
  }

  function drawTitle(tv, intro) {
    const slide = (1 - intro) * -26;
    ctx.save(); ctx.globalAlpha = intro; ctx.translate(0, slide);
    ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 14;
    ctx.fillStyle = C.gold; setFont(ctx, 700, 23, F_TEXT);
    spaced(ctx, 'ANÁLISE DE MOVIMENTO', 60, 318, 6);
    const size = fitDisplay(ctx, title.toUpperCase(), 640, 92);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
    ctx.fillText(title.toUpperCase(), 58, 318 + size * 0.92);
    ctx.fillStyle = C.gold; ctx.fillRect(60, 318 + size * 0.92 + 18, 74, 4);
    if (student) {
      ctx.fillStyle = C.silver; setFont(ctx, 500, 30, F_TEXT); ctx.textAlign = 'left';
      ctx.fillText(student, 60, 318 + size * 0.92 + 64);
    }
    ctx.restore();
  }

  function drawRepCounter(tv, intro) {
    const total = A.reps.list.length;
    if (!total) return;
    let cur = 0;
    for (const r of A.reps.list) if (tv >= r.t0 - 0.0001) cur = r.n;
    const phaseDelta = sampleAt(A.primary.series, A.times, tv + 0.12) - sampleAt(A.primary.series, A.times, tv - 0.12);
    const phase = Math.abs(phaseDelta) < 2.2 ? null : (phaseDelta < 0 ? A.preset.flex : A.preset.ext);
    ctx.save(); ctx.globalAlpha = intro;
    ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 14;
    const x = W - 60;
    ctx.fillStyle = C.silver; setFont(ctx, 700, 22, F_TEXT);
    spaced(ctx, 'REPETIÇÃO', x, 318, 5, 'right');
    ctx.fillStyle = '#fff'; setFont(ctx, 800, 116, F_DISPLAY);
    const totalStr = ` /${String(total).padStart(2, '0')}`;
    setFont(ctx, 700, 40, F_DISPLAY);
    const totalW = ctx.measureText(totalStr).width;
    ctx.fillStyle = C.silver; ctx.textAlign = 'right';
    ctx.fillText(totalStr, x, 424);
    setFont(ctx, 800, 116, F_DISPLAY); ctx.fillStyle = '#fff';
    ctx.fillText(String(cur).padStart(2, '0'), x - totalW - 4, 424);
    if (phase) {
      setFont(ctx, 700, 22, F_TEXT);
      const tw = ctx.measureText(phase).width + phase.length * 3 + 34;
      rr(ctx, x - tw, 448, tw, 44, 6);
      ctx.fillStyle = 'rgba(207,164,78,0.2)'; ctx.fill();
      ctx.strokeStyle = C.gold; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = C.goldHi; spaced(ctx, phase, x - tw / 2, 478, 3, 'center');
    }
    ctx.restore();
  }

  function drawCards(tv, intro) {
    const n = metricCards.length;
    const gap = 20, left = 60, right = W - 60;
    const cw = (right - left - gap * (n - 1)) / n;
    const top = 1318, ch = 244;
    const fi = fracIndex(tv);
    ctx.save(); ctx.globalAlpha = intro;
    metricCards.forEach((card, ci) => {
      const x = left + ci * (cw + gap);
      rr(ctx, x, top, cw, ch, 8);
      ctx.fillStyle = C.panel; ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = C.gold; ctx.fillRect(x + 20, top + 18, 34, 3);
      ctx.fillStyle = C.dim; setFont(ctx, 700, 20, F_TEXT);
      spaced(ctx, card.label.toUpperCase(), x + 20, top + 52, 4);

      const vals = card.keys.map(k => sampleAt(A.series[k], A.times, tv));
      const main = vals.reduce((a, b) => a + b, 0) / vals.length;
      ctx.fillStyle = '#fff'; setFont(ctx, 800, n >= 3 ? 84 : 100, F_DISPLAY); ctx.textAlign = 'left';
      const mainStr = String(Math.round(main));
      ctx.fillText(mainStr, x + 18, top + 138);
      const mw = ctx.measureText(mainStr).width;
      ctx.fillStyle = C.goldHi; setFont(ctx, 700, 40, F_DISPLAY);
      ctx.fillText('°', x + 20 + mw, top + 108);
      if (card.keys.length === 2) {
        ctx.fillStyle = C.silver; setFont(ctx, 600, 20, F_TEXT); ctx.textAlign = 'right';
        ctx.fillText(`E ${Math.round(vals[0])}°`, x + cw - 18, top + 108);
        ctx.fillText(`D ${Math.round(vals[1])}°`, x + cw - 18, top + 136);
      }
      // mini-gráfico
      const gx = x + 18, gw = cw - 36, gy = top + 160, gh = 66;
      const yOf = (v) => gy + gh - ((v - (card.lo - card.pad)) / ((card.hi + card.pad) - (card.lo - card.pad))) * gh;
      const cut = sparkIdx.findIndex(i => i > fi);
      const upTo = cut === -1 ? sparkIdx.length : cut;
      card.lines.forEach((line, li) => {
        const col = li === 0 ? C.goldHi : C.silver;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2;
        ctx.beginPath();
        line.forEach((v, k) => { const px = gx + (k / (line.length - 1)) * gw; k ? ctx.lineTo(px, yOf(v)) : ctx.moveTo(px, yOf(v)); });
        ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let k = 0; k < upTo; k++) { const px = gx + (k / (line.length - 1)) * gw; k ? ctx.lineTo(px, yOf(line[k])) : ctx.moveTo(px, yOf(line[k])); }
        ctx.stroke();
        if (upTo > 0) {
          const k = upTo - 1;
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(gx + (k / (line.length - 1)) * gw, yOf(line[k]), 5.5, 0, 7); ctx.fill();
        }
      });
    });
    ctx.restore();
  }

  function drawBrand(intro) {
    ctx.save(); ctx.globalAlpha = intro;
    ctx.fillStyle = C.dim; setFont(ctx, 600, 18, F_TEXT);
    spaced(ctx, brand, W / 2, 1604, 7, 'center');
    ctx.restore();
  }

  // ---- fim: resumo da série ----
  function summaryTiles() {
    const S = A.stats, P = A.primary;
    const tiles = [];
    tiles.push({ label: 'REPETIÇÕES', value: S.reps, dec: 0, unit: '', sub: S.reps ? (A.stats.alternating ? 'lado mais ativo' : 'completas') : 'não identificadas' });
    if (S.avgTotal != null) {
      tiles.push({ label: 'TEMPO POR REPETIÇÃO', value: S.avgTotal, dec: 1, unit: ' s',
        sub: `${A.preset.flex.toLowerCase()} ${fmtNum(S.avgDown, 1)} s · ${A.preset.ext.toLowerCase()} ${fmtNum(S.avgUp, 1)} s` });
    }
    tiles.push({ label: `AMPLITUDE · ${P.label.toUpperCase()}`, value: S.rom, dec: 0, unit: '°', sub: `de ${Math.round(S.romMin)}° a ${Math.round(S.romMax)}°` });
    if (S.consistency != null) tiles.push({ label: 'CONSISTÊNCIA', value: S.consistency, dec: 0, unit: '%', sub: 'profundidade e ritmo' });
    if (S.symmetry != null) tiles.push({ label: `SIMETRIA · ${String(S.symmetryGroup).toUpperCase()}`, value: S.symmetry, dec: 0, unit: '%', sub: `diferença E×D de ${fmtNum(S.symmetryDiff, 0)}°` });
    if (tiles.length < 6 && A.reps.list.length >= 1) {
      const first = A.reps.list[0], last = A.reps.list[A.reps.list.length - 1];
      tiles.push({ label: 'TEMPO SOB TENSÃO', value: Math.max(0, last.t1 - first.t0), dec: 0, unit: ' s', sub: 'da 1ª à última repetição' });
    }
    if (tiles.length < 6 && A.display[1]) {
      const d2 = A.display[1];
      const s2 = d2.keys.length === 2 ? A.series[d2.keys[0]].map((v, i) => (v + A.series[d2.keys[1]][i]) / 2) : A.series[d2.keys[0]];
      const lo = Math.min(...s2), hi = Math.max(...s2);
      tiles.push({ label: `AMPLITUDE · ${d2.label.toUpperCase()}`, value: hi - lo, dec: 0, unit: '°', sub: `de ${Math.round(lo)}° a ${Math.round(hi)}°` });
    }
    return tiles.slice(0, 6);
  }
  const tiles = summaryTiles();

  function drawOutro(u) {
    // quadro final do vídeo escurecido
    ctx.fillStyle = 'rgba(6,7,9,0.9)'; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(grid, 0, 0);
    const a = easeOut(u / 0.5);
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = C.gold; setFont(ctx, 700, 23, F_TEXT);
    spaced(ctx, 'RESUMO DA SÉRIE', 60, 318, 6);
    const size = fitDisplay(ctx, title.toUpperCase(), 960, 96);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
    ctx.fillText(title.toUpperCase(), 58, 318 + size * 0.92);
    ctx.fillStyle = C.gold; ctx.fillRect(60, 318 + size * 0.92 + 18, 74, 4);
    if (student) { ctx.fillStyle = C.silver; setFont(ctx, 500, 30, F_TEXT); ctx.fillText(student, 60, 318 + size * 0.92 + 64); }
    ctx.restore();

    const gap = 24, tw = (W - 120 - gap) / 2, th = 196, top = 520;
    tiles.forEach((t, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 60 + col * (tw + gap), y = top + row * (th + gap);
      const k = easeOut((u - 0.25 - i * 0.12) / 0.7);
      if (k <= 0) return;
      ctx.save(); ctx.globalAlpha = k; ctx.translate(0, (1 - k) * 22);
      rr(ctx, x, y, tw, th, 8); ctx.fillStyle = 'rgba(16,17,21,0.92)'; ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = C.gold; ctx.fillRect(x + 22, y + 22, 34, 3);
      ctx.fillStyle = C.dim; setFont(ctx, 700, 20, F_TEXT);
      spaced(ctx, t.label, x + 22, y + 58, 3.2);
      const v = t.value * k;
      const str = fmtNum(v, t.dec);
      ctx.fillStyle = '#fff'; setFont(ctx, 800, 96, F_DISPLAY); ctx.textAlign = 'left';
      ctx.fillText(str, x + 20, y + 148);
      const sw = ctx.measureText(str).width;
      if (t.unit) { ctx.fillStyle = C.goldHi; setFont(ctx, 700, 40, F_DISPLAY); ctx.fillText(t.unit, x + 24 + sw, y + 148); }
      ctx.fillStyle = C.dim; setFont(ctx, 500, 22, F_TEXT); ctx.textAlign = 'right';
      ctx.fillText(t.sub, x + tw - 20, y + 180);
      ctx.restore();
    });

    // curva da série inteira, com as repetições marcadas
    const cy = top + 3 * (th + gap) + 8, chh = 170;
    const kc = easeOut((u - 0.9) / 0.8);
    if (kc > 0) {
      ctx.save(); ctx.globalAlpha = kc;
      rr(ctx, 60, cy, W - 120, chh, 8); ctx.fillStyle = 'rgba(16,17,21,0.92)'; ctx.fill();
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = C.dim; setFont(ctx, 700, 18, F_TEXT);
      spaced(ctx, `${A.primary.label.toUpperCase()} AO LONGO DA SÉRIE`, 82, cy + 36, 3.2);
      const s = A.primary.series, lo = A.reps.lo - 6, hi = A.reps.hi + 6;
      const gx = 82, gw = W - 164, gy = cy + 52, gh = chh - 76;
      const xOf = (i) => gx + (i / (A.n - 1)) * gw;
      const yOf = (v) => gy + gh - ((v - lo) / (hi - lo)) * gh;
      const shown = Math.floor((A.n - 1) * clamp01((u - 0.9) / 1.4));
      ctx.strokeStyle = C.goldHi; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      ctx.beginPath();
      const st = Math.max(1, Math.floor(A.n / 260));
      for (let i = 0; i <= shown; i += st) { i ? ctx.lineTo(xOf(i), yOf(s[i])) : ctx.moveTo(xOf(i), yOf(s[i])); }
      ctx.stroke();
      for (const r of A.reps.list) {
        if (r.valleyI > shown) continue;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(xOf(r.valleyI), yOf(s[r.valleyI]), 6, 0, 7); ctx.fill();
        ctx.fillStyle = C.dim; setFont(ctx, 700, 16, F_TEXT); ctx.textAlign = 'center';
        ctx.fillText(String(r.n), xOf(r.valleyI), Math.min(cy + chh - 8, yOf(s[r.valleyI]) + 24));
      }
      ctx.restore();
    }

    const kf = easeOut((u - 1.6) / 0.7);
    if (kf > 0) {
      ctx.save(); ctx.globalAlpha = kf;
      ctx.fillStyle = C.dim; setFont(ctx, 500, 20, F_TEXT); ctx.textAlign = 'center';
      ctx.fillText('Estimativa feita pelo vídeo. Não substitui a avaliação presencial.', W / 2, 1568);
      ctx.restore();
      drawBrand(kf);
    }
  }

  // ---- quadro completo ----
  function draw(tv, outroU = null) {
    if (outroU != null) {
      drawBackground(A.times[A.n - 1]);
      drawOutro(outroU);
      return;
    }
    const rel = tv - t0;
    const intro = easeOut(rel / 0.8);
    const fi = fracIndex(tv);
    drawBackground(tv);
    drawTrail(fi, intro);
    drawSkeleton(fi, intro);
    drawArcs(fi, tv, intro);
    drawTitle(tv, intro);
    drawRepCounter(tv, intro);
    drawCards(tv, intro);
    drawBrand(intro);
  }

  return { draw, width: W, height: H };
}
