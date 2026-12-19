// Aba "Radar": evidências verificadas (consulta rápida) + novidades do PubMed + buscas salvas.
import * as D from '../lib/radarData.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const NIVEL = { alta: 'Alta', moderada: 'Moderada', baixa: 'Baixa' };
const MIGRATION_MSG = `<div class="admin-card"><b>Falta rodar a migração 0054 no Supabase.</b><div class="admin-row-sub" style="margin-top:6px">Abra o SQL Editor, cole o arquivo <code>supabase/migrations/0054_radar_cientifico.sql</code> e rode. Ele já traz os 50 estudos da Biblioteca de Fontes e as buscas iniciais do radar.</div></div>`;

export async function renderRadar(main) {
  const ui = { tab: 'evid', q: '', nivel: '', tema: '', open: new Set(), itemStatus: 'novo', days: 120, running: false, runMsg: '' };
  let fontes = [], queries = [], items = [];

  main.innerHTML = '<div class="admin-empty">Carregando o radar…</div>';
  async function load() {
    try { [fontes, queries, items] = await Promise.all([D.loadFontes(), D.loadQueries(), D.loadItems()]); return true; }
    catch (e) { console.error(e); main.innerHTML = D.isMissingRadar(e) ? MIGRATION_MSG : '<div class="admin-empty">Erro ao carregar o radar.</div>'; return false; }
  }
  if (!(await load())) return;

  const paint = () => { const y = window.scrollY; main.innerHTML = pageHtml(); bind(); window.scrollTo(0, y); };
  const refresh = async () => { if (await load()) paint(); };
  const toast = (t) => { const el = main.querySelector('#rd-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); };

  // ---------- visões ----------
  function pageHtml() {
    const novos = items.filter(i => i.status === 'novo').length;
    return `
      <div class="admin-header"><div class="admin-title">Radar científico</div></div>
      <div class="rd-tabs">
        <button class="rd-tab ${ui.tab === 'evid' ? 'on' : ''}" data-tab="evid">Evidências <i>${fontes.length}</i></button>
        <button class="rd-tab ${ui.tab === 'news' ? 'on' : ''}" data-tab="news">Novidades ${novos ? `<i class="hot">${novos}</i>` : ''}</button>
        <button class="rd-tab ${ui.tab === 'buscas' ? 'on' : ''}" data-tab="buscas">Buscas <i>${queries.length}</i></button>
      </div>
      <div id="rd-body">${ui.tab === 'evid' ? evidHtml() : ui.tab === 'news' ? newsHtml() : buscasHtml()}</div>
      <div class="pk-toast" id="rd-toast"></div>`;
  }

  // -- evidências --
  function filteredFontes() {
    const q = norm(ui.q).split(/\s+/).filter(Boolean);
    return fontes.filter(f => {
      if (ui.nivel && f.nivel !== ui.nivel) return false;
      if (ui.tema && f.tema !== ui.tema) return false;
      if (!q.length) return true;
      const hay = norm([f.autores, f.ano, f.revista, f.tipo, f.tema, f.titulo, f.numeros, f.frase, f.limites, f.posts].join(' '));
      return q.every(w => hay.includes(w));
    });
  }
  function evidHtml() {
    const temas = [...new Set(fontes.map(f => f.tema).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    const by = (n) => fontes.filter(f => f.nivel === n).length;
    return `
      <div class="rd-search">
        <input id="rd-q" type="search" placeholder="Buscar: proteína, ApoB, creatina, Hall, menopausa…" value="${esc(ui.q)}" autocomplete="off">
        <div class="rd-filters">
          <select id="rd-nivel"><option value="">Todo nível</option>${Object.entries(NIVEL).map(([k, v]) => `<option value="${k}" ${ui.nivel === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <select id="rd-tema"><option value="">Todo tema</option>${temas.map(t => `<option ${ui.tema === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
          <button class="admin-btn primary" id="rd-add">+ Estudo</button>
        </div>
        <div class="rd-stats">${fontes.length} estudos verificados · <b class="n-alta">${by('alta')} alta</b> · <b class="n-moderada">${by('moderada')} moderada</b> · <b class="n-baixa">${by('baixa')} baixa</b></div>
      </div>
      <div id="rd-list">${listHtml()}</div>`;
  }
  function listHtml() {
    const rows = filteredFontes();
    if (!rows.length) return '<div class="admin-empty">Nenhum estudo com esse filtro.</div>';
    return `<div class="rd-count">${rows.length} ${rows.length === 1 ? 'resultado' : 'resultados'}</div>` + rows.map(cardHtml).join('');
  }
  function cardHtml(f) {
    const open = ui.open.has(f.id);
    const link = safeUrl(f.link);
    return `<div class="rd-card ${open ? 'open' : ''}" data-id="${esc(f.id)}">
      <div class="rd-head" data-toggle>
        <div class="rd-top"><span class="rd-badge n-${esc(f.nivel)}">${esc(NIVEL[f.nivel] || f.nivel)}</span><span class="rd-meta">${esc(f.autores)} ${f.ano ? esc(f.ano) : ''}${f.revista ? ' · ' + esc(f.revista) : ''}</span></div>
        <div class="rd-title">${esc(f.titulo)}</div>
        <div class="rd-chips"><span>${esc(f.tema)}</span>${f.tipo ? `<span>${esc(f.tipo)}</span>` : ''}</div>
        ${f.frase ? `<div class="rd-frase">“${esc(f.frase)}”</div>` : ''}
      </div>
      ${open ? `<div class="rd-more">
        ${f.numeros ? `<div class="rd-sec"><b>Números</b><p>${esc(f.numeros)}</p></div>` : ''}
        ${f.limites ? `<div class="rd-sec lim"><b>Limites</b><p>${esc(f.limites)}</p></div>` : ''}
        ${f.posts ? `<div class="rd-sec"><b>Usado em</b><p>${esc(f.posts)}</p></div>` : ''}
        <div class="rd-actions">
          <button class="admin-btn" data-act="copy-frase">Copiar frase</button>
          <button class="admin-btn" data-act="copy-cite">Copiar citação</button>
          ${link ? `<a class="admin-btn" href="${esc(link)}" target="_blank" rel="noopener">Abrir estudo</a>` : ''}
          <button class="admin-btn" data-act="edit">Editar</button>
        </div>
      </div>` : ''}
    </div>`;
  }

  // -- novidades --
  function newsHtml() {
    const counts = { novo: 0, salvo: 0, descartado: 0, fonte: 0 };
    items.forEach(i => { counts[i.status] = (counts[i.status] || 0) + 1; });
    const rows = items.filter(i => i.status === ui.itemStatus);
    const last = queries.map(q => q.last_run).filter(Boolean).sort().pop();
    const lastTxt = last ? new Date(last).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
    return `
      <div class="admin-card rd-run">
        <div class="rd-run-row">
          <select id="rd-days"><option value="30" ${ui.days === 30 ? 'selected' : ''}>Últimos 30 dias</option><option value="120" ${ui.days === 120 ? 'selected' : ''}>Últimos 4 meses</option><option value="365" ${ui.days === 365 ? 'selected' : ''}>Último ano</option></select>
          <button class="admin-btn primary" id="rd-run" ${ui.running ? 'disabled' : ''}>${ui.running ? 'Buscando…' : 'Atualizar radar'}</button>
        </div>
        <div class="admin-row-sub" id="rd-run-msg">${esc(ui.runMsg) || `Última busca: ${lastTxt}. Traz só estudos novos, dos temas das suas buscas.`}</div>
      </div>
      <div class="rd-chipbar">${[['novo', 'Novos'], ['salvo', 'Para estudar'], ['fonte', 'Viraram fonte'], ['descartado', 'Descartados']].map(([k, l]) => `<button class="rd-chip ${ui.itemStatus === k ? 'on' : ''}" data-status="${k}">${l} <i>${counts[k] || 0}</i></button>`).join('')}</div>
      ${rows.length ? rows.map(itemHtml).join('') : `<div class="admin-empty">${ui.itemStatus === 'novo' ? 'Nada novo por aqui. Toque em “Atualizar radar”.' : 'Nada nesta lista.'}</div>`}`;
  }
  function itemHtml(it) {
    const pts = (it.pubtypes || []).filter(p => D.PT_LABEL[p]).map(p => `<span>${esc(D.PT_LABEL[p])}</span>`).join('');
    return `<div class="rd-card" data-pmid="${esc(it.pmid)}">
      <div class="rd-top"><span class="rd-meta">${esc(it.authors)}</span></div>
      <div class="rd-title">${esc(it.title)}</div>
      <div class="rd-meta">${esc(it.journal)} · ${esc(it.pubdate)}</div>
      <div class="rd-chips"><span class="tema">${esc(it.tema)}</span>${pts}</div>
      <div class="rd-actions">
        <a class="admin-btn" href="https://pubmed.ncbi.nlm.nih.gov/${esc(it.pmid)}/" target="_blank" rel="noopener">Abrir no PubMed</a>
        ${it.status !== 'fonte' ? '<button class="admin-btn primary" data-act="to-fonte">Virar fonte</button>' : ''}
        ${it.status === 'novo' ? '<button class="admin-btn" data-act="save">Para estudar</button>' : ''}
        ${it.status !== 'descartado' && it.status !== 'fonte' ? '<button class="admin-btn" data-act="drop">Descartar</button>' : ''}
        ${it.status === 'descartado' || it.status === 'salvo' ? '<button class="admin-btn" data-act="back">Voltar p/ novos</button>' : ''}
      </div>
    </div>`;
  }

  // -- buscas --
  function buscasHtml() {
    return `
      <p class="va-lead">O radar roda estas buscas no PubMed. “Só estudos fortes” limita a ensaios randomizados, metanálises e revisões sistemáticas.</p>
      ${queries.map(q => `<div class="admin-card rd-q" data-qid="${esc(q.id)}">
        <div class="rd-q-top"><b>${esc(q.tema)}</b>
          <label class="va-check"><input type="checkbox" data-q="ativo" ${q.ativo ? 'checked' : ''}> Ativa</label></div>
        <code>${esc(q.query)}</code>
        <div class="rd-actions">
          <label class="va-check"><input type="checkbox" data-q="strong" ${q.strong_only ? 'checked' : ''}> Só estudos fortes</label>
          <button class="admin-btn" data-act="edit-q">Editar</button>
          <button class="admin-btn danger" data-act="del-q">Remover</button>
        </div>
      </div>`).join('')}
      <button class="admin-btn primary" id="rd-add-q">+ Nova busca</button>`;
  }

  // ---------- eventos ----------
  function bind() {
    main.querySelectorAll('.rd-tab').forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.tab; paint(); }));
    const q = main.querySelector('#rd-q');
    if (q) {
      q.addEventListener('input', () => { ui.q = q.value; main.querySelector('#rd-list').innerHTML = listHtml(); });
      main.querySelector('#rd-nivel').addEventListener('change', (e) => { ui.nivel = e.target.value; main.querySelector('#rd-list').innerHTML = listHtml(); });
      main.querySelector('#rd-tema').addEventListener('change', (e) => { ui.tema = e.target.value; main.querySelector('#rd-list').innerHTML = listHtml(); });
      main.querySelector('#rd-add').addEventListener('click', () => fonteModal());
    }
    main.querySelector('#rd-run')?.addEventListener('click', runNow);
    main.querySelector('#rd-days')?.addEventListener('change', (e) => { ui.days = parseInt(e.target.value, 10); });
    main.querySelectorAll('.rd-chip').forEach(b => b.addEventListener('click', () => { ui.itemStatus = b.dataset.status; paint(); }));
    main.querySelector('#rd-add-q')?.addEventListener('click', () => queryModal());
    main.querySelectorAll('[data-q]').forEach(cb => cb.addEventListener('change', async () => {
      const id = cb.closest('[data-qid]').dataset.qid, row = queries.find(x => x.id === id);
      const patch = cb.dataset.q === 'ativo' ? { ativo: cb.checked } : { strong_only: cb.checked };
      try { await D.saveQuery({ ...row, ...patch }); Object.assign(row, patch); toast('Salvo'); } catch (e) { console.error(e); toast('Erro ao salvar'); cb.checked = !cb.checked; }
    }));
  }
  // delegação única no contêiner: não empilha ouvintes a cada repintura
  async function onClick(e) {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('.rd-card');
    if (!btn && card?.dataset.id && e.target.closest('[data-toggle]')) {
      const id = card.dataset.id;
      ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id);
      const f = fontes.find(x => x.id === id);
      card.outerHTML = cardHtml(f);
      return;
    }
    if (!btn) return;
    const act = btn.dataset.act;
    if (card?.dataset.id) {
      const f = fontes.find(x => x.id === card.dataset.id);
      if (act === 'copy-frase') return copy(f.frase, 'Frase copiada');
      if (act === 'copy-cite') return copy(`${f.frase ? f.frase + '\n' : ''}— ${f.autores} ${f.ano || ''}, ${f.revista || f.tipo}`.trim(), 'Citação copiada');
      if (act === 'edit') return fonteModal(f);
    }
    if (card?.dataset.pmid) {
      const it = items.find(x => x.pmid === card.dataset.pmid);
      if (act === 'to-fonte') return fonteModal(null, it);
      const next = { save: 'salvo', drop: 'descartado', back: 'novo' }[act];
      if (next) { try { await D.setItemStatus(it.pmid, next); it.status = next; paint(); } catch (er) { console.error(er); toast('Erro ao salvar'); } }
    }
    const qc = e.target.closest('[data-qid]');
    if (qc) {
      const row = queries.find(x => x.id === qc.dataset.qid);
      if (act === 'edit-q') return queryModal(row);
      if (act === 'del-q' && confirm(`Remover a busca “${row.tema}”? Os estudos já encontrados continuam na lista.`)) {
        try { await D.deleteQuery(row.id); await refresh(); toast('Busca removida'); } catch (er) { console.error(er); toast('Erro ao remover'); }
      }
    }
  }
  main.addEventListener('click', onClick);

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }

  async function runNow() {
    if (ui.running) return;
    ui.running = true; ui.runMsg = 'Buscando no PubMed…'; paint();
    try {
      const r = await D.runRadar(queries, { days: ui.days, onStep: (t) => { const el = main.querySelector('#rd-run-msg'); if (el) el.textContent = `Buscando: ${t}…`; } });
      ui.runMsg = r.errors.length ? `${r.added} novos. Falhou em: ${r.errors.join('; ')}` : (r.added ? `${r.added} estudos novos encontrados.` : 'Nada novo desde a última busca.');
    } catch (e) { console.error(e); ui.runMsg = 'Erro na busca: ' + (e.message || e); }
    ui.running = false;
    await refresh();
  }

  // ---------- modais ----------
  function openModal(html, onReady) {
    const m = document.createElement('div');
    m.className = 'pc-modal';
    m.innerHTML = `<div class="pc-modal-card admin-form ag-modal">${html}</div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); });
    onReady?.(m, close);
  }
  const actionsHtml = (extra = '') => `<div class="admin-msg" id="x-msg"></div><div class="pc-modal-actions"><button class="admin-btn" data-close>Cancelar</button>${extra}<button class="admin-btn primary" id="x-save">Salvar</button></div>`;

  function fonteModal(f, fromItem) {
    const isNew = !f;
    const pre = f || (fromItem ? {
      autores: fromItem.authors.replace(/ et al\.$/, ''), ano: (String(fromItem.pubdate).match(/\d{4}/) || [''])[0], revista: fromItem.journal,
      tipo: D.tipoFromPubtypes(fromItem.pubtypes), nivel: D.nivelFromPubtypes(fromItem.pubtypes), tema: fromItem.tema, titulo: fromItem.title,
      numeros: '', frase: '', limites: '', link: `https://pubmed.ncbi.nlm.nih.gov/${fromItem.pmid}/`, posts: '',
    } : { nivel: 'moderada' });
    const temas = [...new Set(fontes.map(x => x.tema).filter(Boolean))];
    const tipos = [...new Set(fontes.map(x => x.tipo).filter(Boolean))];
    openModal(`<div class="pc-sum-title">${isNew ? 'Novo estudo' : 'Editar estudo'}</div>
      ${fromItem ? '<div class="va-warn">Preencha números, frase e limites só depois de ler o estudo. Nada entra na biblioteca sem conferência.</div>' : ''}
      <label>Título</label><input id="f-titulo" value="${esc(pre.titulo)}">
      <div class="va-two"><div><label>Autores</label><input id="f-autores" value="${esc(pre.autores)}"></div><div><label>Ano</label><input id="f-ano" inputmode="numeric" value="${esc(pre.ano)}"></div></div>
      <div class="va-two"><div><label>Revista</label><input id="f-revista" value="${esc(pre.revista)}"></div>
        <div><label>Nível de evidência</label><select id="f-nivel">${Object.entries(NIVEL).map(([k, v]) => `<option value="${k}" ${pre.nivel === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <div class="va-two"><div><label>Tema</label><input id="f-tema" list="f-temas" value="${esc(pre.tema)}"><datalist id="f-temas">${temas.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
        <div><label>Tipo de estudo</label><input id="f-tipo" list="f-tipos" value="${esc(pre.tipo)}"><datalist id="f-tipos">${tipos.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div></div>
      <label>Números principais</label><textarea id="f-numeros" rows="4">${esc(pre.numeros)}</textarea>
      <label>Frase-chave (o que dizer ao paciente ou no roteiro)</label><textarea id="f-frase" rows="2">${esc(pre.frase)}</textarea>
      <label>Limites do estudo</label><textarea id="f-limites" rows="3">${esc(pre.limites)}</textarea>
      <label>Link</label><input id="f-link" value="${esc(pre.link)}">
      <label>Usado em (posts, aulas)</label><input id="f-posts" value="${esc(pre.posts)}">
      ${actionsHtml(isNew ? '' : '<button class="admin-btn danger" id="x-del">Excluir</button>')}`, (m, close) => {
      const g = (id) => m.querySelector('#' + id).value.trim();
      m.querySelector('#x-del')?.addEventListener('click', async () => {
        if (!confirm('Excluir este estudo da biblioteca? Isso não pode ser desfeito.')) return;
        try { await D.deleteFonte(f.id); close(); ui.open.delete(f.id); await refresh(); toast('Estudo excluído'); } catch (e) { console.error(e); m.querySelector('#x-msg').textContent = 'Erro ao excluir.'; }
      });
      m.querySelector('#x-save').addEventListener('click', async () => {
        const msg = m.querySelector('#x-msg');
        if (!g('f-titulo')) { msg.textContent = 'Falta o título.'; msg.classList.add('error'); return; }
        const row = { autores: g('f-autores'), ano: parseInt(g('f-ano'), 10) || null, revista: g('f-revista'), tipo: g('f-tipo'), nivel: g('f-nivel'), tema: g('f-tema'), titulo: g('f-titulo'), numeros: g('f-numeros'), frase: g('f-frase'), limites: g('f-limites'), link: g('f-link'), posts: g('f-posts') };
        row.id = f ? f.id : D.fonteId(row, new Set(fontes.map(x => x.id)));
        try {
          await D.saveFonte(row);
          if (fromItem) await D.setItemStatus(fromItem.pmid, 'fonte');
          close(); ui.open.add(row.id); await refresh(); toast('Estudo salvo');
        } catch (e) { console.error(e); msg.textContent = 'Erro ao salvar: ' + (e.message || e); msg.classList.add('error'); }
      });
    });
  }

  function queryModal(q) {
    openModal(`<div class="pc-sum-title">${q ? 'Editar busca' : 'Nova busca'}</div>
      <label>Tema (como aparece no radar)</label><input id="q-tema" value="${esc(q?.tema)}" placeholder="Ex.: Proteína e hipertrofia">
      <label>Busca do PubMed</label><textarea id="q-query" rows="4" placeholder="(protein intake[tiab]) AND (resistance training[tiab])">${esc(q?.query)}</textarea>
      <div class="admin-row-sub">Dica: use [tiab] para procurar no título e no resumo, e combine com AND / OR e parênteses, em inglês.</div>
      ${actionsHtml()}`, (m, close) => {
      m.querySelector('#x-save').addEventListener('click', async () => {
        const tema = m.querySelector('#q-tema').value.trim(), query = m.querySelector('#q-query').value.trim(), msg = m.querySelector('#x-msg');
        if (!tema || !query) { msg.textContent = 'Preencha o tema e a busca.'; msg.classList.add('error'); return; }
        try { await D.saveQuery({ ...(q || { strong_only: true, ativo: true }), tema, query }); close(); await refresh(); toast('Busca salva'); }
        catch (e) { console.error(e); msg.textContent = 'Erro ao salvar: ' + (e.message || e); msg.classList.add('error'); }
      });
    });
  }

  paint();
}
