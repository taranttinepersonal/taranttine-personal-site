// Janela de medição ao vivo: zera o sensor, conta 3, mede 5 segundos e mostra a curva. Devolve {kgf, curve} ou null.
import { analyzeCurve, compactCurve, fmt } from '../../../app/js/lib/strength.js';

const COUNTDOWN = 3, DURATION = 5, REST_LIMIT = 1; // segundos, segundos, kgf aceitos com o sensor parado
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function openMeasure({ sensor, title, best = null }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'st-modal'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
    el.innerHTML = `<div class="st-panel">
      <div class="ft-head"><div class="admin-row-name">${esc(title)}</div><button class="ag-btn" data-a="close" aria-label="Fechar">✕</button></div>
      ${sensor.simulated ? '<span class="pc-badge warn">sensor simulado</span>' : ''}
      <div class="st-status" aria-live="polite"></div>
      <div class="st-big"><span>0</span><small>kgf</small></div>
      <canvas class="st-canvas" width="900" height="300"></canvas>
      <div class="st-stats"></div>
      <div class="ag-actions st-buttons"></div></div>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s), big = $('.st-big span'), ctx = $('canvas').getContext('2d');
    const status = (t) => { $('.st-status').textContent = t; };
    const buttons = (list) => { $('.st-buttons').innerHTML = list.map(([a, t, primary]) => `<button class="admin-btn ${primary ? 'primary' : ''}" data-a="${a}">${t}</button>`).join(''); };
    let phase = 'ready', now = 0, samples = [], result = null, timer = null, raf = 0, closed = false, received = false;
    const prevChange = sensor.onChange;

    sensor.onSample = (s) => {
      now = s.f; received = true;
      if (phase === 'measure') samples.push(s);
    };
    sensor.onChange = () => { prevChange?.(); if (!sensor.connected && !closed) { clearInterval(timer); phase = 'lost'; status('O sensor desconectou. Feche, conecte de novo e repita.'); buttons([['close', 'Fechar', true]]); } };

    function draw() {
      raf = requestAnimationFrame(draw);
      const shown = phase === 'done' ? result.peak : now;
      big.textContent = fmt(Math.max(0, shown));
      const { width: w, height: h } = ctx.canvas;
      ctx.clearRect(0, 0, w, h);
      const top = Math.max(10, best || 0, ...samples.map(s => s.f)) * 1.1, y = (f) => h - 10 - Math.max(0, f) / top * (h - 20);
      ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, h - 10); ctx.lineTo(w, h - 10); ctx.stroke();
      if (best) { ctx.setLineDash([10, 8]); ctx.strokeStyle = '#c8a864'; ctx.beginPath(); ctx.moveTo(0, y(best)); ctx.lineTo(w, y(best)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#c8a864'; ctx.font = '24px Inter, sans-serif'; ctx.fillText(`melhor: ${fmt(best)}`, 8, y(best) - 8); }
      if (samples.length > 1) { const t0 = samples[0].t; ctx.strokeStyle = '#00B894'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.beginPath(); samples.forEach((s, i) => { const x = (s.t - t0) / DURATION * w; i ? ctx.lineTo(x, y(s.f)) : ctx.moveTo(x, y(s.f)); }); ctx.stroke(); }
    }
    function ready(text = 'Com a fita sem tensão, toque em Zerar. Depois, Começar.') {
      phase = 'ready'; samples = []; result = null; $('.st-stats').innerHTML = ''; status(text); buttons([['tare', 'Zerar'], ['go', 'Começar', true]]);
    }
    function countdown() {
      if (!received) { status('Ainda não chegou leitura do sensor. Espere um instante e tente de novo.'); return; }
      if (Math.abs(now) > REST_LIMIT) { status(`O sensor marca ${fmt(now)} kgf parado. Alivie a fita e toque em Zerar antes.`); return; }
      phase = 'count'; let n = COUNTDOWN; status(`Prepare... ${n}`); buttons([['cancel', 'Cancelar']]);
      sensor.effort?.(28 + Math.random() * 14);
      if (sensor.effort) sensor._effort.at += COUNTDOWN * 1000;
      timer = setInterval(() => { n--; if (n > 0) { status(`Prepare... ${n}`); return; } clearInterval(timer); measure(); }, 1000);
    }
    function measure() {
      phase = 'measure'; samples = []; let left = DURATION; status(`Força! ${left}`);
      timer = setInterval(() => { left--; if (left > 0) { status(`Força! ${left}`); return; } clearInterval(timer); finish(); }, 1000);
    }
    function finish() {
      result = analyzeCurve(samples);
      if (!result) { ready('Não houve força suficiente. Tente de novo.'); return; }
      phase = 'done'; status('Pronto. Descanse 1 minuto antes da próxima.');
      const cell = (l, v) => `<div><small>${l}</small><b>${v}</b></div>`;
      $('.st-stats').innerHTML = cell('Pico', `${fmt(result.peak)} kgf`) + cell('Média de 1 s', result.mean1s ? `${fmt(result.mean1s)} kgf` : '—') + cell('Até o pico', `${fmt(result.timeToPeak)} s`) + cell('Subida da força', result.rfd != null ? `${fmt(result.rfd, 0)} N/s` : '—')
        + '<p>A subida da força (primeiros 0,2 s) varia muito de um teste para outro. Use o pico para comparar.</p>';
      buttons([['again', 'Repetir'], ['use', 'Usar este valor', true]]);
    }
    async function close(value) {
      if (closed) return; closed = true;
      clearInterval(timer); cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey);
      sensor.onSample = null; sensor.onChange = prevChange; el.remove();
      if (sensor.connected) await sensor.stop().catch(e => console.error(e));
      resolve(value);
    }
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'close') close(null);
      else if (a === 'tare') { try { await sensor.tare(); status('Zerado. Toque em Começar.'); } catch (err) { console.error(err); status('Não consegui zerar. Tente de novo.'); } }
      else if (a === 'go') countdown();
      else if (a === 'cancel') { clearInterval(timer); ready(); }
      else if (a === 'again') ready();
      else if (a === 'use') close({ kgf: Math.round(result.peak * 10) / 10, curve: compactCurve(samples) });
    });
    ready(); draw();
    sensor.start().catch((err) => { console.error(err); status('O sensor não começou a medir. Feche e conecte de novo.'); });
  });
}
