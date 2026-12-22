// Aba "Teste Funcional" da avaliação: nota 0-3 por padrão de movimento, resultado na hora e plano de
// mobilidade/corretivos. As regras ficam em app/js/lib/functionalTest.js; aqui só tela e gravação.
import * as FT from '../../../app/js/lib/functionalTest.js';
import * as D from '../lib/functionalData.js';
import * as C from '../../../app/js/lib/compensations.js';

const MIGRATION_MSG = `<div class="admin-empty">Falta rodar a migração <b>0049</b> (teste funcional) no Supabase (SQL Editor) pra liberar esta aba.</div>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export async function mountFunctionalTab(root, { clientId, clientName }) {
  root.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  let history = [];
  try { history = await D.loadHistory(clientId); }
  catch (e) { console.error(e); root.innerHTML = D.isMissingFunctional(e) ? MIGRATION_MSG : `<div class="admin-empty">Erro ao carregar o teste funcional.</div>`; return; }

  const state = { results: {}, names: {}, date: today(), note: '' };
  const segment = (name, value) => [1, 2, 3].map(n => `<label class="ft-opt"><input type="radio" name="${name}" value="${n}" ${value === n ? 'checked' : ''}><span>${n}</span></label>`).join('');

  const comp = () => (state.results._comp ||= { agach: [], uni: { l: [], r: [] } });
  const chk = (attrs, on, label) => `<label class="ft-chk"><input type="checkbox" ${attrs} ${on ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  const select = (name, label, options) => `<div><div class="ft-side">${esc(label)}</div><select data-mod="${name}">${options.map(([v, t]) => `<option value="${v}" ${(state.results._comp?.[name] || '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const squatBox = () => {
    const c = state.results._comp || {};
    return `<div class="ft-comp">
      <div class="ft-comp-title">O que você viu (marque)</div>
      ${Object.entries(C.VIEWS).map(([view, name]) => `<div class="ft-side">${name}</div><div class="ft-chks">${Object.entries(C.SQUAT).filter(([, d]) => d.view === view).map(([k, d]) => chk(`data-comp="${k}"`, c.agach?.includes(k), d.label)).join('')}</div>`).join('')}
      <div class="ft-mods">
        ${select('lado', 'Se o quadril foge, para qual lado?', [['', '—'], ['esquerdo', 'Esquerdo'], ['direito', 'Direito']])}
        ${select('calco', 'Com calço no calcanhar', [['', 'Não testei'], ['melhora', 'Melhora'], ['mantem', 'Continua igual']])}
        ${select('maos', 'Com as mãos na cintura', [['', 'Não testei'], ['melhora', 'Melhora'], ['mantem', 'Continua igual']])}
      </div>
    </div>`;
  };
  const singleCard = () => {
    const c = state.results._comp || {};
    return `<div class="admin-card ft-test">
      <div class="ft-head"><div class="admin-row-name">Agachamento unilateral</div><span class="pc-badge muted">fora da nota</span></div>
      <details class="ft-how"><summary>Como aplicar</summary><div class="admin-row-sub">Em pé, mãos na cintura, olhar num ponto à frente. Agacha numa perna até onde for confortável e volta, até 5 repetições de cada lado. Olhe de frente: joelho na linha do 2º dedo, quadril e ombros nivelados e virados para a frente.</div></details>
      <div class="ft-sides">${[['l', 'Perna esquerda'], ['r', 'Perna direita']].map(([s, name]) => `<div><div class="ft-side">${name}</div><div class="ft-chks">${Object.entries(C.SINGLE).map(([k, d]) => chk(`data-uni="${s}" value="${k}"`, c.uni?.[s]?.includes(k), d.label)).join('')}</div></div>`).join('')}</div>
      <label class="pc-radio ft-pain"><input type="checkbox" data-unidor ${c.uniDor ? 'checked' : ''}> Teve dor <small>(não monta corretivo para este teste: encaminhe)</small></label>
    </div>`;
  };

  const testCard = (t) => {
    const r = state.results[t.key] || {};
    const scoring = t.bilateral
      ? `<div class="ft-sides"><div><div class="ft-side">Lado esquerdo</div><div class="ft-seg" data-key="${t.key}" data-side="l">${segment(`${t.key}-l`, r.l)}</div></div><div><div class="ft-side">Lado direito</div><div class="ft-seg" data-key="${t.key}" data-side="r">${segment(`${t.key}-r`, r.r)}</div></div></div>`
      : `<div class="ft-seg" data-key="${t.key}" data-side="s">${segment(`${t.key}-s`, r.s)}</div>`;
    return `<div class="admin-card ft-test" data-test="${t.key}">
      <div class="ft-head"><div class="admin-row-name">${esc(t.label)}</div><span class="pc-badge muted" data-chip="${t.key}">—</span></div>
      <details class="ft-how"><summary>Como aplicar e como pontuar</summary>
        <div class="admin-row-sub">${esc(t.how)}</div>
        <ul class="ft-crit">${[3, 2, 1].map(n => `<li><b>${n}</b> ${esc(t.crit[n])}</li>`).join('')}<li><b>0</b> Dor durante o teste ou no teste de liberação.</li></ul>
      </details>
      ${scoring}
      <label class="pc-radio ft-pain"><input type="checkbox" data-pain="${t.key}" ${r.pain ? 'checked' : ''}> Teve dor <small>(nota 0: não pontue o resto, encaminhe)</small></label>
      ${t.key === 'agachamento' ? `<div id="ft-squatcomp">${squatBox()}</div>` : ''}
    </div>${t.key === 'agachamento' ? `<div id="ft-single">${singleCard()}</div>` : ''}`;
  };

  root.innerHTML = `
    <div class="admin-card admin-form">
      <div class="admin-msg" style="background:var(--black3);color:var(--muted);">Triagem de movimento em 7 padrões, nota de 0 a 3 (3 = correto · 2 = com compensação · 1 = não completa · 0 = dor). Até 3 tentativas por teste: vale a melhor. Nos testes dos dois lados vale o <b>pior lado</b>. Serve para decidir <b>o que treinar primeiro</b>: sozinho, o resultado <b>não prevê lesão</b> (Moran et al., 2017) e não é diagnóstico. Dor = encaminhar.</div>
      <details class="ft-how"><summary>Antes de testar: 6 cuidados</summary>
        <ul class="ft-crit">
          <li>Pergunte sobre dor, inchaço e liberação médica antes. Com dor, o resultado não vale como medida.</li>
          <li>Aqueça sempre do mesmo jeito: o aquecimento faz parte do teste.</li>
          <li>Demonstre cada teste e deixe 1 ou 2 tentativas de treino antes de pontuar.</li>
          <li>Use sempre o mesmo comando e o mesmo incentivo, e não corrija a técnica durante o teste. Sugestão: "Faça como demonstrei, no seu ritmo, e me avise se sentir dor."</li>
          <li>Anote o contexto no campo abaixo (sono, carga da semana, horário). Um resultado pior depois de uma semana pesada não é o mesmo que num aluno descansado.</li>
          <li>Pare se a dor aumentar, se a técnica se perder ou se o aluno demonstrar medo.</li>
        </ul></details>
      <div class="field-row"><div><label>Data da avaliação</label><input type="date" id="ft-date" value="${state.date}"></div><div></div></div>
    </div>
    ${FT.TESTS.map(testCard).join('')}
    <div class="admin-card admin-form">
      <label>Contexto da avaliação</label>
      <input id="ft-ctx" placeholder="Ex.: dormiu 5h, semana pesada de treino, teste às 7h">
      <label>Observação geral</label>
      <textarea id="ft-note" rows="2" placeholder="Compensações vistas, dor, queixa do aluno..."></textarea>
    </div>
    <div id="ft-result"></div>
    <div class="ag-actions ft-actions">
      <button class="admin-btn primary" id="ft-save">Salvar avaliação</button>
      <button class="admin-btn" id="ft-add" disabled>Adicionar corretivos à ficha</button>
    </div>
    <div class="admin-msg" id="ft-msg"></div>
    <div class="admin-section-title">Histórico</div>
    <div id="ft-history"></div>`;

  const q = (s) => root.querySelector(s);
  const msg = (t, err = false) => { const m = q('#ft-msg'); m.textContent = t; m.className = 'admin-msg' + (err ? ' error' : ''); };
  const nameOf = (id) => state.names[id] || id;

  async function ensureNames(plan) {
    const ids = [...new Set(plan.block.concat(plan.priorities.flatMap(p => [...p.mob, ...p.cor])).map(e => e.id))].filter(id => !state.names[id]);
    if (ids.length) { try { Object.assign(state.names, await D.loadExerciseNames(ids)); } catch (e) { console.error(e); } }
  }
  const exLine = (e) => `<li><b>${esc(nameOf(e.id))}</b> · ${e.sets}×${esc(e.reps)}${e.tip || e.note ? `<div class="admin-row-sub">${esc(e.tip || '')}${e.note ? ` <b>${esc(e.note)}</b>` : ''}</div>` : ''}</li>`;
  // avaliação salva mais recente, anterior à data que está na tela (pra mostrar a evolução)
  function previous() {
    const date = (q('#ft-date')?.value) || state.date;
    const h = history.find(x => x.recorded_at < date);
    return h ? { date: h.recorded_at, summary: FT.summarize(h.results), results: h.results } : null;
  }
  const arrow = (d) => (d > 0 ? '↑' : d < 0 ? '↓' : '=');
  // o que foi marcado, de onde parece vir e o que mudou desde a avaliação anterior
  function compHtml(plan, prev) {
    const now = C.compKeys(state.results), before = prev ? C.compKeys(prev.results) : new Map();
    if (!now.size && !before.size) {
      const n = plan.summary.scores.agachamento;
      return n === 1 || n === 2 ? '<div class="admin-card"><div class="admin-row-sub">Marque no agachamento o que você viu para o corretivo sair em 4 passos, feito para aquela compensação.</div></div>' : '';
    }
    const gone = [...before].filter(([k]) => !now.has(k)).map(([, l]) => l), fresh = [...now].filter(([k]) => !before.has(k)).map(([, l]) => l);
    const hyp = plan.comp.agach.map(k => `<div class="ft-prio"><b>${esc(C.SQUAT[k].label)}</b><div class="admin-row-sub">Curtos ou trabalhando demais: ${esc(C.SQUAT[k].e)}.<br>Participando pouco: ${esc(C.SQUAT[k].p)}.</div></div>`).join('');
    const labels = C.compLabels(state.results);
    return `<div class="admin-card"><div class="admin-row-name">Compensações</div>
      ${before.size ? `<div class="admin-row-sub">Desde ${fmtDate(prev.date)}: ${gone.length ? `<b>sumiu</b>: ${esc(gone.join(', '))}. ` : ''}${fresh.length ? `<b>apareceu</b>: ${esc(fresh.join(', '))}.` : ''}${!gone.length && !fresh.length ? 'as mesmas.' : ''}</div>` : ''}
      ${hyp}
      ${labels.uni.length ? `<div class="ft-prio"><b>Unilateral</b><div class="admin-row-sub">${esc(labels.uni.join(' · '))}</div></div>` : ''}
      ${C.causes(state.results).map(t => `<div class="ft-alert assimetria">→ ${esc(t)}</div>`).join('')}
      ${plan.comp.agach.length > 3 ? '<div class="ft-alert assimetria">Muitas compensações de uma vez: o bloco cobre as principais. Trabalhe 4 a 6 semanas e reteste.</div>' : ''}
      <div class="admin-row-sub">A ligação entre compensação e músculo é uma hipótese para treinar e reavaliar, não é diagnóstico.</div>
    </div>`;
  }
  const kindLabel = (k) => C.PHASE_LABEL[k] || (k === 'mob' ? 'mobilidade' : 'corretivo');

  function planHtml(plan) {
    const { summary: s } = plan;
    // com compensações marcadas, o agachamento é corrigido por elas: sai da lista por nota
    const list = plan.priorities.filter(p => !(p.key === 'agachamento' && plan.comp.agach.length));
    const band = FT.BANDS[s.band];
    const prev = previous(), cmp = prev ? FT.compare(prev.summary, s) : null;
    const chips = FT.TESTS.map(t => {
      const n = s.scores[t.key], c = cmp?.tests[t.key];
      const evo = c && c.delta != null && c.delta !== 0 ? ` (era ${c.prev} ${arrow(c.delta)})` : '';
      return `<span class="pc-badge ${n == null ? 'muted' : n === 3 ? 'up' : n === 0 ? 'down' : n === 1 ? 'down' : 'warn'}">${esc(t.label)}: ${n ?? '—'}${evo}</span>`;
    }).join('');
    const evoLine = cmp && cmp.totalDelta != null ? `<div class="admin-row-sub">Desde ${fmtDate(prev.date)}: ${prev.summary.total} → ${s.total} ${arrow(cmp.totalDelta)}${cmp.totalDelta > 0 ? ' (melhorou)' : cmp.totalDelta < 0 ? ' (piorou)' : ' (igual)'}</div>` : (prev ? `<div class="admin-row-sub">Avaliação anterior: ${fmtDate(prev.date)}${prev.summary.total != null ? ` (${prev.summary.total}/${FT.MAX_TOTAL})` : ''}. Complete os 7 testes para comparar o total.</div>` : '');
    return `<div class="admin-card">
      <div class="fn-row"><div class="admin-row-name">Resultado</div><div class="fn-value">${s.total ?? '—'}<small> / ${FT.MAX_TOTAL}</small></div></div>
      <div class="ag-badges"><span class="pc-badge ${band.cls}">${esc(band.label)}</span>${s.complete ? '' : `<span class="pc-badge muted">${s.done} de ${FT.TESTS.length} testes</span>`}</div>
      ${evoLine}
      <div class="ag-badges" style="margin-top:8px;">${chips}</div>
      ${plan.alerts.map(a => `<div class="ft-alert ${a.type}">${a.type === 'dor' ? '⚠️' : '↔'} ${esc(a.text)}</div>`).join('')}
    </div>
    ${compHtml(plan, prev)}
    ${list.length ? `<div class="admin-card"><div class="admin-row-name">O que corrigir nos 7 testes (em ordem de prioridade)</div>
      <div class="admin-row-sub">Primeiro mobilidade, depois estabilidade. Menor nota primeiro; assimetria desempata.</div>
      ${list.map((p, i) => `<div class="ft-prio"><div class="ag-badges"><span class="pc-badge phase">${i + 1}º</span><b>${esc(p.label)}</b><span class="pc-badge ${p.score === 1 ? 'down' : 'warn'}">nota ${p.score}</span>${p.asym ? `<span class="pc-badge warn">lado ${p.asym.weak} mais fraco</span>` : ''}</div>
        <div class="ft-cols"><div><div class="ft-sub">Mobilidade</div><ul>${p.mob.map(exLine).join('')}</ul></div><div><div class="ft-sub">Corretivos</div><ul>${p.cor.map(exLine).join('')}</ul></div></div></div>`).join('')}
    </div>
    ` : (s.complete && !s.pains.length && !plan.steps ? '<div class="admin-empty">Todos os padrões com nota 3: não precisa de corretivo. Mantenha a rotina de aquecimento.</div>' : '')}
    ${blockHtml(plan)}`;
  }
  function blockHtml(plan) {
    if (!plan.block.length) return '';
    return `<div class="admin-card"><div class="admin-row-name">${plan.steps ? 'Bloco em 4 passos para a ficha (cerca de 10 min no início)' : 'Bloco para a ficha (5-8 min no início do treino)'}</div>
      <div class="admin-row-sub">Reavalie depois de um bloco de trabalho (4 a 6 semanas) para ver se as notas subiram e as compensações sumiram.</div>
      ${plan.steps ? `<label class="pc-radio ft-pain"><input type="checkbox" data-semrolo ${state.results._comp?.semRolo ? 'checked' : ''}> Sem o passo do rolo</label>
      <div class="admin-row-sub">Não use rolo em quem toma anticoagulante, tem trombose, flebite, osteoporose, ferida ou inflamação aguda, ou fratura em recuperação.</div>` : ''}
      <ul class="ft-block">${plan.block.map(e => `<li><span class="pc-badge ${e.kind === 'mob' || e.kind === 'alongar' ? 'phase' : e.kind === 'soltar' ? 'muted' : e.kind === 'integrar' ? 'warn' : 'up'}">${kindLabel(e.kind)}</span> ${esc(nameOf(e.id))} · ${e.sets}×${esc(e.reps)}${e.note ? ` <b>${esc(e.note)}</b>` : ''}</li>`).join('')}</ul></div>`;
  }

  let currentPlan = FT.buildPlan({});
  async function refresh() {
    currentPlan = FT.buildPlan(state.results);
    await ensureNames(currentPlan);
    q('#ft-result').innerHTML = planHtml(currentPlan);
    for (const t of FT.TESTS) {
      const n = currentPlan.summary.scores[t.key], chip = q(`[data-chip="${t.key}"]`);
      chip.textContent = n == null ? '—' : `${n} · ${FT.SCORE_LABEL[n]}`;
      chip.className = 'pc-badge ' + (n == null ? 'muted' : n === 3 ? 'up' : n <= 1 ? 'down' : 'warn');
    }
    q('#ft-add').disabled = !currentPlan.block.length;
  }

  root.addEventListener('change', (e) => {
    const seg = e.target.closest('.ft-seg'), pain = e.target.closest('[data-pain]');
    if (seg && e.target.matches('input[type="radio"]')) {
      const r = state.results[seg.dataset.key] ||= {}; r[seg.dataset.side] = Number(e.target.value);
    } else if (pain) { const r = state.results[pain.dataset.pain] ||= {}; r.pain = pain.checked; }
    else if (e.target.dataset.comp) { const c = comp(); c.agach = (c.agach || []).filter(k => k !== e.target.dataset.comp); if (e.target.checked) c.agach.push(e.target.dataset.comp); }
    else if (e.target.dataset.uni) { const c = comp(); c.uni ||= { l: [], r: [] }; const s = e.target.dataset.uni; c.uni[s] = (c.uni[s] || []).filter(k => k !== e.target.value); if (e.target.checked) c.uni[s].push(e.target.value); }
    else if (e.target.dataset.mod) comp()[e.target.dataset.mod] = e.target.value;
    else if (e.target.matches('[data-unidor]')) comp().uniDor = e.target.checked;
    else if (e.target.matches('[data-semrolo]')) comp().semRolo = e.target.checked;
    else if (e.target.id === 'ft-date') state.date = e.target.value;
    else if (e.target.id === 'ft-ctx') return;
    else return;
    refresh();
  });

  q('#ft-save').addEventListener('click', async () => {
    const s = currentPlan.summary, btn = q('#ft-save');
    if (!s.done && !currentPlan.comp.any) { msg('Preencha pelo menos um teste ou marque uma compensação.', true); return; }
    if (s.done && !s.complete && !confirm(`Só ${s.done} de ${FT.TESTS.length} testes preenchidos. Salvar assim mesmo? O total só aparece quando os 7 estiverem feitos.`)) return;
    btn.disabled = true;
    try {
      await D.saveAssessment({ clientId, recordedAt: q('#ft-date').value || today(), results: { ...state.results, ...(q('#ft-ctx').value.trim() ? { _contexto: q('#ft-ctx').value.trim() } : {}) }, total: s.total, note: q('#ft-note').value.trim() });
      msg('✅ Avaliação salva.');
      history = await D.loadHistory(clientId); renderHistory();
    } catch (e) { console.error(e); msg('Erro ao salvar: ' + (e.message || e), true); }
    btn.disabled = false;
  });

  q('#ft-add').addEventListener('click', async () => {
    const block = currentPlan.block;
    if (!block.length) return;
    if (!confirm(`Colocar estes ${block.length} exercícios no começo de TODOS os dias da ficha ativa de ${clientName || 'aluno'}?\n\nUma seção "${D.CORRECTIVE_TITLE}" anterior, se existir, é substituída.`)) return;
    const btn = q('#ft-add'); btn.disabled = true;
    try {
      const r = await D.addToProgram(clientId, block);
      msg(r.program ? `✅ Corretivos adicionados em ${r.days} dia(s) da ficha "${r.program.title}"${r.replaced ? ` (substituiu ${r.replaced} seção anterior)` : ''}.` : 'Esse aluno não tem ficha ativa. Crie a ficha e tente de novo.', !r.program);
    } catch (e) { console.error(e); msg('Erro ao adicionar à ficha: ' + (e.message || e), true); }
    btn.disabled = !currentPlan.block.length;
  });

  function renderHistory() {
    const box = q('#ft-history');
    if (!history.length) { box.innerHTML = '<div class="admin-empty">Nenhum teste funcional registrado ainda.</div>'; return; }
    box.innerHTML = `<div class="admin-card">${history.map(h => {
      const s = FT.summarize(h.results), band = FT.BANDS[s.band];
      return `<details class="ft-hist" data-hist="${h.id}"><summary><span><b>${fmtDate(h.recorded_at)}</b> · ${s.total != null ? `${s.total}/${FT.MAX_TOTAL}` : `${s.done} de ${FT.TESTS.length} testes`}</span><span class="pc-badge ${band.cls}">${esc(band.label)}</span></summary>
        <div class="ag-badges">${FT.TESTS.map(t => `<span class="pc-badge ${s.scores[t.key] == null ? 'muted' : s.scores[t.key] === 3 ? 'up' : s.scores[t.key] <= 1 ? 'down' : 'warn'}">${esc(t.label)}: ${s.scores[t.key] ?? '—'}</span>`).join('')}</div>
        ${(() => { const l = C.compLabels(h.results), all = [...l.agach, ...l.uni]; return all.length ? `<div class="admin-row-sub">👀 ${esc(all.join(' · '))}</div>` : ''; })()}
        ${h.results?._contexto ? `<div class="admin-row-sub">🕒 Contexto: ${esc(h.results._contexto)}</div>` : ''}
        ${h.general_note ? `<div class="admin-row-sub">💬 ${esc(h.general_note)}</div>` : ''}
        <div class="ag-actions"><button class="ag-btn" data-load="${h.id}">Abrir plano de correção</button><button class="ag-btn" data-del="${h.id}">Excluir</button></div></details>`;
    }).join('')}</div>`;
  }
  q('#ft-history').addEventListener('click', async (e) => {
    const ld = e.target.closest('[data-load]'), del = e.target.closest('[data-del]');
    if (ld) {
      const h = history.find(x => x.id === ld.dataset.load); if (!h) return;
      state.results = JSON.parse(JSON.stringify(h.results)); state.date = h.recorded_at;
      q('#ft-ctx').value = h.results._contexto || ''; q('#ft-note').value = h.general_note || ''; delete state.results._contexto;
      mountFill(); window.scrollTo({ top: root.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    } else if (del && confirm('Excluir esta avaliação? Não dá pra desfazer.')) {
      try { await D.deleteAssessment(del.dataset.del); history = history.filter(x => x.id !== del.dataset.del); renderHistory(); msg('Avaliação excluída.'); }
      catch (err) { console.error(err); msg('Erro ao excluir: ' + (err.message || err), true); }
    }
  });
  // preenche a tela com notas de um teste antigo
  function mountFill() {
    for (const t of FT.TESTS) {
      const r = state.results[t.key] || {};
      for (const side of t.bilateral ? ['l', 'r'] : ['s']) root.querySelectorAll(`input[name="${t.key}-${side}"]`).forEach(i => { i.checked = Number(i.value) === r[side]; });
      const p = root.querySelector(`[data-pain="${t.key}"]`); if (p) p.checked = !!r.pain;
    }
    q('#ft-squatcomp').innerHTML = squatBox(); q('#ft-single').innerHTML = singleCard();
    q('#ft-date').value = state.date; refresh();
  }
  renderHistory(); await refresh();
}
