// Consultório de bolso: condução da consulta de nutrição dentro do painel (celular, iPad ou computador).
import { supabase } from '../../../app/js/supabaseClient.js';
import { waLink, addDays, fmtDayLong } from '../../../app/js/lib/agenda.js';
import { fetchTarget, fetchBodyComposition, fetchAnamneseHints } from '../../../app/js/lib/nutrition.js';
import { fetchNutritionAnamneses } from '../../../app/js/lib/nutritionAnamnese.js';
import { fetchCheckins, flagsOf } from '../../../app/js/lib/checkin.js';
import { fetchLabs } from '../../../app/js/lib/labs.js';
import { fetchConsent } from '../../../app/js/lib/consent.js';
import { screen, screeningHtml } from '../../../app/js/lib/screening.js';
import { loadFontes } from '../lib/radarData.js';
import * as D from '../lib/consultaData.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const br = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const MIGRATION_MSG = `<div class="admin-card"><b>Falta rodar a migração 0055 no Supabase.</b><div class="admin-row-sub" style="margin-top:6px">Abra o SQL Editor, cole o arquivo <code>supabase/migrations/0055_consultas.sql</code> e rode.</div></div>`;

export async function renderConsulta(main, clientId) {
  main.innerHTML = '<div class="admin-empty">Carregando a consulta…</div>';
  let X; // contexto carregado
  async function load() {
    try {
      const [{ data: profile }, target, body, hints, nutri, checkins, consent, labs, plan, consultas, fontes] = await Promise.all([
        supabase.from('profiles').select('full_name, phone, birth_date, sexo').eq('id', clientId).single(),
        fetchTarget(clientId), fetchBodyComposition(clientId), fetchAnamneseHints(clientId), fetchNutritionAnamneses(clientId),
        fetchCheckins(clientId, 4), fetchConsent(clientId), fetchLabs(clientId),
        supabase.from('nutrition_plans').select('created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle().then(r => r.data),
        D.loadConsultas(clientId),
        loadFontes().catch(() => []),
      ]);
      X = { profile: profile || {}, target, body, hints, nutri, checkins, consent, labs: labs || [], plan, consultas, fontes };
      return true;
    } catch (e) {
      console.error(e);
      main.innerHTML = D.isMissingConsultas(e) ? MIGRATION_MSG : '<div class="admin-empty">Erro ao carregar a consulta.</div>';
      return false;
    }
  }
  if (!(await load())) return;

  const ui = { expanded: new Set(), snapOpen: null, q: '' };
  let cur = null; // rascunho em edição
  let saveTimer = null;
  const doneList = () => X.consultas.filter(c => c.status === 'concluida');
  const prevOf = () => doneList().find(c => !cur || c.id !== cur.id) || null;

  const toast = (t) => { const el = main.querySelector('#cs-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2400); };
  const setSaved = (t) => { const el = main.querySelector('#cs-saved'); if (el) el.textContent = t; };
  function queueSave() {
    setSaved('Salvando…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 800);
  }
  async function flush() {
    clearTimeout(saveTimer); saveTimer = null;
    if (!cur) return;
    try { await D.saveConsulta(cur); setSaved('Salvo ✓'); } catch (e) { console.error(e); setSaved('Erro ao salvar — confira a internet'); }
  }

  function paint() {
    cur = X.consultas.find(c => c.status === 'rascunho') || null;
    if (ui.snapOpen == null) ui.snapOpen = !cur;
    const y = window.scrollY;
    main.innerHTML = pageHtml();
    bind();
    window.scrollTo(0, y);
  }
  async function refresh() { if (await load()) paint(); }

  // ---------- visões ----------
  function pageHtml() {
    const name = X.profile.full_name || '';
    return `
      <div class="admin-header"><div class="admin-title">${esc(name)} · Consulta</div><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      <details class="cs-snap" ${ui.snapOpen ? 'open' : ''}><summary>Antes de começar <span>${esc(snapSummary())}</span></summary>${snapHtml()}</details>
      ${cur ? draftHtml() : startHtml()}
      ${historyHtml()}
      <div class="pk-toast" id="cs-toast"></div>`;
  }

  function snapSummary() {
    const bits = [];
    bits.push(X.target ? `${X.target.calories} kcal` : 'sem meta');
    bits.push(X.plan ? 'com plano' : 'sem plano');
    const lastDone = doneList()[0];
    bits.push(lastDone ? `última consulta ${br(lastDone.data)}` : 'primeira consulta');
    return bits.join(' · ');
  }

  function snapHtml() {
    const t = X.target, b = X.body, ck = X.checkins[0], lab = X.labs[0];
    const idade = X.profile.birth_date ? Math.floor((Date.now() - new Date(X.profile.birth_date + 'T00:00:00')) / 31557600000) : null;
    const row = (k, v, link) => `<div class="cs-row"><b>${k}</b><span>${v}</span>${link ? `<a href="${link[1]}">${link[0]}</a>` : ''}</div>`;
    const flags = ck ? flagsOf(ck.respostas) : [];
    const items = screen({
      idade, sexo: X.profile.sexo, saude: { medicamentos: X.hints.medicamentos, doencas: X.hints.doencas, cirurgias: X.hints.cirurgias },
      r1: X.nutri.etapa1?.respostas, r2: X.nutri.etapa2?.respostas, checkins: X.checkins, labs: X.labs,
    });
    return `<div class="cs-snap-body">
      ${row('Meta atual', t ? `${esc(t.calories)} kcal · P ${esc(t.protein_g)} g · C ${esc(t.carb_g)} g · G ${esc(t.fat_g)} g` : 'ainda sem meta', ['Calculadora', `#/cliente/${clientId}/nutricao`])}
      ${row('Composição', b.weightKg ? `${D.brNum(b.weightKg)} kg${b.bodyFatPct ? ` · ${D.brNum(b.bodyFatPct)}% gordura` : ''} <i>(${esc(b.source)}, ${br(b.recordedAt)})</i>` : 'sem avaliação registrada', ['Avaliação', `#/cliente/${clientId}/avaliacao`])}
      ${row('Anamnese nutricional', `etapa 1 ${X.nutri.etapa1 ? '✅' : '—'} · etapa 2 ${X.nutri.etapa2 ? '✅' : '—'}`, ['Abrir', `#/cliente/${clientId}/nutricao`])}
      ${row('Termo LGPD', X.consent ? `aceito em ${br(X.consent.aceito_em)}` : '<b class="cs-warn">ainda não aceito</b>')}
      ${row('Plano alimentar', X.plan ? `enviado em ${br(X.plan.created_at)}` : 'nenhum plano enviado', ['Prescrição', `#/cliente/${clientId}/prescricao`])}
      ${row('Último check-in', ck ? `semana de ${br(ck.week_start)}${flags.length ? ` · <b class="cs-warn">${esc(flags.join(', '))}</b>` : ' · sem alertas'}` : 'sem check-ins', ['Histórico', `#/cliente/${clientId}/nutricao`])}
      ${row('Exames', lab ? `${X.labs.length} resultados · último em ${br(lab.data)}` : 'nenhum exame', ['Exames', `#/cliente/${clientId}/exames`])}
      ${row('Mapa metabólico', 'exames, composição, diário e treino cruzados', ['Abrir o mapa', `#/cliente/${clientId}/mapa`])}
      ${screeningHtml(items, esc)}
    </div>`;
  }

  function startHtml() {
    return `<div class="admin-card cs-start">
      <div class="cs-start-t">Pronto para atender?</div>
      <div class="admin-row-sub">Abre uma consulta nova. Tudo o que você digitar é salvo sozinho, e dá para retomar depois.</div>
      <button class="admin-btn primary" id="cs-new">Iniciar consulta de hoje</button>
    </div>`;
  }

  // ----- rascunho -----
  function stepHead(n, title, sub) { return `<div class="cs-step-h"><span class="cs-n">${n}</span><div><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`; }

  function draftHtml() {
    const prev = prevOf();
    const m = cur.medidas || {};
    const ph = (k) => (prev?.medidas?.[k] ? `anterior ${prev.medidas[k]}` : '');
    return `<div class="cs-draft">
      <div class="cs-draft-top"><b>Consulta de ${br(cur.data)}</b><span id="cs-saved" class="cs-saved">Rascunho</span></div>

      <div class="admin-card cs-step">${stepHead(1, 'Retomar o que combinamos', prev ? `consulta de ${br(prev.data)}` : '')}
        ${prev && (prev.acoes || []).length ? `
          <div class="cs-checks">${prev.acoes.map((a, i) => `<label class="cs-check"><input type="checkbox" data-prev="${i}" ${a.feito ? 'checked' : ''}><span>${esc(a.texto)}</span></label>`).join('')}</div>
          <div class="admin-row-sub">Marque o que o paciente cumpriu. ${prev.retorno ? `Retorno estava marcado para ${br(prev.retorno)}.` : ''}</div>`
          : `<div class="admin-row-sub">${prev ? 'A consulta anterior não teve combinados registrados.' : 'Primeira consulta registrada: ainda não há combinados anteriores.'}</div>`}
      </div>

      <div class="admin-card cs-step admin-form">${stepHead(2, 'Coleta do dia')}
        <label>Queixa / motivo da consulta</label><textarea data-f="queixa" rows="2">${esc(cur.queixa)}</textarea>
        <label>Objetivo combinado</label><textarea data-f="objetivo" rows="2">${esc(cur.objetivo)}</textarea>
        ${X.hints.goal ? `<div class="admin-row-sub">Na anamnese: “${esc(X.hints.goal)}”</div>` : ''}
        <div class="cs-grid">
          <div><label>Peso (kg)</label><input data-m="peso" inputmode="decimal" value="${esc(m.peso)}" placeholder="${esc(ph('peso'))}"></div>
          <div><label>Cintura (cm)</label><input data-m="cintura" inputmode="decimal" value="${esc(m.cintura)}" placeholder="${esc(ph('cintura'))}"></div>
          <div><label>Quadril (cm)</label><input data-m="quadril" inputmode="decimal" value="${esc(m.quadril)}" placeholder="${esc(ph('quadril'))}"></div>
          <div><label>Gordura (%)</label><input data-m="gordura" inputmode="decimal" value="${esc(m.gordura)}" placeholder="${esc(ph('gordura'))}"></div>
        </div>
        <div id="cs-diff">${diffHtml()}</div>
        <label>Observação das medidas</label><input data-m="obs" value="${esc(m.obs)}" placeholder="Ex.: jejum, após treino, balança diferente">
      </div>

      <div class="admin-card cs-step admin-form">${stepHead(3, 'Condução', 'só você vê estas notas')}
        <label>Anotações privadas</label><textarea data-f="notas" rows="4" placeholder="Hipóteses, dúvidas, o que investigar, pontos de atenção…">${esc(cur.notas)}</textarea>
        <label>Evidências para a conversa</label>
        <input id="cs-q" type="search" placeholder="Buscar na biblioteca: proteína, creatina, ApoB…" autocomplete="off" value="${esc(ui.q)}">
        <div id="cs-found">${foundHtml()}</div>
        <div id="cs-cit">${citHtml()}</div>
      </div>

      <div class="admin-card cs-step">${stepHead(4, 'Plano alimentar')}
        <div class="admin-row-sub">${X.plan ? `Último plano enviado em ${br(X.plan.created_at)}.` : 'Ainda não há plano enviado para este paciente.'}</div>
        <div class="cs-links">
          <a class="admin-btn" href="#/cliente/${clientId}/nutricao">Meta e calculadora</a>
          <a class="admin-btn primary" href="#/cliente/${clientId}/prescricao">Montar o plano</a>
          <a class="admin-btn" href="#/cliente/${clientId}/exames">Pedir exames</a>
        </div>
        <div class="admin-row-sub">Seus rascunhos aqui ficam salvos; volte a esta página pelo botão Consulta do paciente.</div>
      </div>

      <div class="admin-card cs-step admin-form">${stepHead(5, 'Combinados', 'o que o paciente leva para casa')}
        <div id="cs-acoes">${acoesHtml()}</div>
        <label>Orientações</label><textarea data-f="orientacoes" rows="3" placeholder="O que ele precisa lembrar até o retorno">${esc(cur.orientacoes)}</textarea>
        <label>Retorno</label>
        <div class="cs-ret">
          <input type="date" data-f="retorno" value="${esc(cur.retorno || '')}">
          ${[7, 14, 21, 30].map(n => `<button class="admin-btn" data-ret="${n}">+${n} dias</button>`).join('')}
        </div>
        <div class="admin-row-sub" id="cs-ret-lab">${cur.retorno ? esc(fmtDayLong(cur.retorno)) : 'Sem retorno marcado'}</div>
      </div>

      <div class="admin-card cs-step admin-form">${stepHead(6, 'Fechar', 'resumo para o paciente')}
        <textarea id="cs-text" rows="12">${esc(D.consultaMessage(cur, { nome: X.profile.full_name, prev }))}</textarea>
        <div class="admin-row-sub">O texto é gerado do que você preencheu e pode ser ajustado antes de enviar. As anotações privadas nunca entram.</div>
        <div class="cs-links">
          <button class="admin-btn" id="cs-regen">Atualizar texto</button>
          <button class="admin-btn" id="cs-copy">Copiar</button>
          <a class="admin-btn" id="cs-wa" target="_blank" rel="noopener">WhatsApp</a>
        </div>
        <div class="cs-links"><button class="admin-btn primary" id="cs-done">Concluir consulta</button><button class="admin-btn danger" id="cs-discard">Descartar rascunho</button></div>
      </div>
    </div>`;
  }

  const diffHtml = () => {
    const md = D.medidasDiff(cur.medidas, prevOf()?.medidas);
    if (!md.length) return '';
    return `<div class="cs-diff">${md.map(x => `<span>${x.label} <b>${D.brNum(x.value)} ${x.un}</b>${x.delta ? ` <i class="${x.delta > 0 ? 'up' : 'down'}">${x.delta > 0 ? '+' : '−'}${D.brNum(Math.abs(x.delta))}</i>` : ''}</span>`).join('')}</div>`;
  };

  function acoesHtml() {
    const a = cur.acoes || [];
    return `${a.map((x, i) => `<div class="cs-acao"><span>${i + 1}</span><input data-ac="${i}" value="${esc(x.texto)}" placeholder="Ex.: 3 refeições com proteína antes das 14h"><button class="admin-btn" data-ac-del="${i}" aria-label="Remover">✕</button></div>`).join('')}
      ${a.length < 6 ? '<button class="admin-btn" id="cs-ac-add">+ Combinado</button>' : '<div class="admin-row-sub">Máximo de 6 combinados: poucos metas viram hábito.</div>'}`;
  }

  function foundHtml() {
    const q = norm(ui.q).split(/\s+/).filter(Boolean);
    if (!q.length) return '';
    if (!X.fontes.length) return '<div class="admin-row-sub">Biblioteca vazia ou indisponível. Rode a migração 0054 do Radar.</div>';
    const taken = new Set((cur.citacoes || []).map(c => c.id));
    const score = (f) => {
      let sc = 0;
      for (const w of q) {
        const hit = (txt, pts) => { if (norm(txt).includes(w)) sc += pts; };
        hit(f.tema, 4); hit(f.titulo, 3); hit(f.frase, 3); hit(f.autores, 2); hit(f.ano, 2); hit(f.numeros, 1);
      }
      return sc + (f.nivel === 'alta' ? 0.3 : f.nivel === 'moderada' ? 0.1 : 0);
    };
    const res = X.fontes.filter(f => !taken.has(f.id) && q.every(w => norm([f.autores, f.ano, f.tema, f.titulo, f.frase, f.numeros].join(' ')).includes(w)))
      .map(f => ({ f, sc: score(f) })).sort((a, b) => b.sc - a.sc).slice(0, 6).map(x => x.f);
    if (!res.length) return '<div class="admin-row-sub">Nada encontrado.</div>';
    return res.map(f => `<div class="cs-found"><div><span class="rd-badge n-${esc(f.nivel)}">${esc(f.nivel)}</span> <small>${esc(f.autores)} ${esc(f.ano || '')} · ${esc(f.tema)}</small><div>${esc(f.frase || f.titulo)}</div></div><button class="admin-btn" data-add-cit="${esc(f.id)}">Usar</button></div>`).join('');
  }
  function citHtml() {
    const c = cur.citacoes || [];
    if (!c.length) return '<div class="admin-row-sub">Nenhuma evidência escolhida. As escolhidas entram no resumo do paciente.</div>';
    return c.map((x, i) => `<div class="cs-cit"><textarea data-cit="${i}" rows="2">${esc(x.frase)}</textarea><div class="cs-cit-f"><small>${esc(x.ref)}</small><button class="admin-btn" data-cit-del="${i}">Tirar</button></div></div>`).join('');
  }

  // ----- histórico -----
  function historyHtml() {
    const list = doneList();
    if (!list.length) return '';
    return `<div class="admin-section-title">Consultas anteriores</div>` + list.map((c, idx) => {
      const acoes = c.acoes || [], ok = acoes.filter(a => a.feito).length;
      const open = ui.expanded.has(c.id);
      const prev = list[idx + 1] || null;
      const msg = D.consultaMessage(c, { nome: X.profile.full_name, prev });
      return `<div class="admin-card cs-hist ${open ? 'open' : ''}" data-hid="${c.id}">
        <div class="cs-hist-h" data-toggle><b>${br(c.data)}</b><span>${esc((c.objetivo || c.queixa || 'sem objetivo registrado').slice(0, 90))}</span></div>
        <div class="rd-chips">${acoes.length ? `<span>✅ ${ok}/${acoes.length} combinados</span>` : ''}${c.retorno ? `<span>↩ retorno ${br(c.retorno)}</span>` : ''}${(c.citacoes || []).length ? `<span>📚 ${c.citacoes.length} estudos</span>` : ''}</div>
        ${open ? `<pre class="cs-msg">${esc(msg)}</pre>
          ${c.notas ? `<div class="cs-priv"><b>Anotações privadas</b><p>${esc(c.notas)}</p></div>` : ''}
          <div class="cs-links">
            <button class="admin-btn" data-h="copy">Copiar resumo</button>
            <a class="admin-btn" href="${esc(waLink(X.profile.phone, msg))}" target="_blank" rel="noopener">WhatsApp</a>
            <button class="admin-btn" data-h="reopen">Reabrir</button>
            <button class="admin-btn danger" data-h="del">Excluir</button>
          </div>` : ''}
      </div>`;
    }).join('');
  }

  // ---------- eventos ----------
  function regenText() {
    const ta = main.querySelector('#cs-text'); if (!ta) return;
    ta.value = D.consultaMessage(cur, { nome: X.profile.full_name, prev: prevOf() });
    syncWa();
  }
  const syncWa = () => { const a = main.querySelector('#cs-wa'), ta = main.querySelector('#cs-text'); if (a && ta) a.href = waLink(X.profile.phone, ta.value); };
  const touch = () => { queueSave(); };

  function bind() {
    main.querySelector('.cs-snap')?.addEventListener('toggle', (e) => { ui.snapOpen = e.target.open; });
    main.querySelector('#cs-new')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await D.createConsulta(clientId); await refresh(); } catch (er) { console.error(er); e.target.disabled = false; toast('Erro ao iniciar'); }
    });
    if (cur) bindDraft();
  }
  main.addEventListener('click', onClick);
  main.addEventListener('input', onInput);

  function bindDraft() {
    main.querySelectorAll('[data-f]').forEach(el => el.addEventListener('input', () => {
      cur[el.dataset.f] = el.type === 'date' ? (el.value || null) : el.value;
      if (el.dataset.f === 'retorno') main.querySelector('#cs-ret-lab').textContent = cur.retorno ? fmtDayLong(cur.retorno) : 'Sem retorno marcado';
      touch();
    }));
    main.querySelectorAll('[data-m]').forEach(el => el.addEventListener('input', () => {
      cur.medidas = { ...(cur.medidas || {}), [el.dataset.m]: el.value };
      main.querySelector('#cs-diff').innerHTML = diffHtml(); touch();
    }));
    main.querySelector('#cs-q')?.addEventListener('input', (e) => { ui.q = e.target.value; main.querySelector('#cs-found').innerHTML = foundHtml(); });
    main.querySelector('#cs-text')?.addEventListener('input', syncWa);
    syncWa();
  }
  function onInput(e) {
    if (!cur) return;
    const ac = e.target.closest('[data-ac]');
    if (ac) { cur.acoes[+ac.dataset.ac].texto = ac.value; return touch(); }
    const ct = e.target.closest('[data-cit]');
    if (ct) { cur.citacoes[+ct.dataset.cit].frase = ct.value; return touch(); }
  }

  async function onClick(e) {
    const t = e.target;
    // marcar combinados da consulta anterior
    const pv = t.closest('[data-prev]');
    if (pv && cur) {
      const prev = prevOf(); if (!prev) return;
      prev.acoes[+pv.dataset.prev].feito = pv.checked;
      try { await D.saveConsulta(prev); toast('Salvo'); } catch (er) { console.error(er); toast('Erro ao salvar'); pv.checked = !pv.checked; }
      return;
    }
    if (cur) {
      if (t.closest('#cs-ac-add')) { cur.acoes.push({ texto: '', feito: false }); main.querySelector('#cs-acoes').innerHTML = acoesHtml(); main.querySelector(`[data-ac="${cur.acoes.length - 1}"]`)?.focus(); return touch(); }
      const del = t.closest('[data-ac-del]');
      if (del) { cur.acoes.splice(+del.dataset.acDel, 1); main.querySelector('#cs-acoes').innerHTML = acoesHtml(); return touch(); }
      const add = t.closest('[data-add-cit]');
      if (add) {
        const f = X.fontes.find(x => x.id === add.dataset.addCit);
        cur.citacoes.push({ id: f.id, frase: f.frase || f.titulo, ref: `${f.autores} ${f.ano || ''}${f.revista ? ', ' + f.revista : ''}`.trim() });
        main.querySelector('#cs-cit').innerHTML = citHtml(); main.querySelector('#cs-found').innerHTML = foundHtml(); return touch();
      }
      const cd = t.closest('[data-cit-del]');
      if (cd) { cur.citacoes.splice(+cd.dataset.citDel, 1); main.querySelector('#cs-cit').innerHTML = citHtml(); main.querySelector('#cs-found').innerHTML = foundHtml(); return touch(); }
      const rt = t.closest('[data-ret]');
      if (rt) { cur.retorno = addDays(cur.data, +rt.dataset.ret); main.querySelector('[data-f="retorno"]').value = cur.retorno; main.querySelector('#cs-ret-lab').textContent = fmtDayLong(cur.retorno); return touch(); }
      if (t.closest('#cs-regen')) { regenText(); return toast('Texto atualizado'); }
      if (t.closest('#cs-copy')) return copy(main.querySelector('#cs-text').value, 'Resumo copiado');
      if (t.closest('#cs-discard')) {
        if (!confirm('Descartar este rascunho? Tudo o que foi digitado nesta consulta será apagado.')) return;
        try { clearTimeout(saveTimer); await D.deleteConsulta(cur.id); await refresh(); toast('Rascunho descartado'); } catch (er) { console.error(er); toast('Erro ao descartar'); }
        return;
      }
      if (t.closest('#cs-done')) return conclude();
    }
    // histórico
    const card = t.closest('[data-hid]');
    if (card) {
      const c = X.consultas.find(x => x.id === card.dataset.hid);
      const act = t.closest('[data-h]')?.dataset.h;
      if (!act && t.closest('[data-toggle]')) { ui.expanded.has(c.id) ? ui.expanded.delete(c.id) : ui.expanded.add(c.id); return paint(); }
      if (act === 'copy') { const list = doneList(); return copy(D.consultaMessage(c, { nome: X.profile.full_name, prev: list[list.indexOf(c) + 1] || null }), 'Resumo copiado'); }
      if (act === 'reopen') {
        if (cur) return toast('Termine ou descarte o rascunho aberto antes.');
        try { c.status = 'rascunho'; c.concluida_at = null; await D.saveConsulta(c); await refresh(); toast('Consulta reaberta'); } catch (er) { console.error(er); toast('Erro ao reabrir'); }
        return;
      }
      if (act === 'del') {
        if (!confirm(`Excluir a consulta de ${br(c.data)}? Isso não pode ser desfeito.`)) return;
        try { await D.deleteConsulta(c.id); await refresh(); toast('Consulta excluída'); } catch (er) { console.error(er); toast('Erro ao excluir'); }
      }
    }
  }

  async function conclude() {
    const falta = [];
    if (!cur.objetivo.trim()) falta.push('o objetivo');
    if (!(cur.acoes || []).some(a => a.texto.trim())) falta.push('os combinados');
    if (!cur.retorno) falta.push('a data de retorno');
    if (falta.length && !confirm(`Ainda falta ${falta.join(', ')}. Concluir mesmo assim?`)) return;
    cur.acoes = (cur.acoes || []).filter(a => a.texto.trim());
    cur.status = 'concluida'; cur.concluida_at = new Date().toISOString();
    try { await flush(); await D.saveConsulta(cur); ui.expanded.add(cur.id); ui.snapOpen = false; await refresh(); toast('Consulta concluída'); window.scrollTo(0, 0); }
    catch (er) { console.error(er); cur.status = 'rascunho'; toast('Erro ao concluir'); }
  }

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }

  paint();
}
