// Painel rápido do cliente: o menu dele + a prévia em celular do treino.
// Abre com dois cliques (ou dois toques) no cliente, em Clientes e em Presenciais.
import { createPhonePreview } from './phonePreview.js';

const MENU = [
  ['consulta', 'Consulta'], ['mapa', 'Mapa'], ['carnivora', 'Carnívora'], ['dados', 'Dados'], ['treino', 'Treino'],
  ['dieta', 'Dieta'], ['nutricao', 'Nutrição'], ['prescricao', 'Prescrição'], ['diario', '📓 Diário'],
  ['evolucao', 'Evolução'], ['cargas', '🏋 Treinos e cargas'], ['recuperacao', '⌚ Recuperação'], ['avaliacao', 'Avaliação'], ['relatorio', 'Relatório'],
];

// os mesmos botões na lista de clientes e no painel rápido
export function clientMenuHtml(c) {
  return MENU.filter(([page]) => page !== 'diario' || c.diario)
    .map(([page, label]) => `<a class="admin-btn${page === 'consulta' ? ' primary' : ''}" href="#/cliente/${c.id}/${page}">${label}</a>`)
    .join('');
}

// Dois cliques/toques no mesmo item. Conta os "click" em vez de usar "dblclick",
// que o Safari do iPhone não dispara de forma confiável.
export function onDoubleTap(root, selector, open) {
  if (!root) return;
  let last = null, at = 0;
  const control = 'a, button, input, select, textarea, summary, label';
  root.addEventListener('click', (e) => {
    const el = e.target.closest(selector);
    if (!el || e.target.closest(control)) return;
    const now = Date.now();
    if (el === last && now - at < 500) { last = null; open(el); return; }
    last = el; at = now;
  });
  // evita selecionar o texto no segundo clique
  root.addEventListener('mousedown', (e) => {
    if (e.detail > 1 && e.target.closest(selector) && !e.target.closest(control)) e.preventDefault();
  });
}

export function openClientPanel(host, client) {
  const overlay = document.createElement('div');
  overlay.className = 'cp-overlay';
  overlay.innerHTML = `
    <div class="cp-card" role="dialog" aria-modal="true" aria-label="Cliente ${esc(client.full_name)}">
      <div class="cp-head">
        <div class="cp-name">${esc(client.full_name)}</div>
        <button type="button" class="admin-btn" data-cp-close>Fechar</button>
      </div>
      <div class="cp-menu">
        ${client.modalidade === 'presencial' ? `<a class="admin-btn primary" href="#/presencial/${client.id}">Painel presencial</a>` : ''}
        ${clientMenuHtml(client)}
      </div>
      <div class="cp-phone"></div>
    </div>`;
  host.appendChild(overlay);

  const openedAt = Date.now();
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-cp-close]')) return close();
    // o terceiro clique de quem clicou rápido demais não deve fechar na hora
    if (e.target === overlay && Date.now() - openedAt > 500) close();
  });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);

  createPhonePreview(overlay.querySelector('.cp-phone'), client.id, { always: true });
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
