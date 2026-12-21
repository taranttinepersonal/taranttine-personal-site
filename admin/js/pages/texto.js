import { MODES, reviewText, markedHtml } from '../lib/textReview.js';

const KEY = 'texto-revisor';
const KINDS = { ia: 'Soa de IA', formal: 'Palavra formal', longa: 'Frase longa' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderTexto(main) {
  let st = { text: '', mode: 'roteiro' };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}

  main.innerHTML = `
    <div class="admin-header"><div class="admin-title">Revisar texto</div></div>
    <div class="rd-tabs">${MODES.map(([k, l]) => `<button type="button" class="rd-tab${st.mode === k ? ' on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>
    <div class="admin-card">
      <textarea class="tx-in" id="tx-in" aria-label="Texto para revisar" placeholder="Cole aqui o roteiro, a legenda ou a mensagem.">${esc(st.text)}</textarea>
      <div class="admin-row-sub">Roda só no seu aparelho. No roteiro, linhas com "↳ troca:" e marcadores [assim] não contam.</div>
    </div>
    <div id="tx-out"></div>`;

  const input = main.querySelector('#tx-in');
  const out = main.querySelector('#tx-out');

  function draw() {
    st.text = input.value;
    localStorage.setItem(KEY, JSON.stringify(st));
    if (!st.text.trim()) { out.innerHTML = ''; return; }
    const { issues, stats } = reviewText(st.text, st.mode);
    const groups = Object.keys(KINDS).map(k => {
      // mesmo aviso repetido aparece uma vez, com a quantidade
      const seen = new Map();
      issues.filter(i => i.kind === k).forEach(i => seen.set(i.why, (seen.get(i.why) || 0) + 1));
      return seen.size ? `<div class="tx-group"><div class="tx-kind tx-${k}">${KINDS[k]}</div><ul>${[...seen].map(([why, n]) => `<li>${esc(why)}${n > 1 ? ` <b>×${n}</b>` : ''}</li>`).join('')}</ul></div>` : '';
    }).join('');
    out.innerHTML = `
      <div class="tx-stats">${stats.map(s => `<div class="tx-stat${s.warn ? ' warn' : ''}"><b>${s.value}</b><span>${s.label}</span></div>`).join('')}</div>
      ${issues.length
        ? `<div class="admin-card"><div class="tx-marked">${markedHtml(st.text, issues)}</div></div><div class="admin-card">${groups}</div>`
        : '<div class="admin-card">✅ Nada para apontar. Leia em voz alta mais uma vez antes de usar.</div>'}`;
  }

  input.addEventListener('input', draw);
  main.querySelector('.rd-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    st.mode = b.dataset.mode;
    main.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  draw();
}
