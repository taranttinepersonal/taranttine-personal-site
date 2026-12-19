// Mapa educativo das vias metabólicas: escolha um estado (alimentado, jejum, treino,
// baixo carboidrato) e veja o que cada órgão faz e quais vias estão ligadas. Cada
// via abre uma ficha de consulta. Serve para estudar e para explicar ao paciente.
import { loadFontes } from '../lib/radarData.js';
import { STATES, VIAS, VIA_BY_ID, GRUPOS, EIXO_TITULO } from '../lib/viasData.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ACT = ['desligada', 'baixa', 'média', 'alta'];
const ORGAOS = [['cerebro', 'Cérebro'], ['adiposo', 'Tecido adiposo'], ['figado', 'Fígado'], ['musculo', 'Músculo']];
const HORM = [['insulina', 'Insulina'], ['glucagon', 'Glucagon'], ['adrenalina', 'Adrenalina']];
const sIdx = (id) => STATES.findIndex(s => s.id === id);

// geometria do diagrama (viewBox 640 x 380)
const POS = { cerebro: [110, 62], adiposo: [530, 62], figado: [110, 318], musculo: [530, 318], dieta: [320, 44] };
const HUB = [320, 190];
function arrow(from, to, color, marker, off) {
  const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
  const px = -uy * off, py = ux * off;
  return `<line x1="${(from[0] + px).toFixed(1)}" y1="${(from[1] + py).toFixed(1)}" x2="${(to[0] + px).toFixed(1)}" y2="${(to[1] + py).toFixed(1)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round" marker-end="url(#${marker})"/>`;
}
// ponto na borda do retângulo (centro p, meia largura hw, meia altura hh) na direção de q, mais uma folga
const edge = (p, q, hw, hh, gap = 5) => {
  const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
  const t = Math.min(ux ? hw / Math.abs(ux) : Infinity, uy ? hh / Math.abs(uy) : Infinity) + gap;
  return [p[0] + ux * t, p[1] + uy * t];
};
const rim = (hub, q, r = 50) => { const d = Math.hypot(q[0] - hub[0], q[1] - hub[1]); return [hub[0] + (q[0] - hub[0]) * r / d, hub[1] + (q[1] - hub[1]) * r / d]; };

function diagram(st) {
  const lines = [];
  for (const [k] of ORGAOS) {
    const o = st.orgaos[k], p = POS[k];
    const a = edge(p, HUB, 75, 26), b = rim(HUB, p);
    if (o.capta.length) lines.push(arrow(b, a, '#5fb7c9', 'vi-ah-in', 6));
    if (o.libera.length) lines.push(arrow(a, b, '#ecca7e', 'vi-ah-out', -6));
  }
  if (st.dieta) lines.push(arrow(edge(POS.dieta, HUB, 70, 26), rim(HUB, POS.dieta), '#9fb0c0', 'vi-ah-diet', 0));
  const box = (k, label, w = 150) => `<g class="vi-node"><rect x="${POS[k][0] - w / 2}" y="${POS[k][1] - 26}" width="${w}" height="52" rx="12"/><text x="${POS[k][0]}" y="${POS[k][1] + 5}" text-anchor="middle">${label}</text></g>`;
  return `<svg class="vi-svg" viewBox="0 0 640 380" role="img" aria-label="Fluxo de combustíveis entre órgãos no estado ${esc(st.titulo)}">
    <defs>
      <marker id="vi-ah-in" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#5fb7c9"/></marker>
      <marker id="vi-ah-out" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#ecca7e"/></marker>
      <marker id="vi-ah-diet" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#9fb0c0"/></marker>
    </defs>
    ${lines.join('')}
    <circle cx="${HUB[0]}" cy="${HUB[1]}" r="46" class="vi-hub"/><text x="${HUB[0]}" y="${HUB[1] + 5}" text-anchor="middle" class="vi-hub-t">Sangue</text>
    ${box('cerebro', 'Cérebro')}${box('adiposo', 'Tecido adiposo')}${box('figado', 'Fígado')}${box('musculo', 'Músculo')}
    ${st.dieta ? box('dieta', 'Dieta (intestino)', 140) : ''}
  </svg>`;
}

export async function renderVias(main, viaId) {
  main.innerHTML = '<div class="admin-empty">Carregando o mapa das vias…</div>';
  const fontes = await loadFontes().catch(() => []);
  const ui = { state: 'carnivora', via: VIA_BY_ID[viaId] ? viaId : null, q: '' };
  const toast = (t) => { const el = main.querySelector('#vi-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); };
  const cur = () => STATES.find(s => s.id === ui.state);
  const lvl = (v) => (v.n ? v.n[sIdx(ui.state)] : -1);
  const lvlCls = (v) => (v.n ? `a${lvl(v)}` : 'ax');
  const lvlTxt = (v) => (v.n ? ACT[lvl(v)] : 'sempre que presente');
  const chip = (id) => { const v = VIA_BY_ID[id]; return `<button class="vi-chip ${lvlCls(v)}" data-via="${id}">${esc(v.titulo.replace(/ \(.*\)/, ''))}</button>`; };

  function evid(temas, title) {
    const hits = fontes.filter(f => temas.includes(f.tema)).sort((a, b) => (a.nivel === 'alta' ? -1 : 1) - (b.nivel === 'alta' ? -1 : 1)).slice(0, 3);
    if (!hits.length) return '';
    return `<div class="vi-ev"><div class="vi-ev-h">${esc(title)}</div>${hits.map(f => `<div class="vi-ev-i"><span class="rd-badge n-${esc(f.nivel)}">${esc(f.nivel)}</span> <small>${esc(f.autores)} ${esc(f.ano || '')}</small><div>${esc(f.frase || f.titulo)}</div></div>`).join('')}</div>`;
  }

  function stateHtml() {
    const st = cur();
    return `
      <div class="vi-states" role="tablist">${[...STATES].sort((a, b) => (b.destaque ? 1 : 0) - (a.destaque ? 1 : 0)).map(s => `<button role="tab" class="vi-state ${s.destaque ? 'focus' : ''} ${s.id === ui.state ? 'on' : ''}" data-state="${s.id}" aria-selected="${s.id === ui.state}">${s.destaque ? '<em>Foco</em>' : ''}<b>${esc(s.titulo)}</b><small>${esc(s.quando)}</small></button>`).join('')}</div>
      <div class="admin-card vi-sum">
        <div class="vi-sum-t"><b>${esc(st.titulo)}</b><small>${esc(st.quando)}</small></div>
        <p>${esc(st.resumo)}</p>
        ${st.evidencia ? `<div class="vi-evid"><small>Sobre a evidência</small>${esc(st.evidencia)}</div>` : ''}
        <div class="vi-horm">${HORM.map(([k, l]) => `<div class="vi-h"><span>${l}</span><i>${[1, 2, 3, 4].map(n => `<em class="${n <= st.hormonios[k] ? 'on' : ''}"></em>`).join('')}</i></div>`).join('')}</div>
        <div class="vi-say"><small>Para explicar ao paciente</small>${esc(st.consulta)}<button class="admin-btn" data-copy="state">Copiar</button></div>
        ${st.exames.length ? `<ul class="vi-ex">${st.exames.map(e => `<li><b>${esc(EIXO_TITULO[e.eixo])}</b>: ${esc(e.t)}</li>`).join('')}</ul>` : ''}
        ${evid(st.temas, 'Na sua biblioteca, tema relacionado (confira se vale para este caso)')}
      </div>
      <div class="vi-map">
        ${diagram(st)}
        <div class="vi-legend"><span class="in">capta do sangue</span><span class="out">libera no sangue</span>${st.dieta ? '<span class="diet">vem da dieta</span>' : ''}</div>
      </div>
      <div class="vi-orgs">${ORGAOS.map(([k, l]) => { const o = st.orgaos[k]; return `<div class="admin-card vi-org">
        <b>${l}</b>
        <p><small>Capta</small>${o.capta.length ? o.capta.map(esc).join(', ') : '<i>—</i>'}</p>
        <p><small>Libera</small>${o.libera.length ? o.libera.map(esc).join(', ') : '<i>—</i>'}</p>
        <div class="vi-chips">${o.vias.map(chip).join('')}</div></div>`; }).join('')}</div>`;
  }

  function gridHtml() {
    const q = norm(ui.q).trim();
    const match = (v) => !q || norm([v.titulo, v.entra, v.sai, v.funcao, v.enzima, v.grupo, v.carnivora].join(' ')).includes(q);
    const groups = GRUPOS.map(g => ({ g, list: VIAS.filter(v => v.grupo === g && match(v)) })).filter(x => x.list.length);
    if (!groups.length) return '<div class="admin-row-sub">Nenhuma via com esse termo.</div>';
    return groups.map(({ g, list }) => `<div class="vi-group"><div class="vi-group-t">${g}</div><div class="vi-chips">${list.map(v => `<button class="vi-chip big ${lvlCls(v)} ${ui.via === v.id ? 'sel' : ''}" data-via="${v.id}"><span>${esc(v.titulo.replace(/ \(.*\)/, ''))}</span><small>${lvlTxt(v)}</small></button>`).join('')}</div></div>`).join('');
  }

  function fichaHtml() {
    const v = VIA_BY_ID[ui.via];
    if (!v) return '';
    const f = (k, label, cls = '') => `<div class="vi-f ${cls}"><small>${label}</small><div>${esc(v[k])}</div></div>`;
    return `<div class="admin-card vi-ficha" id="vi-ficha">
      <div class="vi-ficha-h"><div><small>${esc(v.grupo)}</small><b>${esc(v.titulo)}</b></div><button class="admin-btn" data-close>Fechar</button></div>
      ${v.n ? `<div class="vi-acts">${STATES.map((s, i) => `<button class="vi-act a${v.n[i]} ${s.id === ui.state ? 'on' : ''}" data-state="${s.id}" title="${esc(s.titulo)}: ${ACT[v.n[i]]}"><i></i><small>${esc(s.titulo)}</small></button>`).join('')}</div>` : ''}
      ${v.sempre ? `<div class="vi-always"><small>Quando roda</small>${esc(v.sempre)}</div>` : ''}
      <div class="vi-say"><small>Em linguagem de paciente</small>${esc(v.paciente)}<button class="admin-btn" data-copy="via">Copiar</button></div>
      <div class="vi-fgrid">
        ${f('onde', 'Onde?')}${f('entra', 'Entra')}${f('sai', 'Sai')}${f('energia', 'Energia')}
        ${f('funcao', 'Função')}${f('enzima', 'Enzima-chave', 'key')}${f('ativa', 'Ativa', 'up')}${f('inibe', 'Inibe', 'down')}
      </div>
      <div class="vi-f"><small>Conecta com</small><div class="vi-chips">${v.conecta.map(chip).join('')}</div></div>
      ${v.carnivora ? `<div class="vi-f carn"><small>Na carnívora</small><div>${esc(v.carnivora)}</div></div>` : ''}
      <div class="vi-fgrid one">
        ${f('naoConfunda', 'Não confunda', 'warn')}${f('guarde', 'Guarde isto', 'keep')}${f('umOlhar', 'Em um olhar', 'glance')}
      </div>
      ${v.eixos.length ? `<div class="vi-f"><small>Onde aparece no mapa do paciente</small><div>${v.eixos.map(e => esc(EIXO_TITULO[e])).join(' · ')}</div></div>` : ''}
      ${evid(v.temas, 'Estudos da sua biblioteca sobre este tema')}
    </div>`;
  }

  function page() {
    return `
      <div class="admin-header"><div class="admin-title">Mapa das vias</div><a href="#/radar" class="admin-btn">Radar de evidências</a></div>
      <div class="admin-row-sub vi-intro">Escolha o estado do corpo. O diagrama mostra o que cada órgão capta e libera; cada via abre uma ficha de consulta. Conteúdo de bioquímica de livro-texto, para estudar e para explicar ao paciente.</div>
      <div id="vi-state">${stateHtml()}</div>
      <div class="admin-section-title">Vias neste estado</div>
      <input id="vi-q" type="search" placeholder="Buscar via ou molécula: glicose, acetil-CoA, lactato…" autocomplete="off" value="${esc(ui.q)}">
      <div class="vi-key"><span class="a0">desligada</span><span class="a1">baixa</span><span class="a2">média</span><span class="a3">alta</span></div>
      <div id="vi-grid">${gridHtml()}</div>
      <div id="vi-ficha-slot">${fichaHtml()}</div>
      <div class="admin-row-sub vi-foot">As intensidades são qualitativas (o corpo todo, em cada estado) e simplificam: na prática os estados se sobrepõem e variam de pessoa para pessoa. Não substitui o livro-texto nem a avaliação clínica.</div>
      <div class="pc-toast" id="vi-toast"></div>`;
  }

  main.innerHTML = page();
  if (ui.via) main.querySelector('#vi-ficha')?.scrollIntoView({ block: 'start' });

  const refresh = () => { main.querySelector('#vi-state').innerHTML = stateHtml(); main.querySelector('#vi-grid').innerHTML = gridHtml(); main.querySelector('#vi-ficha-slot').innerHTML = fichaHtml(); };
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copiado'); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Copiado'); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }

  main.addEventListener('input', (e) => {
    if (e.target.id !== 'vi-q') return;
    ui.q = e.target.value; main.querySelector('#vi-grid').innerHTML = gridHtml();
  });
  main.addEventListener('click', (e) => {
    const t = e.target;
    const stBtn = t.closest('[data-state]');
    if (stBtn) { ui.state = stBtn.dataset.state; return refresh(); }
    const viaBtn = t.closest('[data-via]');
    if (viaBtn) { ui.via = viaBtn.dataset.via; main.querySelector('#vi-grid').innerHTML = gridHtml(); main.querySelector('#vi-ficha-slot').innerHTML = fichaHtml(); main.querySelector('#vi-ficha')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (t.closest('[data-close]')) { ui.via = null; main.querySelector('#vi-grid').innerHTML = gridHtml(); main.querySelector('#vi-ficha-slot').innerHTML = ''; return; }
    const cp = t.closest('[data-copy]');
    if (cp) return copy(cp.dataset.copy === 'state' ? cur().consulta : VIA_BY_ID[ui.via].paciente);
  });
}
