// Protocolo de acompanhamento da carnívora / base animal, por paciente, no painel.
import { supabase } from '../../../app/js/supabaseClient.js';
import { waLink, addDays, fromIso, fmtDay } from '../../../app/js/lib/agenda.js';
import { fetchAnamneseHints } from '../../../app/js/lib/nutrition.js';
import { fetchNutritionAnamneses } from '../../../app/js/lib/nutritionAnamnese.js';
import { fetchCheckins } from '../../../app/js/lib/checkin.js';
import { fetchLabs, statusOf, refText, LAB_BY_CODE } from '../../../app/js/lib/labs.js';
import { fetchDiary } from '../../../app/js/lib/diario.js';
import { fetchEntries } from '../../../app/js/lib/progress.js';
import { screen, screeningHtml } from '../../../app/js/lib/screening.js';
import { loadFontes } from '../lib/radarData.js';
import * as D from '../lib/consultaData.js';
import { diaryStats, weightSeries, f1, CONCERN } from '../lib/metabolicMap.js';
import * as P from '../lib/protocoloCarnivora.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const br = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const MIGRATION_MSG = `<div class="admin-card"><b>Falta rodar a migração 0056 no Supabase.</b><div class="admin-row-sub" style="margin-top:6px">Abra o SQL Editor, cole o arquivo <code>supabase/migrations/0056_protocolo_carnivora.sql</code> e rode.</div></div>`;
const STATUS = { feito: ['ok', 'feito'], agora: ['atencao', 'agora'], atrasado: ['encaminhar', 'atrasado'], depois: ['info', 'depois'], sem: ['info', 'sem data'] };
const NIVEL = { encaminhar: ['encaminhar', 'Encaminhar'], atencao: ['atencao', 'Atenção'], info: ['info', 'Observação'] };

const ADAPT = [
  ['O que costuma acontecer', 'A queda rápida de peso no início é, em boa parte, água e glicogênio. Dor de cabeça, cansaço, tontura, câimbra e irritação são comuns na primeira ou segunda semana e costumam estar ligados à perda de água e sal. Em geral passam em dias a poucas semanas.'],
  ['Como cobrir na prática', 'Sal à vontade na comida, água ao longo do dia e caldo de carne se vier dor de cabeça ou cansaço. Comer proteína e gordura suficientes: passar fome piora tudo. Em quem tem hipertensão, doença renal ou usa diurético, o ajuste de sal é com o médico.'],
  ['Intestino', 'Pode mudar (preso ou solto). Acompanhar no diário; se travar por mais de uma semana, ajustar.'],
  ['Treino', 'Força e rendimento em esforço intenso podem cair nas primeiras semanas. Manter as cargas de referência, observar e não mexer no programa nas semanas 1 e 2.'],
];
const NUTR = [
  ['Iodo', 'Sal iodado no dia a dia (sal grosso e sal rosa costumam não ter iodo), frutos do mar e ovos.'],
  ['Cálcio', 'Queijos e iogurte natural, se tolerar; sardinha em lata com espinha.'],
  ['Vitamina D', 'Sol e peixes gordos (sardinha, salmão); conferir no exame antes de pensar em suplemento.'],
  ['Magnésio', 'É o mais difícil só com alimento animal. Ver câimbras no check-in; suplemento só com exame e orientação.'],
  ['Vitamina C', 'A carne fresca tem pouca. Sinais de alerta: gengiva sangrando, manchas roxas fáceis, cicatrização lenta.'],
  ['Folato e vitamina A', 'Uma porção de fígado por semana cobre bem. Sem exagero: o fígado tem muita vitamina A.'],
  ['Fibra', 'Fica perto de zero na estrita. Acompanhar o intestino; na adaptada, o que entrar de vegetal ajuda.'],
];

export async function renderCarnivora(main, clientId) {
  main.innerHTML = '<div class="admin-empty">Carregando o protocolo…</div>';
  let X, S;
  try {
    const [{ data: profile }, hints, nutri, checkins, labs, diary, entries, bioRes, row, fontes] = await Promise.all([
      supabase.from('profiles').select('full_name, phone, birth_date, sexo').eq('id', clientId).single(),
      fetchAnamneseHints(clientId), fetchNutritionAnamneses(clientId), fetchCheckins(clientId, 12), fetchLabs(clientId), fetchDiary(clientId, 200), fetchEntries(clientId),
      supabase.from('bioimpedance_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: true }),
      P.loadProtocolo(clientId), loadFontes().catch(() => []),
    ]);
    X = { profile: profile || {}, hints, nutri, checkins, labs: labs || [], diary: diary || [], entries: entries || [], bio: bioRes.data || [], fontes };
    S = { exists: !!row, inicio: row?.inicio || null, linha: row?.linha || 'adaptada', dados: { checks: {}, triagem: {}, regra_doce: '', nota: '', decisao: null, ...(row?.dados || {}) } };
  } catch (e) {
    console.error(e);
    main.innerHTML = P.isMissingProtocolo(e) ? MIGRATION_MSG : '<div class="admin-empty">Erro ao carregar o protocolo.</div>';
    return;
  }
  const idade = X.profile.birth_date ? Math.floor((Date.now() - new Date(X.profile.birth_date + 'T00:00:00')) / 31557600000) : null;
  const sexo = X.profile.sexo || null;
  const ui = { rules: true };
  let timer = null;

  const toast = (t) => { const el = main.querySelector('#cv-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2400); };
  const setSaved = (t) => { const el = main.querySelector('#cv-saved'); if (el) el.textContent = t; };
  const queueSave = () => { if (!S.exists) return; setSaved('Salvando…'); clearTimeout(timer); timer = setTimeout(flush, 800); };
  async function flush() {
    clearTimeout(timer); timer = null;
    try { await P.saveProtocolo(clientId, { inicio: S.inicio, linha: S.linha, dados: S.dados }); setSaved('Salvo ✓'); } catch (e) { console.error(e); setSaved('Erro ao salvar — confira a internet'); }
  }

  // ---------- cálculos ----------
  const calc = () => {
    const c = { inicio: S.inicio, checks: S.dados.checks, labs: X.labs, bio: X.bio, diary: X.diary };
    const semana = P.weekOf(S.inicio);
    const states = P.STEPS.map(st => P.stepState(st, c));
    const d14 = diaryStats(X.diary, 14);
    const rules = P.safetyRules({ labs: X.labs, idade, sexo, hints: X.hints, d14, semana });
    const elig = P.eligibility({ hints: X.hints, sexo, idade });
    const tri = S.dados.triagem || {};
    const pend = [
      ...elig.filter(e => e.nivel === 'encaminhar' && !tri.medico).map(e => `${e.titulo}: precisa de liberação médica`),
      ...P.TRIAGEM_MANUAL.filter(([k]) => !tri[k]).map(([, t]) => t),
    ];
    return { semana, states, d14, rules, elig, pend };
  };

  // ---------- HTML ----------
  const pill = (map, k) => `<span class="mm-pill s-${map[k][0]}">${map[k][1]}</span>`;

  function topHtml(C) {
    const st = !S.exists ? 'Ainda não iniciado' : S.inicio ? `Semana ${Math.max(C.semana, 0)} de 24${C.semana < 0 ? ' (começa em ' + br(S.inicio) + ')' : ''}` : 'Sem data de início';
    const feitos = C.states.reduce((s, x) => s + x.done, 0), total = C.states.reduce((s, x) => s + x.total, 0);
    return `<div class="admin-card cv-top">
      <div class="cv-top-h"><div><div class="cv-week">${esc(st)}</div><small>${S.exists ? `${feitos} de ${total} itens do protocolo · ${C.pend.length ? `${C.pend.length} pendência(s) na triagem` : 'triagem completa'}` : 'Configure a data e a linha para abrir o protocolo'}</small></div><span id="cv-saved" class="cs-saved">${S.exists ? 'Salvo ✓' : ''}</span></div>
      <div class="cv-cfg admin-form">
        <div><label>Semana 0 (início)</label><input type="date" id="cv-inicio" value="${esc(S.inicio || '')}"></div>
        <div><label>Linha</label><select id="cv-linha"><option value="adaptada" ${S.linha === 'adaptada' ? 'selected' : ''}>Base animal adaptada (até ~100 g de carboidrato)</option><option value="estrita" ${S.linha === 'estrita' ? 'selected' : ''}>Carnívora estrita (até ~20 g)</option></select></div>
      </div>
      <div class="cs-links">
        ${S.exists ? '' : '<button class="admin-btn primary" id="cv-open">Abrir o protocolo</button>'}
        ${S.exists ? '<button class="admin-btn primary" id="cv-send">Levar para a consulta</button><button class="admin-btn" id="cv-copy">Copiar resumo</button>' : ''}
        <a class="admin-btn" href="#/cliente/${clientId}/mapa">Mapa metabólico</a>
        <a class="admin-btn" href="#/cliente/${clientId}/exames">Exames</a>
        ${S.exists ? '<button class="admin-btn danger" id="cv-del">Apagar protocolo</button>' : ''}
      </div></div>`;
  }

  function triagemHtml(C) {
    const tri = S.dados.triagem || {};
    const items = screen({ idade, sexo, saude: { medicamentos: X.hints.medicamentos, doencas: X.hints.doencas, cirurgias: X.hints.cirurgias }, r1: X.nutri.etapa1?.respostas, r2: X.nutri.etapa2?.respostas, checkins: X.checkins, labs: X.labs });
    return `<div class="admin-card cv-sec"><div class="admin-section-title" style="margin-top:0">Antes de começar</div>
      ${C.elig.length ? C.elig.map(e => `<div class="rx-screen-item ${e.nivel === 'info' ? 'atencao' : e.nivel}"><b>${e.nivel === 'encaminhar' ? '⛔ Liberação médica' : e.nivel === 'atencao' ? '⚠️ Atenção' : 'ℹ️ Nota'} · ${esc(e.titulo)}</b><span>${esc(e.motivo)}</span></div>`).join('')
        : '<div class="admin-row-sub">✅ Nada na anamnese e nos medicamentos que impeça ou exija liberação. Confira com o paciente mesmo assim.</div>'}
      <div class="cs-checks" style="margin-top:12px">${P.TRIAGEM_MANUAL.map(([k, t]) => `<label class="cs-check"><input type="checkbox" data-tri="${k}" ${tri[k] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
      <details class="cv-more"><summary>Triagem geral do paciente (inclui SCOFF)</summary>${screeningHtml(items, esc)}</details>
    </div>`;
  }

  function stepsHtml(C) {
    if (!S.exists) return '';
    return `<div class="admin-section-title">Linha do tempo</div>` + C.states.map(st => `<div class="admin-card cv-step s-${STATUS[st.status][0]}">
      <div class="cv-step-h"><div><b>${st.titulo}</b> <small>${esc(st.sub)}${st.due ? ` · ${fmtDay(st.due)}` : ''}</small></div><div class="cv-step-r"><small>${st.done}/${st.total}</small>${pill(STATUS, st.status)}</div></div>
      ${st.items.map(i => `<label class="cs-check"><input type="checkbox" data-chk="${i.id}" ${i.done ? 'checked' : ''} ${i.byAuto ? 'disabled' : ''}><span>${esc(i.texto)}${i.byAuto ? ` <i class="cv-auto">automático, ${br(i.done)}</i>` : i.done && !i.auto ? ` <i class="cv-auto">${br(i.done)}</i>` : ''}</span></label>`).join('')}
    </div>`).join('') + '<div class="admin-row-sub">Toda semana: check-in semanal e peso em jejum, 1 vez por semana, olhando a média de 4 semanas. Itens com a marca "automático" se confirmam sozinhos quando o exame, a bioimpedância ou o diário aparecem na janela da semana.</div>';
  }

  const fmtVal = (r) => `${f1(Number(r.valor))} ${esc(r.unidade || LAB_BY_CODE[r.analito]?.unidade || '')}`.trim();
  // cor da variação: só marca como piora/melhora quando o exame tem um lado que preocupa
  const dirCls = (code, d) => {
    const c = CONCERN[code];
    if (!d || !c || c === 'ambos') return '';
    return (c === 'alto') === (d > 0) ? 'up' : 'down';
  };
  function examsHtml(C) {
    if (!S.exists) return '';
    const cmp = P.compareLabs(X.labs, S.inicio, { idade, sexo });
    const cell = (r) => r ? `<b>${fmtVal(r)}</b><small>${br(r.data)}${P.labFlag(r) ? ` · <span class="cv-flag">${statusOf(r).texto}</span>` : ''}</small>` : '<span class="cv-none">—</span>';
    const rows = cmp.rows.map(r => {
      const d = r.base && r.atual ? Math.round((Number(r.atual.valor) - Number(r.base.valor)) * 100) / 100 : null;
      return `<tr><td>${esc(r.nome)}<small>${esc(P.PAINEL_WHY[r.code])}</small></td><td>${r.semBase && r.atual ? '<span class="cv-none">sem linha de base</span>' : cell(r.base)}</td><td>${cell(r.atual)}</td><td class="cv-d">${d == null ? '' : `<i class="${dirCls(r.code, d)}">${d > 0 ? '+' : d < 0 ? '−' : ''}${f1(Math.abs(d))}</i>`}</td></tr>`;
    });
    const semBase = cmp.rows.filter(r => r.semBase && r.atual);
    const tfgRow = cmp.tfg.base != null || cmp.tfg.atual != null ? `<tr><td>Filtração renal (TFG)<small>Calculada da creatinina (CKD-EPI 2021).</small></td><td>${cmp.tfg.base != null ? `<b>${cmp.tfg.base}</b><small>mL/min</small>` : '<span class="cv-none">—</span>'}</td><td>${cmp.tfg.atual != null ? `<b>${cmp.tfg.atual}</b><small>mL/min</small>` : '<span class="cv-none">—</span>'}</td><td></td></tr>` : '';
    return `<div class="admin-section-title">Exames: semana 0 × atual</div>
      <div class="admin-card cv-sec">
        <div class="admin-row-sub">Mesmo laboratório e mesmo preparo nas semanas 0, 12 e 24 (jejum de 8 a 12 h, sem treino pesado na véspera). A linha de base é o último exame até 14 dias depois da semana 0.</div>
        <div class="cv-scroll"><table class="cv-table"><thead><tr><th>Exame</th><th>Semana 0</th><th>Atual</th><th>Variação</th></tr></thead><tbody>${rows.join('')}${tfgRow}</tbody></table></div>
        ${semBase.length ? `<div class="admin-row-sub" style="margin-top:8px">${semBase.length} exame(s) só têm resultado depois da janela da semana 0: se existir um exame antigo, de antes da carnívora, lance na ficha com a data original.</div>` : ''}
        <div class="cs-links"><a class="admin-btn primary" href="#/cliente/${clientId}/exames">Pedir ou lançar exames</a></div>
      </div>`;
  }

  const nearest = (pts, target, max) => { const c = pts.filter(p => Math.abs((fromIso(p.date) - fromIso(target)) / 86400000) <= max).sort((a, b) => Math.abs(fromIso(a.date) - fromIso(target)) - Math.abs(fromIso(b.date) - fromIso(target))); return c[0] || null; };
  function bodyHtml(C) {
    if (!S.exists || !S.inicio) return '';
    const wt = weightSeries({ bio: X.bio, entries: X.entries, diary: X.diary });
    const bf = [...X.bio.filter(b => b.percentual_gordura).map(b => ({ date: String(b.recorded_at).slice(0, 10), value: Number(b.percentual_gordura) })), ...X.entries.filter(e => e.body_fat_pct).map(e => ({ date: String(e.recorded_at).slice(0, 10), value: Number(e.body_fat_pct) }))].sort((a, b) => (a.date < b.date ? -1 : 1));
    const wa = X.entries.filter(e => e.measurements?.cintura).map(e => ({ date: String(e.recorded_at).slice(0, 10), value: Number(String(e.measurements.cintura).replace(',', '.')) })).filter(p => p.value > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
    const line = (label, pts, unit, lowerIsBetter) => {
      const b = nearest(pts, S.inicio, 21), a = pts[pts.length - 1];
      if (!a) return '';
      const same = b && b.date === a.date;
      const d = b && !same ? Math.round((a.value - b.value) * 10) / 10 : null;
      return `<div class="cv-kv"><b>${label}</b><span>${b ? `${f1(b.value)} ${unit} <small>${br(b.date)}</small>` : '<i>sem registro na semana 0</i>'}</span><span>${same ? '<i>só um registro</i>' : `${f1(a.value)} ${unit} <small>${br(a.date)}</small>`}</span><span class="cv-d">${d == null ? '' : `<i class="${(d < 0) === lowerIsBetter ? 'down' : 'up'}">${d > 0 ? '+' : '−'}${f1(Math.abs(d))}</i>`}</span></div>`;
    };
    const first = diaryStats(X.diary, 14, addDays(S.inicio, 13)), last = C.d14;
    const hasCmp = C.semana >= 4 && first.n >= 5 && last.n >= 5;
    const sg = (label, k, unit = '/5') => `<div class="cv-kv"><b>${label}</b><span>${hasCmp && first[k] != null ? `${f1(Math.round(first[k] * 10) / 10)} ${unit}` : '<i>—</i>'}</span><span>${last[k] != null && last.n >= 5 ? `${f1(Math.round(last[k] * 10) / 10)} ${unit}` : '<i>—</i>'}</span><span></span></div>`;
    return `<div class="admin-section-title">Corpo e sinais</div>
      <div class="admin-card cv-sec"><div class="cv-kv head"><b></b><span>Semana 0</span><span>Atual</span><span></span></div>
        ${line('Peso', wt, 'kg', true)}${line('Gordura corporal', bf, '%', true)}${line('Cintura', wa, 'cm', true)}
        ${last.n >= 5 ? `<div class="cv-kv head" style="margin-top:12px"><b>Diário</b><span>${hasCmp ? 'Semanas 1–2' : ''}</span><span>Últimos 14 dias</span><span></span></div>${sg('Sono', 'sono_h', 'h')}${sg('Energia', 'energia')}${sg('Fome', 'fome')}${sg('Força percebida', 'forca')}${sg('Disposição no treino', 'disposicao')}<div class="cv-kv"><b>Intestino preso</b><span>${hasCmp ? `${first.presos} de ${first.n} dias` : ''}</span><span>${last.presos} de ${last.n} dias</span><span></span></div><div class="cv-kv"><b>Base animal</b><span></span><span>${last.baseReg ? `${last.base80} de ${last.baseReg} dias a 80% ou mais` : '—'}</span><span></span></div>` : '<div class="admin-row-sub" style="margin-top:10px">Poucos registros do diário nos últimos 14 dias para comparar sono, energia, fome e força.</div>'}
      </div>`;
  }

  function rulesHtml(C) {
    const flagged = C.rules.filter(r => r.nivel !== 'info');
    return `<div class="admin-section-title">Regras de segurança</div>
      <div class="admin-card cv-sec">
        ${C.rules.length ? C.rules.map(r => `<div class="rx-screen-item ${r.nivel === 'info' ? 'atencao' : r.nivel}"><b>${r.nivel === 'encaminhar' ? '⛔' : r.nivel === 'atencao' ? '⚠️' : 'ℹ️'} ${esc(r.titulo)}</b><span>${esc(r.motivo)} → <b>${esc(r.acao)}</b></span></div>`).join('') : ''}
        ${flagged.length ? '' : '<div class="admin-row-sub">✅ Nenhuma regra de segurança acionada com o que está registrado.</div>'}
        <div class="admin-row-sub" style="margin-top:10px">Acionou uma regra: pare de ajustar sozinho e leve ao médico antes de seguir. Remédio nunca é mudado nem parado sem o médico, mesmo com exames melhores.</div>
      </div>`;
  }

  function guideHtml() {
    return `<div class="admin-section-title">Adaptação e nutrientes</div>
      <details class="admin-card cv-sec" open><summary class="cv-sum">As primeiras semanas</summary>${ADAPT.map(([a, b]) => `<div class="cv-kv1"><b>${esc(a)}</b><p>${esc(b)}</p></div>`).join('')}</details>
      <details class="admin-card cv-sec"><summary class="cv-sum">Nutrientes que pedem atenção</summary><div class="cv-grid">${NUTR.map(([a, b]) => `<div class="cv-n"><b>${esc(a)}</b><p>${esc(b)}</p></div>`).join('')}</div><div class="admin-row-sub">A revisão de escopo de 2026 apontou risco de falta de vitaminas C e D, cálcio, magnésio, iodo e fibra, e aumento de LDL.</div></details>`;
  }

  function decisionHtml() {
    if (!S.exists) return '';
    const d = S.dados.decisao || {};
    return `<div class="admin-section-title">Decisão</div>
      <div class="admin-card cv-sec admin-form">
        <p class="cv-crit"><b>Manter</b> se gordura e cintura melhoraram ou estabilizaram, a força nas cargas de referência está igual ou maior, energia, sono e intestino estão bons e nenhuma regra de segurança foi acionada.</p>
        <p class="cv-crit"><b>Ajustar</b> se o corpo melhorou mas algum exame piorou. O primeiro ajuste é na gordura do prato (mais ovos, peixe e cortes magros; menos manteiga, bacon e gordura saturada), depois considerar fruta e algum vegetal. Repetir lipídios e ApoB 8 a 12 semanas depois.</p>
        <p class="cv-crit"><b>Sair</b> se uma regra de segurança foi acionada e não melhorou com o ajuste, ou se a qualidade de vida caiu (fome, sono, intestino, humor).</p>
        <label>Decisão</label>
        <select id="cv-dec"><option value="">Ainda não decidida</option>${[['manter', 'Manter'], ['ajustar', 'Ajustar'], ['sair', 'Sair']].map(([v, t]) => `<option value="${v}" ${d.valor === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <label>Justificativa, com os números</label><textarea id="cv-dec-nota" rows="3">${esc(d.nota || '')}</textarea>
        ${d.em ? `<div class="admin-row-sub">Registrada em ${br(d.em)}</div>` : ''}
      </div>`;
  }

  function msgHtml(C) {
    if (!S.exists) return '';
    return `<div class="admin-section-title">Mensagem para o paciente</div>
      <div class="admin-card cv-sec admin-form">
        <label>Regra do doce e exceções combinadas</label><input id="cv-doce" value="${esc(S.dados.regra_doce || '')}" placeholder="Ex.: até 3 vezes por semana, sempre depois do almoço">
        <label>Notas do protocolo (privadas)</label><textarea id="cv-nota" rows="2">${esc(S.dados.nota || '')}</textarea>
        <textarea id="cv-text" rows="14">${esc(P.patientMessage({ nome: X.profile.full_name, inicio: S.inicio, linha: S.linha, states: C.states, regraDoce: S.dados.regra_doce }))}</textarea>
        <div class="cs-links"><button class="admin-btn" id="cv-regen">Atualizar texto</button><button class="admin-btn" id="cv-copymsg">Copiar</button><a class="admin-btn" id="cv-wa" target="_blank" rel="noopener">WhatsApp</a></div>
      </div>`;
  }

  function evidHtml() {
    const hits = X.fontes.filter(f => ['Carnívora', 'LDL e ApoB'].includes(f.tema)).sort((a, b) => (a.tema === 'Carnívora' ? -1 : 1) - (b.tema === 'Carnívora' ? -1 : 1) || (a.nivel === 'alta' ? -1 : 1) - (b.nivel === 'alta' ? -1 : 1)).slice(0, 4);
    return `<div class="admin-section-title">O que a evidência diz hoje</div><div class="admin-card cv-sec">
      <div class="admin-row-sub" style="margin-bottom:8px">A literatura sobre carnívora é de baixo nível (relatos e inquéritos); o benefício de longo prazo não está estabelecido. O protocolo existe para medir, não para prometer.</div>
      ${hits.map(f => `<div class="mm-ev"><span class="rd-badge n-${esc(f.nivel)}">${esc(f.nivel)}</span> <small>${esc(f.autores)} ${esc(f.ano || '')}</small><div>${esc(f.frase || f.titulo)}</div></div>`).join('') || '<div class="admin-row-sub">Biblioteca indisponível.</div>'}
    </div>`;
  }

  function page() {
    const C = calc();
    return `<div class="admin-header"><div class="admin-title">${esc(X.profile.full_name || '')} · Protocolo carnívora</div><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      ${topHtml(C)}${triagemHtml(C)}
      <div id="cv-body">${bodyParts(C)}</div>
      <div class="pc-toast" id="cv-toast"></div>`;
  }
  const bodyParts = (C) => `${stepsHtml(C)}${examsHtml(C)}${bodyHtml(C)}${rulesHtml(C)}${guideHtml()}${decisionHtml()}${msgHtml(C)}${evidHtml()}`;

  function paint() {
    const y = window.scrollY, C = calc();
    main.innerHTML = page();
    syncWa();
    window.scrollTo(0, y);
  }
  // atualiza só o que depende de marcações (linha do tempo, topo, mensagem)
  function repaintDynamic() {
    const C = calc();
    const top = main.querySelector('.cv-top'); if (top) top.outerHTML = topHtml(C);
    main.querySelector('#cv-body').innerHTML = bodyParts(C);
    syncWa();
  }
  const syncWa = () => { const a = main.querySelector('#cv-wa'), t = main.querySelector('#cv-text'); if (a && t) a.href = waLink(X.profile.phone, t.value); };
  const regen = () => { const C = calc(), t = main.querySelector('#cv-text'); if (t) { t.value = P.patientMessage({ nome: X.profile.full_name, inicio: S.inicio, linha: S.linha, states: C.states, regraDoce: S.dados.regra_doce }); syncWa(); } };

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }
  const dateLabel = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const notesText = () => { const C = calc(); return P.summaryNotes({ semana: C.semana, inicio: S.inicio, linha: S.linha, states: C.states, rules: C.rules, pend: C.pend, dateLabel: dateLabel() }); };

  async function sendToConsulta() {
    const marker = `── Protocolo carnívora (${dateLabel()}) ──`;
    try {
      const list = await D.loadConsultas(clientId);
      let draft = list.find(c => c.status === 'rascunho');
      if (draft && (draft.notas || '').includes(marker)) { toast('O resumo de hoje já está nas notas da consulta'); return; }
      if (!draft) draft = await D.createConsulta(clientId);
      draft.notas = draft.notas ? `${draft.notas.trimEnd()}\n\n${notesText()}` : notesText();
      await D.saveConsulta(draft);
      location.hash = `#/cliente/${clientId}/consulta`;
    } catch (e) { console.error(e); toast(D.isMissingConsultas(e) ? 'Falta rodar a migração 0055 (consultas)' : 'Não consegui enviar para a consulta'); }
  }

  // ---------- eventos ----------
  main.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('#cv-open')) {
      S.inicio = main.querySelector('#cv-inicio').value || P.todayIso(); S.linha = main.querySelector('#cv-linha').value;
      try { await P.saveProtocolo(clientId, { inicio: S.inicio, linha: S.linha, dados: S.dados }); S.exists = true; paint(); toast('Protocolo aberto'); } catch (er) { console.error(er); toast(P.isMissingProtocolo(er) ? 'Falta rodar a migração 0056' : 'Erro ao abrir'); }
      return;
    }
    if (t.closest('#cv-send')) return sendToConsulta();
    if (t.closest('#cv-copy')) return copy(notesText(), 'Resumo copiado');
    if (t.closest('#cv-regen')) { regen(); return toast('Texto atualizado'); }
    if (t.closest('#cv-copymsg')) return copy(main.querySelector('#cv-text').value, 'Mensagem copiada');
    if (t.closest('#cv-del')) {
      if (!confirm('Apagar o protocolo deste paciente? As marcações e a decisão serão perdidas. Exames, diário e consultas não são afetados.')) return;
      try { await P.deleteProtocolo(clientId); S.exists = false; S.inicio = null; S.dados = { checks: {}, triagem: {}, regra_doce: '', nota: '', decisao: null }; paint(); toast('Protocolo apagado'); } catch (er) { console.error(er); toast('Erro ao apagar'); }
    }
  });
  main.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'cv-inicio') { S.inicio = t.value || null; if (S.exists) { queueSave(); repaintDynamic(); } return; }
    if (t.id === 'cv-linha') { S.linha = t.value; if (S.exists) { queueSave(); regen(); } return; }
    const chk = t.closest('[data-chk]');
    if (chk) { if (chk.checked) S.dados.checks[chk.dataset.chk] = P.todayIso(); else delete S.dados.checks[chk.dataset.chk]; queueSave(); repaintDynamic(); return; }
    const tri = t.closest('[data-tri]');
    if (tri) { S.dados.triagem[tri.dataset.tri] = tri.checked; queueSave(); const C = calc(); main.querySelector('.cv-top').outerHTML = topHtml(C); return; }
    if (t.id === 'cv-dec') { const v = t.value; S.dados.decisao = v ? { ...(S.dados.decisao || {}), valor: v, em: S.dados.decisao?.valor === v && S.dados.decisao?.em ? S.dados.decisao.em : P.todayIso() } : null; queueSave(); return; }
  });
  main.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'cv-doce') { S.dados.regra_doce = t.value; queueSave(); }
    else if (t.id === 'cv-nota') { S.dados.nota = t.value; queueSave(); }
    else if (t.id === 'cv-dec-nota') { S.dados.decisao = { ...(S.dados.decisao || {}), nota: t.value }; queueSave(); }
    else if (t.id === 'cv-text') syncWa();
  });

  paint();
}
