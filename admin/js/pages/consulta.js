// Consultório de bolso: a consulta de nutrição do começo ao fim num lugar só.
// Preparo → anamnese → exames → avaliação → cardápio → entrega do documento.
// Funciona no celular, no iPad e no computador.
import { supabase } from '../../../app/js/supabaseClient.js';
import { waLink, addDays, fmtDayLong, toIso } from '../../../app/js/lib/agenda.js';
import { fetchTarget, saveTarget, fetchBodyComposition, fetchAnamneseHints } from '../../../app/js/lib/nutrition.js';
import { ETAPA1, ETAPA2, renderBlocks, collectBlocks, fetchNutritionAnamneses, saveNutritionAnamnese } from '../../../app/js/lib/nutritionAnamnese.js';
import { fetchCheckins, flagsOf } from '../../../app/js/lib/checkin.js';
import { fetchLabs } from '../../../app/js/lib/labs.js';
import { mountLabs, ageFrom } from '../../../app/js/lib/labsUi.js';
import { fetchConsent } from '../../../app/js/lib/consent.js';
import { screen, screeningHtml } from '../../../app/js/lib/screening.js';
import { PREP } from '../../../app/js/lib/assessmentPrep.js';
import { consultaDocHtml } from '../../../app/js/lib/consultaDoc.js';
import { loadFontes } from '../lib/radarData.js';
import * as D from '../lib/consultaData.js';
import { buildDocumento, bodyHistory } from '../lib/consultaDocData.js';
import { mountLabRequest } from './labRequest.js';
import { renderPrescription } from './prescription.js';
import { showDietToClient } from '../../../app/js/lib/diet.js';

const APP_URL = 'https://taranttinepersonal.netlify.app/app/';
const STAGES = [[1, 'Preparo'], [2, 'Anamnese'], [3, 'Exames'], [4, 'Avaliação'], [5, 'Cardápio'], [6, 'Entrega']];
const MEASURE_NOTE = 'Consulta de nutrição';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const br = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const localDay = (ts) => toIso(new Date(ts));
const daysAgo = (iso) => (Date.now() - new Date(String(iso).slice(0, 10) + 'T00:00:00')) / 86400000;
const MIGRATION_MSG = `<div class="admin-card"><b>Falta rodar a migração 0055 no Supabase.</b><div class="admin-row-sub" style="margin-top:6px">Abra o SQL Editor, cole o arquivo <code>supabase/migrations/0055_consultas.sql</code> e rode.</div></div>`;
// Componentes reaproveitados têm os próprios eventos: a consulta não os escuta.
const EMBEDDED = '#cj-rx, #cj-labs, #cj-req';
const FORM_CLASSES = { titleClass: 'cs-an-t', hintClass: 'admin-row-sub', blockClass: 'cs-an-b' };

export async function renderConsulta(main, clientId) {
  main.innerHTML = '<div class="admin-empty">Carregando a consulta…</div>';
  main.closest('.admin-shell')?.classList.add('wide');
  let X; // contexto carregado
  async function load() {
    try {
      const [{ data: profile }, target, body, hints, nutri, checkins, consent, labs, plan, consultas, fontes, bio, skin, entries] = await Promise.all([
        supabase.from('profiles').select('full_name, phone, birth_date, sexo, nutrition_consult').eq('id', clientId).single(),
        fetchTarget(clientId), fetchBodyComposition(clientId), fetchAnamneseHints(clientId), fetchNutritionAnamneses(clientId),
        fetchCheckins(clientId, 4), fetchConsent(clientId), fetchLabs(clientId),
        supabase.from('nutrition_plans').select('created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle().then(r => r.data),
        D.loadConsultas(clientId),
        loadFontes().catch(() => []),
        supabase.from('bioimpedance_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(6).then(r => r.data || []),
        supabase.from('skinfold_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(6).then(r => r.data || []),
        supabase.from('progress_entries').select('id, recorded_at, weight_kg, body_fat_pct, measurements, note').eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(12).then(r => r.data || []),
      ]);
      X = { profile: profile || {}, target, body, hints, nutri, checkins, consent, labs: labs || [], plan, consultas, fontes, bio, skin, entries };
      return true;
    } catch (e) {
      console.error(e);
      main.innerHTML = D.isMissingConsultas(e) ? MIGRATION_MSG : '<div class="admin-empty">Erro ao carregar a consulta.</div>';
      return false;
    }
  }
  if (!(await load())) return;

  const stageKey = `consulta-etapa-${clientId}`;
  const ui = { expanded: new Set(), snapOpen: false, q: '', stage: Number(sessionStorage.getItem(stageKey)) || 1, include: {}, edit1: false };
  let cur = null; // rascunho em edição
  let saveTimer = null, anTimer = null, anPending = null, medDirty = false, rx = null, seq = 0;
  const doneList = () => X.consultas.filter(c => c.status === 'concluida');
  const prevOf = () => doneList().find(c => !cur || c.id !== cur.id) || null;
  const idade = () => ageFrom(X.profile.birth_date);
  const deliveredNow = () => !!(cur && X.plan && localDay(X.plan.created_at) >= cur.data);

  const toast = (t) => { const el = main.querySelector('#cs-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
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

  // ---------- anamnese (salva sozinha) ----------
  function readAnamnese(etapa) {
    const blocks = etapa === 1 ? ETAPA1 : ETAPA2;
    if (!main.querySelector(`#cj-na${etapa}`)) return null;
    const out = { ...(X.nutri[`etapa${etapa}`]?.respostas || {}) };
    blocks.forEach(b => b.fields.forEach(f => delete out[f.label]));
    return Object.assign(out, collectBlocks(blocks, `cj${etapa}`));
  }
  function queueAnamnese(etapa) {
    anPending = anPending || new Set();
    anPending.add(etapa);
    setSaved('Salvando…');
    clearTimeout(anTimer);
    anTimer = setTimeout(flushAnamnese, 900);
  }
  async function flushAnamnese() {
    clearTimeout(anTimer); anTimer = null;
    if (!anPending) return;
    const etapas = [...anPending]; anPending = null;
    for (const etapa of etapas) {
      const respostas = readAnamnese(etapa);
      if (!respostas || (!Object.keys(respostas).length && !X.nutri[`etapa${etapa}`])) continue;
      // atualiza o contexto antes de gravar: a triagem usa o que está na tela
      X.nutri[`etapa${etapa}`] = { ...(X.nutri[`etapa${etapa}`] || {}), respostas };
      try { await saveNutritionAnamnese(clientId, etapa, respostas); setSaved('Salvo ✓'); }
      catch (e) { console.error(e); setSaved('Erro ao salvar a anamnese'); toast('Erro ao salvar a anamnese'); }
    }
    const tri = main.querySelector('#cj-triagem');
    if (tri) tri.innerHTML = triagemHtml();
    paintStepper();
  }

  // ---------- medidas da consulta → ficha do paciente ----------
  async function saveMedidas() {
    if (!cur || !medDirty) return false;
    const m = cur.medidas || {};
    const n = (v) => { const x = D.num(v); return x && x > 0 ? x : null; };
    const meas = {};
    if (n(m.cintura)) meas.cintura = n(m.cintura);
    if (n(m.quadril)) meas.quadril = n(m.quadril);
    const row = { weight_kg: n(m.peso), body_fat_pct: n(m.gordura), measurements: Object.keys(meas).length ? meas : null };
    if (!row.weight_kg && !row.body_fat_pct && !row.measurements) return false;
    const mine = X.entries.find(e => e.note === MEASURE_NOTE && e.recorded_at === cur.data);
    const res = mine
      ? await supabase.from('progress_entries').update(row).eq('id', mine.id)
      : await supabase.from('progress_entries').insert({ ...row, client_id: clientId, recorded_at: cur.data, note: MEASURE_NOTE });
    if (res.error) { console.error(res.error); toast('Não consegui gravar as medidas'); return false; }
    medDirty = false;
    return true;
  }

  async function settle() { await flushAnamnese(); await flush(); await saveMedidas(); }

  async function goStage(n) {
    const my = ++seq;
    await settle();
    if (!(await load()) || my !== seq) return;
    ui.stage = n; ui.edit1 = false;
    sessionStorage.setItem(stageKey, String(n));
    paint();
    main.querySelector('#cj-top')?.scrollIntoView({ block: 'start' });
  }

  async function refresh() { if (await load()) paint(); }

  function paint() {
    cur = X.consultas.find(c => c.status === 'rascunho') || null;
    rx = null;
    const y = window.scrollY;
    main.innerHTML = pageHtml();
    bind();
    mountStage();
    window.scrollTo(0, y);
  }

  // ---------- visões ----------
  function pageHtml() {
    const name = X.profile.full_name || '';
    return `
      <div class="admin-header"><div class="admin-title">${esc(name)} · Consulta</div><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      <details class="cs-snap" ${ui.snapOpen ? 'open' : ''}><summary>Resumo do paciente <span>${esc(snapSummary())}</span></summary>${snapHtml()}</details>
      ${cur ? journeyHtml() : `${startHtml()}<div class="cs-draft">${preparoHtml()}</div>`}
      ${historyHtml()}
      <div class="pc-toast" id="cs-toast"></div>`;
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
    const row = (k, v, link) => `<div class="cs-row"><b>${k}</b><span>${v}</span>${link ? `<a href="${link[1]}">${link[0]}</a>` : ''}</div>`;
    const flags = ck ? flagsOf(ck.respostas) : [];
    return `<div class="cs-snap-body">
      ${row('Meta atual', t ? `${esc(t.calories)} kcal · P ${esc(t.protein_g)} g · C ${esc(t.carb_g)} g · G ${esc(t.fat_g)} g` : 'ainda sem meta', ['Calculadora', `#/cliente/${clientId}/nutricao`])}
      ${row('Composição', b.weightKg ? `${D.brNum(b.weightKg)} kg${b.bodyFatPct ? ` · ${D.brNum(b.bodyFatPct)}% gordura` : ''} <i>(${esc(b.source)}, ${br(b.recordedAt)})</i>` : 'sem avaliação registrada', ['Avaliação', `#/cliente/${clientId}/avaliacao`])}
      ${row('Plano alimentar', X.plan ? `enviado em ${br(localDay(X.plan.created_at))}` : 'nenhum plano enviado', ['Prescrição', `#/cliente/${clientId}/prescricao`])}
      ${row('Último check-in', ck ? `semana de ${br(ck.week_start)}${flags.length ? ` · <b class="cs-warn">${esc(flags.join(', '))}</b>` : ' · sem alertas'}` : 'sem check-ins', ['Histórico', `#/cliente/${clientId}/nutricao`])}
      ${row('Exames', lab ? `${X.labs.length} resultados · último em ${br(lab.data)}` : 'nenhum exame', ['Exames', `#/cliente/${clientId}/exames`])}
      ${row('Mapa metabólico', 'exames, composição, diário e treino cruzados', ['Abrir o mapa', `#/cliente/${clientId}/mapa`])}
      ${row('Carnívora', 'protocolo de acompanhamento', ['Abrir', `#/cliente/${clientId}/carnivora`])}
    </div>`;
  }

  function startHtml() {
    return `<div class="admin-card cs-start">
      <div class="cs-start-t">Pronto para atender?</div>
      <div class="admin-row-sub">Abre a consulta guiada: anamnese, exames, avaliação, cardápio e o documento para entregar. Tudo é salvo sozinho.</div>
      <button class="admin-btn primary" id="cs-new">Iniciar consulta de hoje</button>
    </div>`;
  }

  // ----- jornada -----
  function stepHead(n, title, sub) { return `<div class="cs-step-h"><span class="cs-n">${n}</span><div><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>`; }
  const card = (title, sub, body, cls = '') => `<div class="admin-card cs-step ${cls}"><div class="cs-card-h"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${body}</div>`;

  function stageDone(n) {
    const b = X.body;
    if (n === 1) return !!(X.consent && X.nutri.etapa1);
    if (n === 2) return !!(X.nutri.etapa1 && X.nutri.etapa2 && cur?.objetivo?.trim());
    if (n === 3) return !!(X.labs[0] && daysAgo(X.labs[0].data) <= 180);
    if (n === 4) return !!(b.weightKg && b.bodyFatPct && daysAgo(b.recordedAt) <= 30);
    if (n === 5) return !!(localStorage.getItem(`prescricao-rascunho-${clientId}`)) || deliveredNow();
    return deliveredNow();
  }
  function stepperHtml() {
    return STAGES.map(([n, label]) => `<button class="cj-step ${ui.stage === n ? 'on' : ''} ${stageDone(n) ? 'ok' : ''}" data-stage="${n}" ${ui.stage === n ? 'aria-current="step"' : ''}><i>${stageDone(n) ? '✓' : n}</i><span>${label}</span></button>`).join('');
  }
  function paintStepper() { const el = main.querySelector('#cj-steps'); if (el) el.innerHTML = stepperHtml(); }

  function journeyHtml() {
    const s = ui.stage;
    const body = [null, preparoHtml, anamneseHtml, examesHtml, avaliacaoHtml, cardapioHtml, entregaHtml][s]();
    return `<div class="cs-draft" id="cj-top">
      <div class="cs-draft-top"><b>Consulta de ${br(cur.data)}</b><span id="cs-saved" class="cs-saved">Rascunho</span></div>
      <nav class="cj-steps" id="cj-steps" aria-label="Etapas da consulta">${stepperHtml()}</nav>
      <details class="admin-card cs-step cj-notes"><summary>🔒 Anotações privadas <small>só você vê${cur.notas?.trim() ? ' · há anotações' : ''}</small></summary>
        <div class="admin-form"><textarea data-f="notas" rows="4" placeholder="Hipóteses, dúvidas, o que investigar, pontos de atenção…">${esc(cur.notas)}</textarea></div></details>
      ${body}
      <div class="cj-nav">
        ${s > 1 ? `<button class="admin-btn" data-stage="${s - 1}">← ${STAGES[s - 2][1]}</button>` : '<span></span>'}
        ${s < 6 ? `<button class="admin-btn primary" data-stage="${s + 1}">${STAGES[s][1]} →</button>` : '<span></span>'}
      </div>
    </div>`;
  }

  // 1 · preparo
  function inviteText() {
    const mulher = norm(X.profile.sexo).startsWith('f');
    const prep = PREP.filter(p => ['jejum', 'treino', 'alcool', 'cafeina'].includes(p.key) || (mulher && p.soMulher));
    return `Olá, ${D.firstName(X.profile.full_name)}! Para aproveitar bem a nossa consulta de nutrição, faça isto antes (uns 10 minutos) ✅

✅ Entre no app com o seu e-mail: ${APP_URL} (chega um código de 8 dígitos)
✅ Na aba Nutrição, aceite o termo e responda a Anamnese nutricional
✅ Se tiver exames dos últimos 6 meses, envie em "Meus exames"

📏 No dia, para a avaliação corporal:
${prep.map(p => `• ${p.texto}`).join('\n')}

Qualquer dúvida, me chame. 💪`;
  }

  function preparoHtml() {
    const p = X.profile, li = (ok, title, detail, action = '') => `<div class="cj-li ${ok ? 'ok' : ''}"><i>${ok ? '✓' : '•'}</i><div><b>${title}</b><span>${detail}</span></div>${action}</div>`;
    const list = `
      ${li(!!(p.birth_date && p.sexo), 'Cadastro', p.birth_date && p.sexo ? `${idade()} anos · ${esc(p.sexo)}` : 'faltam nascimento ou sexo (a calculadora e os exames usam)', p.birth_date && p.sexo ? '' : `<a class="admin-btn" href="#/cliente/${clientId}/dados">Completar</a>`)}
      ${li(!!p.nutrition_consult, 'Consultoria liberada no app', p.nutrition_consult ? 'o paciente vê a anamnese e os exames' : 'sem isso a anamnese não aparece para o paciente', p.nutrition_consult ? '' : '<button class="admin-btn primary" data-cj="liberar">Liberar</button>')}
      ${li(!!X.consent, 'Termo LGPD', X.consent ? `aceito em ${br(X.consent.aceito_em)}` : 'o paciente aceita no app antes da anamnese')}
      ${li(!!X.nutri.etapa1, 'Anamnese online', X.nutri.etapa1 ? `respondida em ${br(X.nutri.etapa1.recorded_at)}` : 'ainda não respondida (dá para preencher juntos na etapa 2)')}
      ${li(!!X.labs.length, 'Exames', X.labs.length ? `${X.labs.length} resultados · último em ${br(X.labs[0].data)}` : 'nenhum ainda')}`;
    return `${card('Antes da consulta', 'o que já chegou', `<div class="cj-list">${list}</div>`)}
      ${card('Convite para o paciente', 'mande uns dias antes', `<div class="admin-form"><textarea id="cj-invite" rows="10">${esc(inviteText())}</textarea></div>
        <div class="cs-links"><a class="admin-btn primary" id="cj-invite-wa" target="_blank" rel="noopener">Enviar por WhatsApp</a><button class="admin-btn" data-cj="copy-invite">Copiar</button></div>`)}`;
  }

  // 2 · anamnese
  function triagemHtml() {
    const items = screen({
      idade: idade(), sexo: X.profile.sexo, saude: { medicamentos: X.hints.medicamentos, doencas: X.hints.doencas, cirurgias: X.hints.cirurgias },
      r1: X.nutri.etapa1?.respostas, r2: X.nutri.etapa2?.respostas, checkins: X.checkins, labs: X.labs,
    });
    return screeningHtml(items, esc);
  }

  function resumo1Html() {
    const r = X.nutri.etapa1.respostas;
    return ETAPA1.map(b => {
      const rows = b.fields.filter(f => r[f.label]).map(f => `<div class="cj-fact"><span>${esc(f.short || f.label)}</span><b>${esc(r[f.label])}</b></div>`).join('');
      return rows ? `<div class="cs-an-t">${esc(b.title)}</div><div class="cj-facts">${rows}</div>` : '';
    }).join('');
  }

  function anamneseHtml() {
    const prev = prevOf(), e1 = X.nutri.etapa1, showForm1 = !e1 || ui.edit1;
    const health = [['Doenças', X.hints.doencas], ['Medicamentos', X.hints.medicamentos], ['Cirurgias', X.hints.cirurgias], ['Objetivo', X.hints.goal]]
      .filter(([, v]) => v && String(v).length);
    return `
      ${prev && (prev.acoes || []).length ? card('Retomar o que combinamos', `consulta de ${br(prev.data)}`, `
        <div class="cs-checks">${prev.acoes.map((a, i) => `<label class="cs-check"><input type="checkbox" data-prev="${i}" ${a.feito ? 'checked' : ''}><span>${esc(a.texto)}</span></label>`).join('')}</div>
        <div class="admin-row-sub">Marque o que o paciente cumpriu.</div>`) : ''}
      ${card('Motivo e objetivo', 'nas palavras do paciente', `<div class="admin-form">
        <label>Queixa / motivo da consulta</label><textarea data-f="queixa" rows="2">${esc(cur.queixa)}</textarea>
        <label>Objetivo combinado</label><textarea data-f="objetivo" rows="2" placeholder="Ex.: perder gordura sem perder força até março">${esc(cur.objetivo)}</textarea></div>
        ${health.length ? `<div class="cs-an-t">Da anamnese de treino</div><div class="cj-facts">${health.map(([k, v]) => `<div class="cj-fact"><span>${k}</span><b>${esc(Array.isArray(v) ? v.join(', ') : v)}</b></div>`).join('')}</div>` : ''}`)}
      <div id="cj-triagem">${triagemHtml()}</div>
      ${card('Anamnese online', e1 ? `respondida em ${br(e1.recorded_at)}` : 'não respondida: preencha junto com o paciente', showForm1
        ? `<div class="admin-form" id="cj-na1">${renderBlocks(ETAPA1, 'cj1', e1?.respostas || {}, FORM_CLASSES)}</div>`
        : `${resumo1Html()}<div class="cs-links"><button class="admin-btn" data-cj="edit1">Corrigir respostas</button></div>`)}
      ${card('No consultório', 'digestão, sono, relação com a comida, alergias', `<div class="admin-form" id="cj-na2">${renderBlocks(ETAPA2, 'cj2', X.nutri.etapa2?.respostas || {}, FORM_CLASSES)}</div>`)}`;
  }

  // 3 · exames
  function examesHtml() {
    return `<div id="cj-labs"></div>
      <details class="admin-card cs-step cj-notes"><summary>📝 Pedir exames <small>PDF ou WhatsApp com o preparo</small></summary><div id="cj-req"></div></details>`;
  }

  // 4 · avaliação
  function avaliacaoHtml() {
    const hist = bodyHistory({ bio: X.bio, skin: X.skin, entries: X.entries, consulta: cur, idade: idade(), sexo: X.profile.sexo });
    const rows = [['peso', 'Peso', 'kg'], ['gordura', 'Gordura', '%'], ['massaMagra', 'Massa magra', 'kg'], ['cintura', 'Cintura', 'cm'], ['quadril', 'Quadril', 'cm']]
      .filter(([k]) => hist.some(h => h[k] != null));
    const m = cur.medidas || {}, prev = prevOf();
    const ph = (k) => (prev?.medidas?.[k] ? `anterior ${prev.medidas[k]}` : '');
    const field = (k, label) => `<div><label>${label}</label><input data-m="${k}" inputmode="decimal" value="${esc(m[k])}" placeholder="${esc(ph(k))}"></div>`;
    return `
      ${card('Medidas de hoje', 'entram na ficha do paciente e no cálculo do cardápio', `<div class="admin-form">
        <div class="cs-grid">${field('peso', 'Peso (kg)')}${field('gordura', 'Gordura (%)')}${field('cintura', 'Cintura (cm)')}${field('quadril', 'Quadril (cm)')}</div>
        <div id="cs-diff">${diffHtml()}</div>
        <label>Observação das medidas</label><input data-m="obs" value="${esc(m.obs)}" placeholder="Ex.: jejum, após treino, balança diferente"></div>
        <div class="cs-links"><button class="admin-btn primary" data-cj="medidas">Salvar na ficha</button>
          <a class="admin-btn" href="#/cliente/${clientId}/avaliacao">Bioimpedância, dobras e postural</a></div>`)}
      ${card('Histórico', hist.length ? 'o que vai para o documento' : 'sem medidas ainda', hist.length
        ? `<div class="cj-scroll"><table class="cj-table"><thead><tr><th></th>${hist.map(h => `<th>${br(h.data).slice(0, 5)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, l, u]) => `<tr><td>${l} (${u})</td>${hist.map(h => `<td>${h[k] == null ? '—' : D.brNum(h[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : '<div class="admin-row-sub">Preencha peso e % de gordura acima, ou registre a bioimpedância.</div>')}`;
  }

  const diffHtml = () => {
    const md = D.medidasDiff(cur.medidas, prevOf()?.medidas);
    if (!md.length) return '';
    return `<div class="cs-diff">${md.map(x => `<span>${x.label} <b>${D.brNum(x.value)} ${x.un}</b>${x.delta ? ` <i class="${x.delta > 0 ? 'up' : 'down'}">${x.delta > 0 ? '+' : '−'}${D.brNum(Math.abs(x.delta))}</i>` : ''}</span>`).join('')}</div>`;
  };

  // 5 · cardápio
  function cardapioHtml() {
    return `${cur.objetivo?.trim() ? `<div class="admin-row-sub">🎯 ${esc(cur.objetivo.trim())}</div>` : ''}<div id="cj-rx"></div>`;
  }

  // 6 · entrega
  function conferencia() {
    const out = [];
    const add = (ok, texto, stage) => out.push({ ok, texto, stage });
    add(!!cur.objetivo?.trim(), cur.objetivo?.trim() ? 'Objetivo registrado' : 'Falta o objetivo', 2);
    add(!!X.nutri.etapa1, X.nutri.etapa1 ? 'Anamnese registrada' : 'Sem anamnese: a seção "Sua rotina" não entra', 2);
    add(stageDone(4), stageDone(4) ? 'Avaliação dos últimos 30 dias' : 'Sem peso e % de gordura recentes', 4);
    add(!!X.labs.length, X.labs.length ? `Exames: ${X.labs.length} resultados` : 'Sem exames: a seção não entra', 3);
    const r = rx?.getPlan();
    if (rx && !r) add(false, 'O cardápio não pôde ser montado: falta peso ou % de gordura', 4);
    if (r) {
      add(!r.off.length, r.off.length ? `Cardápio fora da meta em ${r.off.join(' e ')}` : `Cardápio na meta: ${r.plan.meta.kcal} kcal · P ${r.plan.meta.prot} g`, 5);
      if (r.conflicts.length) add(false, `Fora da lista do paciente: ${r.conflicts.join(', ')}`, 5);
    }
    add((cur.acoes || []).some(a => a.texto?.trim()), (cur.acoes || []).some(a => a.texto?.trim()) ? 'Combinados anotados' : 'Sem combinados', null);
    add(!!cur.retorno, cur.retorno ? `Retorno ${br(cur.retorno)}` : 'Sem data de retorno', null);
    return out.map(c => `<div class="cj-li ${c.ok ? 'ok' : 'warn'}"><i>${c.ok ? '✓' : '!'}</i><div><b>${esc(c.texto)}</b></div>${!c.ok && c.stage ? `<button class="admin-btn" data-stage="${c.stage}">Resolver</button>` : ''}</div>`).join('');
  }

  function entregaHtml() {
    const inc = (k, label) => `<label class="cs-check"><input type="checkbox" data-inc="${k}" ${ui.include[k] === false ? '' : 'checked'}><span>${label}</span></label>`;
    return `
      ${card('Combinados', 'o que o paciente leva para casa', `<div class="admin-form">
        <div id="cs-acoes">${acoesHtml()}</div>
        <label>Orientações (uma por linha)</label><textarea data-f="orientacoes" rows="3" placeholder="O que ele precisa lembrar até o retorno">${esc(cur.orientacoes)}</textarea>
        <label>Retorno</label>
        <div class="cs-ret">
          <input type="date" data-f="retorno" value="${esc(cur.retorno || '')}">
          ${[14, 21, 28].map(n => `<button class="admin-btn" data-ret="${n}">+${n} dias</button>`).join('')}
        </div>
        <div class="admin-row-sub" id="cs-ret-lab">${cur.retorno ? esc(fmtDayLong(cur.retorno)) : 'Sem retorno marcado'}</div></div>`)}
      ${card('Por que isso funciona', 'estudos da sua biblioteca que vão no documento', `<div class="admin-form">
        <input id="cs-q" type="search" placeholder="Buscar: proteína, creatina, ApoB…" autocomplete="off" value="${esc(ui.q)}">
        <div id="cs-found">${foundHtml()}</div><div id="cs-cit">${citHtml()}</div></div>`)}
      ${card('Documento da consulta', 'avaliação, exames, meta, cardápio, lista de compras e combinados', `
        <div class="cj-list" id="cj-conf"><div class="admin-row-sub">Montando o cardápio…</div></div>
        <div class="cs-checks cj-inc">${inc('avaliacao', 'Avaliação corporal')}${inc('rotina', 'Sua rotina')}${inc('exames', 'Exames')}${inc('compras', 'Lista de compras')}</div>
        <div class="cs-links">
          <button class="admin-btn primary" data-cj="doc" disabled>📄 Gerar documento (PDF)</button>
          <button class="admin-btn primary" data-cj="deliver" disabled>📲 Entregar no app</button>
        </div>
        <div class="admin-row-sub">${deliveredNow() ? '✅ Já entregue no app. Entregar de novo substitui pela versão atual.' : 'No app o paciente vê o cardápio do dia e baixa este mesmo documento.'} No PDF pelo Safari, desmarque "Imprimir cabeçalhos e rodapés".</div>`, 'cj-doc')}
      ${card('Mensagem de fechamento', 'resumo por WhatsApp; as anotações privadas nunca entram', `<div class="admin-form"><textarea id="cs-text" rows="10">${esc(messageText())}</textarea></div>
        <div class="cs-links">
          <button class="admin-btn" id="cs-regen">Atualizar texto</button>
          <button class="admin-btn" id="cs-copy">Copiar</button>
          <a class="admin-btn" id="cs-wa" target="_blank" rel="noopener">WhatsApp</a>
          <a class="admin-btn" href="#/cliente/${clientId}/nutricao">Ciclo de 12 semanas</a>
        </div>`)}
      <div class="cs-links"><button class="admin-btn primary" id="cs-done">Concluir consulta</button><button class="admin-btn danger" id="cs-discard">Descartar rascunho</button></div>`;
  }

  const messageText = () => D.consultaMessage(cur, { nome: X.profile.full_name, prev: prevOf(), app: deliveredNow() });

  function acoesHtml() {
    const a = cur.acoes || [];
    return `${a.map((x, i) => `<div class="cs-acao"><span>${i + 1}</span><input data-ac="${i}" value="${esc(x.texto)}" placeholder="Ex.: 3 refeições com proteína antes das 14h"><button class="admin-btn" data-ac-del="${i}" aria-label="Remover">✕</button></div>`).join('')}
      ${a.length < 6 ? '<button class="admin-btn" id="cs-ac-add">+ Combinado</button>' : '<div class="admin-row-sub">Máximo de 6 combinados: poucas metas viram hábito.</div>'}`;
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
    if (!c.length) return '<div class="admin-row-sub">Nenhum estudo escolhido.</div>';
    return c.map((x, i) => `<div class="cs-cit"><textarea data-cit="${i}" rows="2">${esc(x.frase)}</textarea><div class="cs-cit-f"><small>${esc(x.ref)}</small><button class="admin-btn" data-cit-del="${i}">Tirar</button></div></div>`).join('');
  }

  // ----- componentes reaproveitados dentro da etapa -----
  async function mountStage() {
    const box = document.createElement('div');
    const my = seq;
    const goalText = cur?.objetivo || cur?.queixa || '';
    if (!cur) return syncInvite();
    if (ui.stage === 1) syncInvite();
    if (ui.stage === 3) {
      main.querySelector('#cj-labs').appendChild(box);
      mountLabs(box, { clientId, idade: idade(), sexo: X.profile.sexo, mode: 'admin' });
      mountLabRequest(main.querySelector('#cj-req'), { nome: X.profile.full_name, phone: X.profile.phone });
    }
    if (ui.stage === 5) {
      main.querySelector('#cj-rx').appendChild(box);
      try { await renderPrescription(box, clientId, { embedded: true, goalText }); }
      catch (e) { console.error(e); box.innerHTML = '<div class="admin-empty">Erro ao montar o cardápio.</div>'; }
    }
    if (ui.stage === 6) {
      syncWa();
      try {
        const ctl = await renderPrescription(box, clientId, { embedded: true, goalText }); // fora da tela
        if (my !== seq) return;
        rx = ctl;
      } catch (e) { console.error(e); }
      paintConferencia();
    }
  }
  function paintConferencia() {
    const el = main.querySelector('#cj-conf'); if (!el) return;
    el.innerHTML = conferencia();
    const ready = !!rx?.getPlan();
    main.querySelectorAll('[data-cj="doc"], [data-cj="deliver"]').forEach(b => { b.disabled = !ready; });
  }

  // ----- documento -----
  function planForDoc() {
    const r = rx?.getPlan();
    if (!r) return null;
    const plan = r.plan;
    plan.retorno = cur.retorno || plan.retorno;
    const documento = buildDocumento({
      profile: X.profile, idade: idade(), consulta: cur, etapa1: X.nutri.etapa1, etapa2: X.nutri.etapa2,
      labs: X.labs, bio: X.bio, skin: X.skin, entries: X.entries, include: ui.include,
    });
    plan.orientacoes = [...new Set([...plan.orientacoes, ...documento.orientacoes])];
    documento.orientacoes = [];
    documento.retorno = plan.retorno;
    return { plan, documento, conflicts: r.conflicts, off: r.off };
  }

  function openDocument() {
    const p = planForDoc();
    if (!p) return toast('Falta peso ou % de gordura para montar o cardápio');
    const w = window.open('', '_blank');
    if (!w) return toast('O navegador bloqueou a janela. Libere pop-ups para este site.');
    w.document.write(consultaDocHtml(p.documento, p.plan, `${location.origin}/app/icons/icon-512.png`));
    w.document.close();
    w.onload = () => setTimeout(() => w.print(), 600);
  }

  async function deliver(btn) {
    const p = planForDoc();
    if (!p) return toast('Falta peso ou % de gordura para montar o cardápio');
    const warns = [p.conflicts.length && `há alimento fora da lista do paciente (${p.conflicts.join(', ')})`, p.off.length && `o cardápio está fora da meta em ${p.off.join(' e ')}`].filter(Boolean);
    if (warns.length && !confirm(`Atenção: ${warns.join(' e ')}. Entregar mesmo assim?`)) return;
    btn.disabled = true;
    const { error } = await supabase.from('nutrition_plans').insert({ client_id: clientId, plan: { ...p.plan, documento: p.documento } });
    if (error) { console.error(error); btn.disabled = false; return toast('Não consegui entregar. Confira a internet.'); }
    const shown = await showDietToClient(clientId);
    const m = p.plan.meta;
    try { await saveTarget(clientId, { calories: m.kcal, protein_g: m.prot, carb_g: m.carb, fat_g: m.gord }); }
    catch (e) { console.error(e); }
    X.plan = { created_at: new Date().toISOString() };
    btn.disabled = false;
    paintStepper(); paintConferencia();
    const ta = main.querySelector('#cs-text');
    if (ta) { ta.value = messageText(); syncWa(); }
    toast(shown ? '✅ Entregue no app. O paciente já vê o cardápio e o documento.' : 'Cardápio salvo, mas não liberou no app. Marque "Mostrar a dieta" na aba Dieta no app.');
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
  const syncWa = () => { const a = main.querySelector('#cs-wa'), ta = main.querySelector('#cs-text'); if (a && ta) a.href = waLink(X.profile.phone, ta.value); };
  const syncInvite = () => { const a = main.querySelector('#cj-invite-wa'), ta = main.querySelector('#cj-invite'); if (a && ta) a.href = waLink(X.profile.phone, ta.value); };

  function bind() {
    main.querySelector('.cs-snap')?.addEventListener('toggle', (e) => { ui.snapOpen = e.target.open; });
    main.querySelector('#cs-new')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await D.createConsulta(clientId); ui.stage = X.nutri.etapa1 ? 2 : 1; sessionStorage.setItem(stageKey, String(ui.stage)); await refresh(); }
      catch (er) { console.error(er); e.target.disabled = false; toast('Erro ao iniciar'); }
    });
  }

  // Tudo por delegação: os campos das etapas são recriados a cada troca.
  main.addEventListener('click', onClick);
  main.addEventListener('input', onInput);
  main.addEventListener('change', onChange);

  function onInput(e) {
    const t = e.target;
    if (t.closest(EMBEDDED)) return;
    if (t.id === 'cj-invite') return syncInvite();
    if (!cur) return;
    if (t.closest('#cj-na1')) return queueAnamnese(1);
    if (t.closest('#cj-na2')) return queueAnamnese(2);
    if (t.id === 'cs-q') { ui.q = t.value; main.querySelector('#cs-found').innerHTML = foundHtml(); return; }
    if (t.id === 'cs-text') return syncWa();
    if (t.dataset.f) {
      cur[t.dataset.f] = t.type === 'date' ? (t.value || null) : t.value;
      if (t.dataset.f === 'retorno') main.querySelector('#cs-ret-lab').textContent = cur.retorno ? fmtDayLong(cur.retorno) : 'Sem retorno marcado';
      return queueSave();
    }
    if (t.dataset.m) {
      cur.medidas = { ...(cur.medidas || {}), [t.dataset.m]: t.value };
      if (t.dataset.m !== 'obs') medDirty = true;
      main.querySelector('#cs-diff').innerHTML = diffHtml();
      return queueSave();
    }
    if (t.dataset.ac != null) { cur.acoes[+t.dataset.ac].texto = t.value; return queueSave(); }
    if (t.dataset.cit != null) { cur.citacoes[+t.dataset.cit].frase = t.value; return queueSave(); }
  }

  function onChange(e) {
    const t = e.target;
    if (t.closest(EMBEDDED)) return;
    if (t.dataset.inc) ui.include[t.dataset.inc] = t.checked;
    else if (t.tagName === 'SELECT' && t.closest('#cj-na1')) queueAnamnese(1);
    else if (t.tagName === 'SELECT' && t.closest('#cj-na2')) queueAnamnese(2);
    else if (t.closest('.cj-doc')) paintConferencia();
    else if (cur && ui.stage === 6 && (t.dataset.f || t.dataset.ac != null)) paintConferencia();
  }

  async function onClick(e) {
    const t = e.target;
    if (t.closest(EMBEDDED)) return;
    const st = t.closest('[data-stage]');
    if (st && cur) return goStage(+st.dataset.stage);

    const act = t.closest('[data-cj]')?.dataset.cj;
    if (act === 'liberar') {
      const { error } = await supabase.from('profiles').update({ nutrition_consult: true }).eq('id', clientId);
      if (error) { console.error(error); return toast('Erro ao liberar'); }
      X.profile.nutrition_consult = true; paint(); return toast('Consultoria liberada no app');
    }
    if (act === 'copy-invite') return copy(main.querySelector('#cj-invite').value, 'Convite copiado');
    if (act === 'edit1') { await flushAnamnese(); ui.edit1 = true; return paint(); }
    if (act === 'medidas') {
      medDirty = true;
      await flush();
      const ok = await saveMedidas();
      if (ok) { await refresh(); return toast('Medidas salvas na ficha'); }
      return toast('Preencha ao menos uma medida');
    }
    if (act === 'doc') return openDocument();
    if (act === 'deliver') return deliver(t.closest('button'));

    // marcar combinados da consulta anterior
    const pv = t.closest('[data-prev]');
    if (pv && cur) {
      const prev = prevOf(); if (!prev) return;
      prev.acoes[+pv.dataset.prev].feito = pv.checked;
      try { await D.saveConsulta(prev); toast('Salvo'); } catch (er) { console.error(er); toast('Erro ao salvar'); pv.checked = !pv.checked; }
      return;
    }
    if (cur) {
      if (t.closest('#cs-ac-add')) { cur.acoes.push({ texto: '', feito: false }); main.querySelector('#cs-acoes').innerHTML = acoesHtml(); main.querySelector(`[data-ac="${cur.acoes.length - 1}"]`)?.focus(); return queueSave(); }
      const del = t.closest('[data-ac-del]');
      if (del) { cur.acoes.splice(+del.dataset.acDel, 1); main.querySelector('#cs-acoes').innerHTML = acoesHtml(); paintConferencia(); return queueSave(); }
      const add = t.closest('[data-add-cit]');
      if (add) {
        const f = X.fontes.find(x => x.id === add.dataset.addCit);
        cur.citacoes.push({ id: f.id, frase: f.frase || f.titulo, ref: `${f.autores} ${f.ano || ''}${f.revista ? ', ' + f.revista : ''}`.trim() });
        main.querySelector('#cs-cit').innerHTML = citHtml(); main.querySelector('#cs-found').innerHTML = foundHtml(); return queueSave();
      }
      const cd = t.closest('[data-cit-del]');
      if (cd) { cur.citacoes.splice(+cd.dataset.citDel, 1); main.querySelector('#cs-cit').innerHTML = citHtml(); main.querySelector('#cs-found').innerHTML = foundHtml(); return queueSave(); }
      const rt = t.closest('[data-ret]');
      if (rt) { cur.retorno = addDays(cur.data, +rt.dataset.ret); main.querySelector('[data-f="retorno"]').value = cur.retorno; main.querySelector('#cs-ret-lab').textContent = fmtDayLong(cur.retorno); paintConferencia(); return queueSave(); }
      if (t.closest('#cs-regen')) { main.querySelector('#cs-text').value = messageText(); syncWa(); return toast('Texto atualizado'); }
      if (t.closest('#cs-copy')) return copy(main.querySelector('#cs-text').value, 'Resumo copiado');
      if (t.closest('#cs-discard')) {
        if (!confirm('Descartar este rascunho? O que foi digitado nesta consulta será apagado. A anamnese, os exames e as medidas já salvos na ficha continuam.')) return;
        try { clearTimeout(saveTimer); await D.deleteConsulta(cur.id); ui.stage = 1; sessionStorage.removeItem(stageKey); await refresh(); toast('Rascunho descartado'); } catch (er) { console.error(er); toast('Erro ao descartar'); }
        return;
      }
      if (t.closest('#cs-done')) return conclude();
    }
    // histórico
    const hist = t.closest('[data-hid]');
    if (hist) {
      const c = X.consultas.find(x => x.id === hist.dataset.hid);
      const h = t.closest('[data-h]')?.dataset.h;
      if (!h && t.closest('[data-toggle]')) { ui.expanded.has(c.id) ? ui.expanded.delete(c.id) : ui.expanded.add(c.id); await settle(); return paint(); }
      if (h === 'copy') { const list = doneList(); return copy(D.consultaMessage(c, { nome: X.profile.full_name, prev: list[list.indexOf(c) + 1] || null }), 'Resumo copiado'); }
      if (h === 'reopen') {
        if (cur) return toast('Termine ou descarte o rascunho aberto antes.');
        try { c.status = 'rascunho'; c.concluida_at = null; await D.saveConsulta(c); ui.stage = 6; await refresh(); toast('Consulta reaberta'); } catch (er) { console.error(er); toast('Erro ao reabrir'); }
        return;
      }
      if (h === 'del') {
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
    if (!deliveredNow()) falta.push('a entrega do plano no app');
    if (falta.length && !confirm(`Ainda falta ${falta.join(', ')}. Concluir mesmo assim?`)) return;
    await settle();
    cur.acoes = (cur.acoes || []).filter(a => a.texto.trim());
    cur.status = 'concluida'; cur.concluida_at = new Date().toISOString();
    try { await D.saveConsulta(cur); ui.expanded.add(cur.id); ui.stage = 1; sessionStorage.removeItem(stageKey); await refresh(); toast('Consulta concluída'); window.scrollTo(0, 0); }
    catch (er) { console.error(er); cur.status = 'rascunho'; toast('Erro ao concluir'); }
  }

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }

  paint();
}
