import { supabase } from '../../../app/js/supabaseClient.js';
import { showDietToClient } from '../../../app/js/lib/diet.js';
import {
  fetchBodyComposition, fetchAnamneseHints, calculateTargetSuggestion, bmrRange,
} from '../../../app/js/lib/nutrition.js';
import { fetchNutritionAnamneses } from '../../../app/js/lib/nutritionAnamnese.js';
import {
  loadTaco, registerCustomFoods, mergeModels, DEFAULT_SLOTS, excludedFoods, guessGoal, mealTargets, autoSelectModels,
  buildMeal, substitutionOptions, statusOf, foodName,
  LINHAS, modelsForLinha, applyLinha, slotsForLinha, animalChecks,
} from '../../../app/js/lib/prescription.js';
import { measureText, planToWhatsApp, planPrintHtml } from '../../../app/js/lib/planDoc.js';
import { SUPPLEMENTS, EVIDENCE_LABEL, defaultDose, supplementAlerts } from '../../../app/js/lib/supplements.js';
import { screen, screeningHtml } from '../../../app/js/lib/screening.js';
import { fetchCheckins } from '../../../app/js/lib/checkin.js';
import { fetchConsent } from '../../../app/js/lib/consent.js';
import { fetchLabs, latestByCode, labHealthText } from '../../../app/js/lib/labs.js';

const ACTIVITY = [['sedentario', 'Sedentário'], ['leve', 'Leve (1-3x/sem)'], ['moderado', 'Moderado (3-5x/sem)'], ['intenso', 'Intenso (5-7x/sem)']];
const GOALS = [['emagrecimento', 'Emagrecimento'], ['manutencao', 'Manutenção'], ['ganho_de_massa', 'Ganho de massa']];
const ROLE_LABEL = { P: 'proteína', C: 'carbo', G: 'gordura', L: 'livre', X: 'porção fixa' };
const STATUS_LABEL = { ok: '✅ ok', passou: '⚠️ passou', faltou: '⚠️ faltou' };

// opts (usado pela Consulta): embedded esconde cabeçalho, roteiro e botões de
// entrega; goalText é o objetivo digitado na consulta. Devolve { getPlan }.
export async function renderPrescription(main, clientId, opts = {}) {
  main.innerHTML = `<div class="admin-empty">Carregando a prescrição...</div>`;
  main.closest('.admin-shell')?.classList.add('wide');

  const [{ data: profile }, bodyComp, hints, anam, taco, { data: customRows }, { data: modelRows }, recentCheckins, consent, labs] = await Promise.all([
    supabase.from('profiles').select('full_name, birth_date, sexo, phone').eq('id', clientId).single(),
    fetchBodyComposition(clientId),
    fetchAnamneseHints(clientId),
    fetchNutritionAnamneses(clientId),
    loadTaco(),
    supabase.from('custom_foods').select('*'),
    supabase.from('meal_models').select('*'),
    fetchCheckins(clientId, 6).catch(() => []),
    fetchConsent(clientId),
    fetchLabs(clientId).then(r => r || []),
  ]).then(r => r);
  registerCustomFoods(taco, customRows);
  const triagem = screen({
    idade: profile?.birth_date ? age(profile.birth_date) : null, sexo: profile?.sexo,
    saude: { medicamentos: hints.medicamentos, doencas: hints.doencas, cirurgias: hints.cirurgias },
    r1: anam.etapa1?.respostas, r2: anam.etapa2?.respostas, checkins: recentCheckins, labs,
  });
  const models = mergeModels(modelRows);
  const excluded = excludedFoods(anam.etapa1, taco, models, anam.etapa2);
  const draftKey = `prescricao-rascunho-${clientId}`;

  const fresh = () => ({
    weightKg: bodyComp.weightKg ?? '',
    bodyFatPct: bodyComp.bodyFatPct ?? '',
    activity: 'moderado',
    goal: guessGoal(opts.goalText || hints.goal),
    hormoneUse: !!hints.hormoneUse,
    plantCredit: 50,
    linha: 'padrao',
    carbMax: '',
    slots: DEFAULT_SLOTS.map(s => ({ ...s })),
    models: null,
    edits: {},
    supps: {},
    ...deliveryDefaults(bodyComp.weightKg),
  });
  let st;
  try { st = JSON.parse(localStorage.getItem(draftKey)) || fresh(); } catch { st = fresh(); }
  st = { ...deliveryDefaults(st.weightKg), supps: {}, linha: 'padrao', carbMax: '', ...st };
  // Medida nova registrada depois do rascunho (na consulta, na avaliação ou
  // pelo aluno) entra no cálculo; ajustes feitos à mão valem até lá.
  const bodyStamp = `${bodyComp.weightKg}|${bodyComp.bodyFatPct}`;
  if (st.bodyStamp !== bodyStamp) {
    if (bodyComp.weightKg) { st.weightKg = bodyComp.weightKg; st.agua = deliveryDefaults(bodyComp.weightKg).agua; }
    if (bodyComp.bodyFatPct) st.bodyFatPct = bodyComp.bodyFatPct;
    st.bodyStamp = bodyStamp;
  }
  if (st.retorno && st.retorno < localISO()) st.retorno = deliveryDefaults(st.weightKg).retorno;
  // Mudou o que o paciente não come (anamnese ou alergia): troca as refeições
  // que ficaram com alimento proibido, quando existe outra opção limpa.
  const exclStamp = [...excluded].map(String).sort().join(',');
  if (st.exclStamp !== exclStamp) {
    const dirty = code => models.find(m => m.code === code)?.items.some(([id]) => excluded.has(id));
    if (st.models) {
      const auto = autoSelectModels(st.slots, excluded, modelsForLinha(models, st.linha).length ? modelsForLinha(models, st.linha) : models);
      st.models = st.models.map((code, i) => {
        if (!dirty(code) || dirty(auto[i])) return code;
        if (st.edits) delete st.edits[i];
        return auto[i];
      });
    }
    st.exclStamp = exclStamp;
  }
  const healthText = [hints.medicamentos, hints.doencas, anam.etapa2?.respostas?.['Diagnóstico de transtorno alimentar'], anam.etapa2?.respostas?.['Alergias ou intolerâncias'], anam.etapa1?.respostas?.['Restrição por escolha'], labHealthText(latestByCode(labs), { idade: profile?.birth_date ? age(profile.birth_date) : null, sexo: profile?.sexo })].filter(x => x && !/^(nenhum|nenhuma|não|nao|-)$/i.test(String(x).trim())).join(' · ');

  function save() {
    try { localStorage.setItem(draftKey, JSON.stringify(st)); } catch { /* rascunho é só conveniência */ }
  }

  function compute() {
    const w = Number(st.weightKg), bf = Number(st.bodyFatPct);
    if (!w || !bf) return null;
    const base = calculateTargetSuggestion({ weightKg: w, bodyFatPct: bf, activityLevel: st.activity, goal: st.goal, hormoneUse: st.hormoneUse });
    const target = applyLinha(base, st.linha, st.carbMax === '' ? null : st.carbMax);
    const mts = mealTargets(target, st.slots);
    const pool = modelsForLinha(models, st.linha);
    // distância da refeição montada até a meta (calorias pesam mais)
    const off = (got, goal) => (goal ? Math.abs(got - goal) / goal : 0);
    const score = (model, i) => {
      const { tot } = buildMeal(model, mts[i], taco, excluded, {}, { plantCredit: st.plantCredit / 100 });
      return off(tot.kcal, mts[i].kcal) * 2 + off(tot.prot, mts[i].prot) * 1.5 + off(tot.gord, mts[i].gord) * 0.5;
    };
    if (!st.models || st.models.length !== st.slots.length) st.models = autoSelectModels(st.slots, excluded, pool.length ? pool : models, score);
    const chosen = st.slots.map((s, i) => (s.ativo ? models.find(m => m.code === st.models[i]) || models.find(m => m.tipo === s.tipo) : null));
    const meals = buildDay(chosen, target, mts, st.edits);
    const day = sumMeals(meals);
    let mealsB = null;
    if (st.opcaoB) {
      // o segundo cardápio evita repetir os modelos do primeiro e os dele mesmo
      const usedB = new Set();
      const chosenB = st.slots.map((s, i) => {
        if (!s.ativo) return null;
        const cands = candidatesB(i);
        const rank = m => score(m, i) + (st.models.includes(m.code) ? 0.15 : 0) + (usedB.has(m.code) ? 0.5 : 0);
        const model = cands.find(m => m.code === st.modelsB?.[i])
          || cands.filter(m => m.code !== st.models[i]).sort((x, y) => rank(x) - rank(y))[0] || chosen[i];
        usedB.add(model.code);
        return model;
      });
      mealsB = buildDay(chosenB, target, mts, {});
    }
    return { target, mts, meals, day, mealsB };
  }

  // Monta o dia. Cada refeição bate a própria meta, mas porções fixas e a
  // proteína vegetal costumam somar acima do total: a diferença do dia é
  // redistribuída em carboidrato e gordura. A calibração ignora os gramas
  // digitados à mão, para um ajuste numa refeição não mexer nas outras.
  function buildDay(chosen, target, mts, edits) {
    const build = (goals, withGrams) => chosen.map((model, i) => {
      if (!model) return null;
      const e = edits[i] || {};
      return { model, ...buildMeal(model, goals[i], taco, excluded, withGrams ? e : { swaps: e.swaps }, { plantCredit: st.plantCredit / 100 }) };
    });
    const totalGoal = mts.reduce((a, m) => a + m.kcal, 0) || 1;
    let goals = mts;
    for (let k = 0; k < 4; k++) {
      const gap = sumMeals(build(goals, false)).kcal - target.calories;
      if (Math.abs(gap) <= target.calories * 0.03) break;
      goals = goals.map((g, i) => {
        const share = mts[i].kcal / totalGoal;
        return { ...g, carb: Math.max(0, g.carb - gap * share * 0.7 / 4), gord: Math.max(0, g.gord - gap * share * 0.3 / 9) };
      });
    }
    return build(goals, true);
  }

  function sumMeals(meals) {
    return meals.filter(Boolean).reduce((a, m) => ({
      kcal: a.kcal + m.tot.kcal, prot: a.prot + m.tot.prot, carb: a.carb + m.tot.carb, gord: a.gord + m.tot.gord,
    }), { kcal: 0, prot: 0, carb: 0, gord: 0 });
  }

  // Modelos possíveis para o segundo cardápio daquela refeição.
  function candidatesB(i) {
    const pool = modelsForLinha(models, st.linha);
    const same = (pool.length ? pool : models).filter(m => m.tipo === st.slots[i].tipo);
    const clean = same.filter(m => !m.items.some(([id]) => excluded.has(id)));
    return clean.length ? clean : same;
  }

  // Alimentos que continuam no cardápio apesar de estarem fora da lista do
  // paciente (não havia troca possível no mesmo grupo).
  function conflictsOf(c) {
    const names = [...c.meals, ...(c.mealsB || [])].filter(Boolean)
      .flatMap(m => m.items.filter(it => (it.g > 0 || it.livre) && excluded.has(it.id)).map(it => it.nome));
    return [...new Set(names)];
  }

  function render() {
    const y = window.scrollY;
    const c = compute();
    const conflicts = c ? conflictsOf(c) : [];
    main.innerHTML = `
      ${opts.embedded ? '' : `<div class="admin-header">
        <div class="admin-title">${esc(profile?.full_name || '')} · Prescrição</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><a href="#/cliente/${clientId}/consulta" class="admin-btn primary">Consulta e documento</a><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      </div>
      ${renderAme()}`}
      ${screeningHtml(triagem, esc)}
      <div class="rx-grid">
        ${renderClientCard()}
        ${renderTargetCard(c)}
      </div>
      ${renderDistribution(c)}
      ${c ? renderDayBar(c) : ''}
      ${c && st.linha !== 'padrao' ? renderAnimalCard(c) : ''}
      ${c ? c.meals.map((m, i) => (m ? renderMeal(i, m, c.mts[i]) : '')).join('') : ''}
      ${c ? renderSupplements() : ''}
      ${c ? renderDelivery(c) : ''}
      ${conflicts.length ? `<div class="rx-alert">⚠️ Ainda no cardápio, mas fora da lista do paciente: <b>${esc(conflicts.join(', '))}</b>. Troque na coluna "Trocar por" ou escolha outra refeição.</div>` : ''}
      <div class="admin-card rx-actions">
        <button class="admin-btn" id="rx-reset">↺ Remontar automaticamente</button>
        ${opts.embedded ? '' : `<button class="admin-btn primary" id="rx-pdf" ${c ? '' : 'disabled'}>📄 Gerar PDF</button>
        <button class="admin-btn primary" id="rx-send" ${c ? '' : 'disabled'}>📲 Enviar para o app</button>
        <button class="admin-btn primary" id="rx-wa" ${c ? '' : 'disabled'}>💬 WhatsApp</button>`}
        <span class="admin-row-sub">Rascunho salvo automaticamente neste navegador.</span>
        <div class="admin-msg" id="rx-msg"></div>
      </div>
    `;
    window.scrollTo(0, y);
  }

  // Roteiro da consulta pelo Protocolo A.M.E.: organização estratégica,
  // coleta de dados e condução do plano. Itens com "auto" se marcam sozinhos
  // a partir do que já está registrado.
  function renderAme() {
    const recent = bodyComp.recordedAt && (Date.now() - new Date(String(bodyComp.recordedAt).slice(0, 10) + 'T00:00:00')) / 86400000 <= 30;
    const auto = {
      termo: !!consent, etapa1: !!anam.etapa1, etapa2: !!anam.etapa2,
      triagem: triagem.every(t => t.nivel !== 'encaminhar'), medidas: !!recent,
      exames: !!labs[0] && (Date.now() - new Date(labs[0].data + 'T00:00:00')) / 86400000 <= 180,
    };
    const blocks = [
      ['Antes · organização', '10 min', [
        ['termo', 'Termo LGPD aceito no app'], ['etapa1', 'Etapa 1 da anamnese respondida pelo aluno'],
        ['revisar', 'Li a etapa 1, o recordatório de 24 h e os últimos check-ins'], ['exames', 'Exames de sangue dos últimos 6 meses registrados'], ['triagem', 'Triagem sem encaminhamento pendente'],
      ]],
      ['0–5 min · abertura', '5 min', [
        ['objetivo', 'Objetivo nas palavras do aluno e prazo que ele imagina'], ['expect', 'Combinei como funciona: plano hoje, check-in semanal, retorno mensal'],
      ]],
      ['5–25 min · coleta (anamnese)', '20 min', [
        ['etapa2', 'Etapa 2 preenchida no painel (saúde, relação com a comida, SCOFF, ciclo)'], ['rotina', 'Rotina real: horários, trabalho, treino, quem cozinha, orçamento'],
      ]],
      ['25–40 min · coleta (medidas)', '15 min', [
        ['medidas', 'Bioimpedância ou dobras dos últimos 30 dias (condições do protocolo conferidas)'], ['fotos', 'Fotos e circunferências, se combinado'],
      ]],
      ['40–55 min · condução do plano', '15 min', [
        ['meta', 'Meta calórica e de proteína explicadas em linguagem simples'], ['montar', 'Refeições montadas com ele: preferências, trocas e o que não come'],
        ['supps', 'Suplementos: só o que tem indicação, com dose e horário'],
      ]],
      ['55–60 min · combinados', '5 min', [
        ['agua', 'Água, data do retorno e check-in semanal combinados'], ['app', 'Mostrei o plano no app e o botão "Comi esta refeição"'],
      ]],
      ['Depois · entrega no mesmo dia', '', [
        ['entrega', 'Plano enviado para o app + PDF + WhatsApp'], ['ciclo', 'Ciclo de 12 semanas iniciado na aba Nutrição'],
      ]],
    ];
    st.ame = st.ame || {};
    const all = blocks.flatMap(b => b[2]);
    const isDone = k => (k in auto ? auto[k] : !!st.ame[k]);
    const done = all.filter(([k]) => isDone(k)).length;
    return `
      <details class="admin-card ame" ${done < all.length ? 'open' : ''}>
        <summary class="admin-section-title" style="margin-top:0;cursor:pointer;">🧭 Roteiro da consulta · Protocolo A.M.E. <span class="admin-row-sub" style="text-transform:none;font-family:Inter,sans-serif;">· ${done} de ${all.length}</span></summary>
        <div class="ame-grid">${blocks.map(([t, min, items]) => `
          <div class="ame-block"><div class="ame-head"><b>${t}</b>${min ? `<span>${min}</span>` : ''}</div>
            ${items.map(([k, label]) => `<label class="ame-item ${isDone(k) ? 'done' : ''}"><input type="checkbox" data-ame="${k}" ${isDone(k) ? 'checked' : ''} ${k in auto ? 'disabled' : ''}> <span>${label}${k in auto ? ' <em>auto</em>' : ''}</span></label>`).join('')}
          </div>`).join('')}
        </div>
      </details>`;
  }

  function renderAnimalCard(c) {
    const checks = animalChecks(c.meals, latestByCode(labs));
    const icon = ok => (ok === true ? '✅' : ok === false ? '⚠️' : 'ℹ️');
    return `
      <div class="admin-card">
        <div class="admin-section-title" style="margin-top:0;">🥩 ${esc(LINHAS[st.linha].nome)} · pontos de atenção</div>
        <div class="admin-row-sub" style="margin-bottom:8px;">Carboidrato limitado a ${c.target.carb_g} g/dia; a gordura completa as calorias. Modelos com código AN${st.linha === 'carnivora' ? ' e sem carboidrato' : ''}.</div>
        ${checks.map(k => `<div class="rx-fact"><span>${icon(k.ok)} ${esc(k.titulo)}</span><b style="font-weight:500;">${esc(k.texto)}</b></div>`).join('')}
      </div>`;
  }

  function renderSupplements() {
    const chosen = SUPPLEMENTS.filter(x => st.supps[x.id]?.on).length;
    return `
      <div class="admin-card">
        <div class="admin-section-title" style="margin-top:0;">Suplementação <span class="admin-row-sub" style="text-transform:none;font-family:Inter,sans-serif;">· do seu Guia de Bolso · ${chosen} selecionado(s)</span></div>
        ${healthText ? `<div class="admin-row-sub" style="margin-bottom:8px;">Lido da anamnese para os alertas: ${esc(healthText)}</div>` : '<div class="admin-row-sub" style="margin-bottom:8px;">Sem medicamentos ou doenças registrados na anamnese.</div>'}
        <div class="rx-scroll"><table class="rx-table rx-supps">
          <thead><tr><th></th><th>Suplemento</th><th>Dose</th><th>Quando</th></tr></thead>
          <tbody>${SUPPLEMENTS.map(x => {
            const cur = st.supps[x.id] || {};
            const alerts = supplementAlerts(x, healthText);
            return `
              <tr class="${cur.on ? '' : 'off'}">
                <td><input type="checkbox" data-supp="${x.id}" data-sf="on" ${cur.on ? 'checked' : ''}></td>
                <td><div class="rx-food">${esc(x.nome)}</div><span class="rx-evid ${x.evidencia}">${EVIDENCE_LABEL[x.evidencia]}</span>
                  ${alerts.map(a => `<div class="rx-supp-alert">⚠️ ${esc(a)}</div>`).join('')}
                  <div class="admin-row-sub">${esc(x.cuidado)}</div></td>
                <td><input class="rx-in wide" data-supp="${x.id}" data-sf="dose" value="${esc(cur.dose ?? defaultDose(x, st.weightKg))}"></td>
                <td><input class="rx-in wide" data-supp="${x.id}" data-sf="horario" value="${esc(cur.horario ?? x.horario)}"></td>
              </tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  function renderDelivery(c) {
    const b = c.mealsB ? sumMeals(c.mealsB) : null;
    return `
      <div class="admin-card admin-form">
        <div class="admin-section-title" style="margin-top:0;">Segundo cardápio</div>
        <label class="rx-check rx-b-check"><input type="checkbox" data-k="opcaoB" ${st.opcaoB ? 'checked' : ''}> Incluir uma variação (mesmas metas, outros pratos)</label>
        ${c.mealsB ? `${c.mealsB.map((m, i) => (m ? `<div class="rx-b"><span>${esc(st.slots[i].nome)}</span><select data-modelb="${i}">${candidatesB(i).map(x => `<option value="${x.code}" ${x.code === m.model.code ? 'selected' : ''}>${x.code} · ${esc(x.nome)}</option>`).join('')}</select><small>${Math.round(m.tot.kcal)} kcal · P ${Math.round(m.tot.prot)}</small></div>` : '')).join('')}
          <div class="admin-row-sub">Total da variação: ${Math.round(b.kcal)} kcal · P ${Math.round(b.prot)} g (meta ${c.target.calories} kcal · P ${c.target.protein_g} g).</div>` : ''}
      </div>
      <div class="admin-card admin-form">
        <div class="admin-section-title" style="margin-top:0;">Entrega</div>
        <div class="field-row">
          <div><label>Água (L por dia)</label><input type="number" step="0.1" data-k="agua" value="${esc(st.agua)}"></div>
          ${opts.embedded ? '' : `<div><label>Próximo retorno</label><input type="date" data-k="retorno" value="${esc(st.retorno)}"></div>`}
        </div>
        <label>Orientações (uma por linha)</label>
        <textarea data-k="orient" rows="4">${esc(st.orient)}</textarea>
        <label>Assinatura no PDF</label>
        <input type="text" data-k="assinatura" value="${esc(st.assinatura)}">
      </div>
    `;
  }

  // Fotografia do plano: tudo o que o PDF, o app e o WhatsApp precisam,
  // sem depender de recalcular depois.
  function buildPlan(c) {
    const MEAL_TYPE = { cafe: 'cafe', almoco: 'almoco', jantar: 'jantar' };
    const toRefeicoes = meals => meals.map((m, i) => {
      if (!m) return null;
      const s = st.slots[i];
      const itens = m.items.filter(it => it.livre || it.g > 0);
      const trocas = itens.filter(it => !it.livre).map(it => {
        const opcoes = substitutionOptions(it, taco, excluded).slice(0, 3).map(o => {
          const f = taco.get(o.id);
          return { id: o.id, nome: o.nome, g: o.g, kcal: (f.kcal || 0) * o.g / 100, prot: f.prot * o.g / 100, carb: f.carb * o.g / 100, gord: f.gord * o.g / 100 };
        });
        return opcoes.length ? { item: itens.indexOf(it), de: `${it.nome} ${it.g} g`, opcoes } : null;
      }).filter(Boolean);
      return {
        key: s.key, nome: s.nome, hora: s.hora, mealType: MEAL_TYPE[s.key] || 'lanche',
        kcal: m.tot.kcal, prot: m.tot.prot, carb: m.tot.carb, gord: m.tot.gord,
        itens: itens.map(it => ({ id: it.id, nome: it.nome, g: it.g, livre: it.livre, qtd: unitQty(it), medida: it.livre ? '' : measureFor(it), kcal: it.kcal, prot: it.prot, carb: it.carb, gord: it.gord })),
        trocas,
      };
    }).filter(Boolean);
    const refeicoes = toRefeicoes(c.meals);
    const w = Number(st.weightKg) || 1;
    return {
      versao: 1,
      entregue_em: localISO(),
      cliente: { nome: profile?.full_name || '', peso: Number(st.weightKg) || null, objetivo: st.goal },
      linha: st.linha || 'padrao',
      meta: { kcal: Math.round(c.day.kcal), prot: Math.round(c.day.prot), carb: Math.round(c.day.carb), gord: Math.round(c.day.gord) },
      alvo: { kcal: c.target.calories, prot: c.target.protein_g, carb: c.target.carb_g, gord: c.target.fat_g },
      agua_l: Number(st.agua) || null,
      retorno: st.retorno || null,
      orientacoes: String(st.orient || '').split('\n').map(x => x.trim()).filter(Boolean),
      profissional: st.assinatura,
      suplementos: SUPPLEMENTS.filter(x => st.supps[x.id]?.on).map(x => ({
        id: x.id, nome: x.nome, evidencia: x.evidencia,
        dose: st.supps[x.id].dose ?? defaultDose(x, st.weightKg), horario: st.supps[x.id].horario ?? x.horario, cuidado: x.cuidado,
      })),
      refeicoes,
      ...(c.mealsB ? { refeicoes_b: toRefeicoes(c.mealsB) } : {}),
      calculo: {
        basal: c.target.bmr, atividade: (ACTIVITY.find(a => a[0] === st.activity)?.[1] || '').replace(/ \(.*/, ''), objetivo: st.goal,
        gordura: Number(st.bodyFatPct) || null, protKg: Math.round(c.target.protein_g / w * 10) / 10,
      },
    };
  }

  // Alimento próprio com unidade: receita aparece só em porções; os demais
  // ganham a medida caseira cadastrada.
  function unitQty(it) {
    const f = it.food;
    if (!f?.soUnidade || !f.unidadeG) return null;
    const n = Math.round(it.g / f.unidadeG * 2) / 2;
    return `${String(n).replace('.', ',')} ${f.unidadeNome || 'porção'}`;
  }
  function measureFor(it) {
    const f = it.food;
    if (f?.custom) {
      if (f.soUnidade || !f.unidadeG) return '';
      const n = Math.round(it.g / f.unidadeG * 2) / 2;
      return n > 0 ? `≈ ${String(n).replace('.', ',')} ${f.unidadeNome || ''}`.trim() : '';
    }
    return measureText(it.id, it.g);
  }

  function renderClientCard() {
    const r1 = anam.etapa1?.respostas || {};
    const r2 = anam.etapa2?.respostas || {};
    const chips = [
      profile?.sexo && `Sexo: ${profile.sexo}`,
      profile?.birth_date && `Idade: ${age(profile.birth_date)} anos`,
      bodyComp.weightKg && `${bodyComp.weightKg} kg · ${bodyComp.bodyFatPct}% gordura (${bodyComp.source}, ${fmtDate(bodyComp.recordedAt)})`,
    ].filter(Boolean);
    const facts = [
      ['Objetivo (anamnese)', hints.goal],
      ['Restrição', r1['Restrição por escolha']],
      ['Não come', r1['Alimentos que não come de jeito nenhum']],
      ['Adora', r1['Alimentos que você adora']],
      ['Treino', r1['Horário do treino']],
      ['Alergias', r2['Alergias ou intolerâncias']],
      ['Intestino', r2['Frequência do intestino']],
      ['Come por emoção', r2['Come por ansiedade ou emoção']],
      ['Suplementos', r2['Suplementos em uso (qual, dose, quem indicou)']],
    ].filter(([, v]) => v && v !== 'Nenhuma');
    const excl = [...excluded].map(id => foodName(taco.get(id)));
    return `
      <div class="admin-card">
        <div class="admin-section-title" style="margin-top:0;">Cliente</div>
        <div class="rx-chips">${chips.map(x => `<span>${esc(x)}</span>`).join('') || '<span>Sem avaliação registrada</span>'}</div>
        ${facts.map(([k, v]) => `<div class="rx-fact"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
        ${excl.length ? `<div class="rx-alert">Fora do cardápio: ${esc(excl.join(', '))}</div>` : ''}
        ${!anam.etapa1 ? '<div class="admin-row-sub" style="margin-top:8px;">Anamnese nutricional (etapa 1) ainda não respondida.</div>' : ''}
      </div>
    `;
  }

  function renderTargetCard(c) {
    const t = c?.target;
    const r = t ? bmrRange(t.bmr) : null;
    const w = Number(st.weightKg) || 1;
    return `
      <div class="admin-card admin-form">
        <div class="admin-section-title" style="margin-top:0;">Meta</div>
        <div class="field-row">
          <div><label>Peso (kg)</label><input type="number" step="0.1" data-k="weightKg" value="${esc(st.weightKg)}"></div>
          <div><label>% gordura</label><input type="number" step="0.1" data-k="bodyFatPct" value="${esc(st.bodyFatPct)}"></div>
          <div><label>Atividade</label><select data-k="activity">${ACTIVITY.map(([k, l]) => `<option value="${k}" ${k === st.activity ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div><label>Objetivo</label><select data-k="goal">${GOALS.map(([k, l]) => `<option value="${k}" ${k === st.goal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
        <div class="field-row">
          <label class="rx-check"><input type="checkbox" data-k="hormoneUse" ${st.hormoneUse ? 'checked' : ''}> Usa hormônios (2,75 g/kg)</label>
          <div><label>Proteína vegetal conta (%)</label><input type="number" step="10" min="0" max="100" data-k="plantCredit" value="${esc(st.plantCredit)}"></div>
        </div>
        <div class="field-row">
          <div><label>Linha</label><select data-k="linha">${Object.entries(LINHAS).map(([k, l]) => `<option value="${k}" ${k === st.linha ? 'selected' : ''}>${l.nome}</option>`).join('')}</select></div>
          ${st.linha !== 'padrao' ? `<div><label>Carboidrato máx. (g/dia)</label><input type="number" step="10" min="0" data-k="carbMax" value="${esc(st.carbMax)}" placeholder="${LINHAS[st.linha].carbMax}"></div>` : ''}
        </div>
        ${t ? `
          <div class="rx-target">
            <div><span>Basal estimado</span><b>~${t.bmr}</b><small>${r.low}–${r.high} kcal</small></div>
            <div><span>Meta</span><b>${t.calories}</b><small>kcal/dia</small></div>
            <div><span>Proteína</span><b>${t.protein_g} g</b><small>${(t.protein_g / w).toFixed(1)} g/kg</small></div>
            <div><span>Carbo</span><b>${t.carb_g} g</b><small>${(t.carb_g / w).toFixed(1)} g/kg</small></div>
            <div><span>Gordura</span><b>${t.fat_g} g</b><small>${(t.fat_g / w).toFixed(1)} g/kg</small></div>
          </div>` : '<div class="admin-msg error">Preencha peso e % de gordura para calcular.</div>'}
      </div>
    `;
  }

  function renderDistribution(c) {
    const sumK = st.slots.filter(s => s.ativo).reduce((a, s) => a + Number(s.pctKcal || 0), 0);
    const sumP = st.slots.filter(s => s.ativo).reduce((a, s) => a + Number(s.pctProt || 0), 0);
    return `
      <div class="admin-card">
        <div class="admin-section-title" style="margin-top:0;">Refeições e divisão</div>
        <div class="rx-scroll"><table class="rx-table">
          <thead><tr><th></th><th>Refeição</th><th>Horário</th><th>% kcal</th><th>% prot</th><th>kcal</th><th>P</th><th>C</th><th>G</th></tr></thead>
          <tbody>${st.slots.map((s, i) => `
            <tr class="${s.ativo ? '' : 'off'}">
              <td><input type="checkbox" data-slot="${i}" data-f="ativo" ${s.ativo ? 'checked' : ''}></td>
              <td>${esc(s.nome)}</td>
              <td><input class="rx-in" type="time" data-slot="${i}" data-f="hora" value="${esc(s.hora)}"></td>
              <td><input class="rx-in sm" type="number" data-slot="${i}" data-f="pctKcal" value="${esc(s.pctKcal)}"></td>
              <td><input class="rx-in sm" type="number" data-slot="${i}" data-f="pctProt" value="${esc(s.pctProt)}"></td>
              <td>${c ? c.mts[i].kcal : '—'}</td><td>${c ? c.mts[i].prot : '—'}</td><td>${c ? c.mts[i].carb : '—'}</td><td>${c ? c.mts[i].gord : '—'}</td>
            </tr>`).join('')}
          </tbody>
        </table></div>
        <div class="admin-row-sub" style="margin-top:8px;">${sumK === 100 && sumP === 100 ? '✅ As porcentagens somam 100%.' : `⚠️ As porcentagens precisam somar 100% (calorias: ${sumK}% · proteína: ${sumP}%).`}</div>
      </div>
    `;
  }

  function renderDayBar(c) {
    const t = c.target, d = c.day;
    const cell = (label, plan, goal, tol) => {
      const s = statusOf(plan, goal, tol);
      return `<div class="rx-day-cell ${s}"><span>${label}</span><b>${Math.round(plan)}</b><small>de ${Math.round(goal)} · ${STATUS_LABEL[s] || ''}</small></div>`;
    };
    return `
      <div class="rx-daybar">
        ${cell('kcal do dia', d.kcal, t.calories, 0.05)}
        ${cell('Proteína (g)', d.prot, t.protein_g, 0.10)}
        ${cell('Carbo (g)', d.carb, t.carb_g, 0.10)}
        ${cell('Gordura (g)', d.gord, t.fat_g, 0.15)}
      </div>
    `;
  }

  function renderMeal(i, m, mt) {
    const s = st.slots[i];
    const status = statusOf(m.tot.kcal, mt.kcal, 0.10);
    const pool = modelsForLinha(models, st.linha);
    const opts = (pool.some(x => x.tipo === s.tipo) ? pool : models).filter(x => x.tipo === s.tipo);
    if (!opts.includes(m.model)) opts.unshift(m.model);
    return `
      <div class="admin-card rx-meal">
        <div class="rx-meal-head">
          <div><span class="rx-time">${esc(s.hora)}</span><span class="rx-meal-name">${esc(s.nome)}</span></div>
          <select data-model="${i}">${opts.map(x => `<option value="${x.code}" ${x.code === m.model.code ? 'selected' : ''}>${x.code} · ${esc(x.nome)}</option>`).join('')}</select>
        </div>
        <div class="rx-meal-meta">
          Meta ${mt.kcal} kcal · P ${mt.prot} · C ${mt.carb} · G ${mt.gord}
          <span class="rx-sep">→</span>
          <b>${Math.round(m.tot.kcal)} kcal · P ${Math.round(m.tot.prot)} · C ${Math.round(m.tot.carb)} · G ${Math.round(m.tot.gord)}</b>
          <span class="rx-status ${status}">${STATUS_LABEL[status] || ''}</span>
        </div>
        <div class="rx-scroll"><table class="rx-table rx-items">
          <thead><tr><th>Alimento</th><th>Trocar por</th><th>Quantidade (g)</th><th>kcal</th><th>P</th><th>C</th><th>G</th></tr></thead>
          <tbody>${m.items.map(it => {
            const opts = substitutionOptions(it, taco, excluded);
            const zero = !it.livre && it.g === 0;
            return `
              <tr class="${zero ? 'off' : ''}">
                <td><div class="rx-food">${esc(it.nome)}</div><span class="rx-role r-${it.role}">${ROLE_LABEL[it.role]}</span>${it.autoSwapped ? '<span class="rx-role auto">trocado pela restrição</span>' : ''}${zero ? '<span class="rx-role">dispensado neste ajuste</span>' : ''}</td>
                <td><select data-swap="${i}:${it.idx}">
                  <option value="">manter</option>
                  ${opts.map(o => `<option value="${o.id}">${esc(o.nome)} · ${o.g} g</option>`).join('')}
                </select></td>
                <td><input class="rx-in" type="number" step="5" min="0" data-grams="${i}:${it.idx}" value="${it.manual ? it.g : ''}" placeholder="${it.suggested}"> ${it.livre ? '<small class="rx-free">à vontade</small>' : ''}</td>
                <td>${Math.round(it.kcal)}</td><td>${it.prot.toFixed(0)}</td><td>${it.carb.toFixed(0)}</td><td>${it.gord.toFixed(0)}</td>
              </tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  main.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.ame) {
      st.ame = st.ame || {};
      st.ame[el.dataset.ame] = el.checked;
    } else if (el.dataset.k) {
      st[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.k === 'linha') {
        st.slots = slotsForLinha(st.linha);
        st.carbMax = '';
        st.models = null;
        st.modelsB = null;
        st.edits = {};
        st.orient = deliveryDefaults(st.weightKg, st.linha).orient;
      }
    } else if (el.dataset.slot != null) {
      const s = st.slots[Number(el.dataset.slot)];
      s[el.dataset.f] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? Number(el.value) : el.value);
    } else if (el.dataset.supp) {
      const cur = st.supps[el.dataset.supp] = st.supps[el.dataset.supp] || {};
      cur[el.dataset.sf] = el.type === 'checkbox' ? el.checked : el.value;
    } else if (el.dataset.modelb != null) {
      st.modelsB = st.modelsB || [];
      st.modelsB[Number(el.dataset.modelb)] = el.value;
    } else if (el.dataset.model != null) {
      const i = Number(el.dataset.model);
      st.models[i] = el.value;
      st.edits[i] = {};
    } else if (el.dataset.swap) {
      const [i, idx] = el.dataset.swap.split(':').map(Number);
      const ed = st.edits[i] = st.edits[i] || {};
      ed.swaps = ed.swaps || {};
      ed.grams = ed.grams || {};
      if (el.value) ed.swaps[idx] = Number(el.value); else delete ed.swaps[idx];
      delete ed.grams[idx];
    } else if (el.dataset.grams) {
      const [i, idx] = el.dataset.grams.split(':').map(Number);
      const ed = st.edits[i] = st.edits[i] || {};
      ed.grams = ed.grams || {};
      if (el.value === '') delete ed.grams[idx]; else ed.grams[idx] = Number(el.value);
    } else {
      return;
    }
    save();
    render();
  });

  main.addEventListener('click', async (e) => {
    const id = e.target.id;
    const msg = document.getElementById('rx-msg');
    if (id === 'rx-reset') {
      st.models = null;
      st.modelsB = null;
      st.edits = {};
      save();
      render();
      return;
    }
    const c = compute();
    if (!c || !['rx-pdf', 'rx-send', 'rx-wa'].includes(id)) return;
    const plan = buildPlan(c);
    if (id === 'rx-pdf') {
      const w = window.open('', '_blank');
      if (!w) { msg.className = 'admin-msg error'; msg.textContent = 'O navegador bloqueou a nova janela. Libere pop-ups para este site e tente de novo.'; return; }
      w.document.write(planPrintHtml(plan, `${location.origin}/app/icons/icon-512.png`));
      w.document.close();
      w.onload = () => setTimeout(() => w.print(), 400);
      msg.className = 'admin-msg'; msg.textContent = 'PDF aberto em outra janela. Na impressão, escolha "Salvar como PDF" ou a sua impressora.';
    } else if (id === 'rx-send') {
      e.target.disabled = true;
      const { error } = await supabase.from('nutrition_plans').insert({ client_id: clientId, plan });
      e.target.disabled = false;
      if (error) {
        console.error('send plan failed', error);
        msg.className = 'admin-msg error';
        msg.textContent = 'Não consegui enviar. Confira se o comando do banco (0025 + 0026) já foi rodado no Supabase.';
        return;
      }
      const shown = await showDietToClient(clientId);
      msg.className = shown ? 'admin-msg' : 'admin-msg error';
      msg.textContent = shown ? '✅ Plano enviado. O aluno já vê na aba Dieta do app.' : 'Plano salvo, mas não consegui liberar no app. Marque "Mostrar a dieta" na aba Dieta no app e salve.';
    } else if (id === 'rx-wa') {
      const digits = String(profile?.phone || '').replace(/\D/g, '');
      const phone = digits ? (digits.startsWith('55') ? digits : `55${digits}`) : '';
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(planToWhatsApp(plan))}`, '_blank');
      msg.className = 'admin-msg'; msg.textContent = phone ? 'WhatsApp aberto com a mensagem pronta.' : 'WhatsApp aberto. Este aluno não tem telefone cadastrado: escolha o contato lá.';
    }
  });

  render();
  if (opts.embedded) save();

  return {
    getPlan() {
      const c = compute();
      if (!c) return null;
      const t = c.target;
      return {
        plan: buildPlan(c), conflicts: conflictsOf(c),
        off: [statusOf(c.day.kcal, t.calories, 0.05) !== 'ok' && 'calorias', statusOf(c.day.prot, t.protein_g, 0.10) !== 'ok' && 'proteína'].filter(Boolean),
      };
    },
  };
}

const ORIENT_ANIMAL = [
  'Base do prato: carne fresca, frango, ovos e peixe. Carne processada (bacon, linguiça, salame, presunto) é exceção.',
  'Use sal iodado no dia a dia: sal rosa e sal grosso costumam não ter iodo.',
  'Fígado 1 vez por semana, na quantidade do plano.',
  'Nas primeiras semanas, água e sal à vontade; se faltar energia ou vier dor de cabeça, um caldo de carne ajuda.',
  'Manteiga só na quantidade do plano; bacon fica fora até o exame de colesterol e ApoB.',
  'Registre o dia no Diário do app: alimentação, jejum, treino e bem-estar.',
];

function deliveryDefaults(weightKg, linha = 'padrao') {
  const ret = new Date();
  ret.setDate(ret.getDate() + 28);
  return {
    agua: weightKg ? Math.round(Number(weightKg) * 35 / 100) / 10 : '',
    retorno: localISO(ret),
    orient: linha !== 'padrao' ? ORIENT_ANIMAL.join('\n') : [
      'Verduras e legumes crus estão liberados à vontade.',
      'Prefira temperos naturais: alho, cebola, ervas, limão.',
      'Prepare as marmitas da semana para não depender de improviso.',
      'Se sair do plano numa refeição, siga normalmente na próxima.',
      'Registre suas refeições na aba Nutrição do app.',
    ].join('\n'),
    assinatura: 'Nutricionista · CRN-3 nº ______',
  };
}

function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function age(birth) {
  const b = new Date(birth + 'T00:00:00'), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
