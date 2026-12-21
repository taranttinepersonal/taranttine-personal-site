import { CAMINHOS, AULAS } from '../lib/guiaData.js';

const DONE = 'guia-feito';
const WHO = { voce: 'Você', aluno: 'Aluno no app', auto: 'Automático' };
const TABS = [['caminhos', 'Caminhos'], ['aulas', 'Aulas'], ['dados', 'Onde fica']];

const readDone = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE) || '[]')); } catch { return new Set(); } };

export function renderGuia(main) {
  let tab = sessionStorage.getItem('guia-aba') || 'caminhos';
  let caminho = sessionStorage.getItem('guia-caminho') || CAMINHOS[0].id;
  const done = readDone();
  const all = AULAS.flatMap(g => g.itens);

  function caminhos() {
    const c = CAMINHOS.find(x => x.id === caminho) || CAMINHOS[0];
    return `
      <div class="gd-chips">${CAMINHOS.map(x => `<button type="button" class="gd-chip${x.id === c.id ? ' on' : ''}" data-caminho="${x.id}">${x.titulo}</button>`).join('')}</div>
      <div class="admin-row-sub" style="margin:0 0 12px;font-size:13px;">${c.resumo}</div>
      <div class="gd-legend">${Object.entries(WHO).map(([k, l]) => `<span class="gd-${k}">${l}</span>`).join('')}</div>
      <ol class="gd-flow">${c.passos.map(([quem, titulo, det, rota]) => `
        <li class="gd-${quem}">
          <div class="gd-node">
            <div class="gd-who">${WHO[quem]}</div>
            <div class="gd-t">${titulo}</div>
            <div class="gd-d">${det}</div>
            ${rota ? `<a class="admin-btn" href="${rota}">Abrir</a>` : ''}
          </div>
        </li>`).join('')}</ol>`;
  }

  function aulas() {
    const n = all.filter(a => done.has(a.id)).length;
    return `
      <div class="admin-card">
        <div class="gd-prog"><b>${n} de ${all.length}</b> <span>aulas que você já domina</span></div>
        <div class="gd-bar"><i style="width:${Math.round(n / all.length * 100)}%"></i></div>
      </div>
      ${AULAS.map(g => `
        <h3 class="gd-group">${g.grupo}</h3>
        ${g.itens.map(a => `
          <details class="admin-card gd-lesson" data-lesson="${a.id}">
            <summary><span class="gd-check">${done.has(a.id) ? '✅' : '○'}</span><span><b>${a.titulo}</b><small>${a.para}</small></span></summary>
            <ul>${a.passos.map(p => `<li>${p}</li>`).join('')}</ul>
            <details class="gd-case"><summary>Situação: ${a.caso[0]}</summary><p>${a.caso[1]}</p></details>
            <div class="gd-actions">
              <a class="admin-btn primary" href="${a.rota}">Abrir</a>
              <button type="button" class="admin-btn" data-done="${a.id}">${done.has(a.id) ? 'Rever depois' : 'Já sei usar'}</button>
            </div>
          </details>`).join('')}`).join('')}`;
  }

  function dados() {
    const box = (cls, t, itens) => `<div class="gd-box ${cls}"><b>${t}</b><ul>${itens.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
    return `
      <div class="gd-sys">
        ${box('gd-aluno', 'App do aluno', ['Anamnese', 'Exames', 'Cargas e treinos feitos', 'Diário e check-in', 'Fotos de evolução'])}
        <div class="gd-arrow" aria-label="envia e recebe">⇄</div>
        ${box('gd-db', 'Banco de dados', ['Um só para os dois', 'Cada aluno vê apenas o que é dele', 'Suas notas privadas só você vê'])}
        <div class="gd-arrow" aria-label="envia e recebe">⇄</div>
        ${box('gd-voce', 'Seu painel', ['Ficha e cardápio', 'Consulta e documento', 'Agenda', 'Cobranças e despesas'])}
      </div>
      <div class="gd-box gd-auto"><b>Trabalha sozinho</b><ul><li>Lembrete da agenda 30 minutos antes</li><li>Avisos de cobrança, pacote, refeição, check-in e avaliação</li><li>Aviso de aluno sumido e de ficha para reajustar</li></ul></div>
      <div class="admin-card"><div class="admin-row-sub" style="font-size:12.5px;line-height:1.6;">Ficam só no aparelho que você usou: rascunho do cardápio, o texto do revisor e o progresso deste guia. O vídeo da análise também não sai do aparelho.</div></div>`;
  }

  function draw(open) {
    main.innerHTML = `
      <div class="admin-header"><div class="admin-title">Guia do painel</div></div>
      <div class="rd-tabs">${TABS.map(([k, l]) => `<button type="button" class="rd-tab${tab === k ? ' on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div id="gd">${tab === 'aulas' ? aulas() : tab === 'dados' ? dados() : caminhos()}</div>`;
    if (open) main.querySelector(`[data-lesson="${open}"]`)?.setAttribute('open', '');
  }

  draw();
  main.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; sessionStorage.setItem('guia-aba', tab); draw(); }
    else if (b.dataset.caminho) { caminho = b.dataset.caminho; sessionStorage.setItem('guia-caminho', caminho); draw(); }
    else if (b.dataset.done) {
      const id = b.dataset.done;
      done.has(id) ? done.delete(id) : done.add(id);
      localStorage.setItem(DONE, JSON.stringify([...done]));
      draw(done.has(id) ? null : id);
    }
  };
}
