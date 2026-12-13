import { signOut } from '../auth.js';
import {
  fetchTarget, saveTarget, fetchEntriesForDate, estimateFromDescription, saveEntry, deleteEntry,
  fetchBodyComposition, fetchAnamneseHints, calculateTargetSuggestion, calculateBMR, bmrRange,
} from '../lib/nutrition.js';
import { fetchNutritionConsult, fetchNutritionAnamneses } from '../lib/nutritionAnamnese.js';
import { fetchCheckins, weekStart } from '../lib/checkin.js';
import { fetchVisibleDiet } from '../lib/diet.js';
import { fetchConsent } from '../lib/consent.js';
import { fetchDiaryEnabled } from '../lib/diario.js';
import { fetchDailyHistory, fetchWeightSeries, summarizeHistory, renderHistoryHtml, localISO } from '../lib/nutritionHistory.js';
import { buildTrendChart } from '../lib/chart.js';

const MEAL_TYPES = [
  { key: 'cafe', label: 'Café da manhã' },
  { key: 'almoco', label: 'Almoço' },
  { key: 'lanche', label: 'Lanche' },
  { key: 'jantar', label: 'Jantar' },
];

export async function renderNutricao(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `<div class="loading-state">Carregando sua nutrição...</div>`;

  const clientId = session.user.id;
  const dateISO = todayISO();
  const [target, entries, diet, bodyComp, anamneseHints, nutritionConsult, nutriAnamneses, lastCheckins, consent, diarioOn] = await Promise.all([
    fetchTarget(clientId), fetchEntriesForDate(clientId, dateISO), fetchVisibleDiet(clientId),
    fetchBodyComposition(clientId), fetchAnamneseHints(clientId),
    fetchNutritionConsult(clientId), fetchNutritionAnamneses(clientId), fetchCheckins(clientId, 1),
    fetchConsent(clientId),
    fetchDiaryEnabled(clientId),
  ]);
  const usaIa = !!consent?.uso_ia;

  const totals = entries.reduce((acc, e) => ({
    calories: acc.calories + (Number(e.calories) || 0),
    protein_g: acc.protein_g + (Number(e.protein_g) || 0),
    carb_g: acc.carb_g + (Number(e.carb_g) || 0),
    fat_g: acc.fat_g + (Number(e.fat_g) || 0),
  }), { calories: 0, protein_g: 0, carb_g: 0, fat_g: 0 });

  root.innerHTML = `
    <div class="hero">
      <div class="brand-name font-display">Taranttine</div>
      <div class="brand-sub">Personal</div>
      <h1 class="font-display" style="font-size:22px;text-transform:uppercase;color:var(--white);margin-top:10px;">🍽 Nutrição</h1>
    </div>
    <div class="top-bar">
      <button class="logout-link" id="nav-treino">🏋 Treino</button>
      <button class="logout-link" id="nav-progresso" style="margin-left:12px;">📈 Evolução</button>
      <button class="logout-link" id="nav-anamnese" style="margin-left:12px;">📋 Anamnese</button>
      <button class="logout-link" id="nav-indicacao" style="margin-left:12px;">🎁 Indicação</button>
      ${diet ? `<button class="logout-link" id="nav-dieta" style="margin-left:12px;">🍎 Dieta</button>` : ''}
      <button class="logout-link" id="nav-termo" style="margin-left:12px;">🔒 Seus dados</button>
      <button class="logout-link" id="logout-btn" style="margin-left:12px;">Sair</button>
    </div>
    <div class="main">
      ${diarioOn ? renderDiarioCard() : ''}
      ${nutritionConsult && !consent ? renderConsentCard() : ''}
      ${nutritionConsult && consent ? renderCheckinCard(lastCheckins[0]) : ''}
      ${nutritionConsult && consent ? renderAnamneseNutriCard(nutriAnamneses.etapa1) : ''}
      ${nutritionConsult && consent ? renderExamesCard() : ''}
      ${renderTargetCard(target, totals, bodyComp, anamneseHints)}

      <div class="ex-card" id="history-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div class="ex-name">Histórico</div>
          <div style="display:flex;gap:6px;">
            <button class="logout-link" data-history-days="7" style="font-weight:700;color:var(--green);">7 dias</button>
            <button class="logout-link" data-history-days="30">30 dias</button>
          </div>
        </div>
        <div id="history-body"><div class="loading-state" style="padding:12px 0;">Carregando histórico...</div></div>
      </div>

      <div class="ex-card">
        <div class="ex-name" style="margin-bottom:12px;">Registrar refeição</div>
        <label class="form-label">Refeição</label>
        <select id="f-meal" class="load-input" style="text-align:left;margin-bottom:10px;">
          ${MEAL_TYPES.map(m => `<option value="${m.key}">${m.label}</option>`).join('')}
        </select>
        <label class="form-label">O que você comeu?</label>
        <textarea id="f-desc" class="load-input" style="text-align:left;min-height:70px;margin-bottom:10px;" placeholder="ex: 2 ovos mexidos, 1 fatia de pão integral, café com leite"></textarea>
        ${usaIa ? `<button class="send-btn" id="estimate-btn">Estimar com IA</button>` : `
        <div class="ex-stats" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">
          ${[['kcal', 'Calorias (kcal)'], ['p', 'Proteína (g)'], ['c', 'Carbo (g)'], ['g', 'Gordura (g)']].map(([k, l]) => `<div><label class="form-label">${l}</label><input type="number" inputmode="decimal" min="0" id="f-${k}" class="load-input"></div>`).join('')}
        </div>
        <button class="send-btn" id="manual-save-btn">Salvar refeição</button>
        <button class="logout-link" id="ia-optin" style="margin-top:8px;font-size:12px;">🤖 Quer que a IA calcule para você? Autorize em Seus dados</button>`}
        <div class="login-message" id="estimate-msg"></div>
        <div id="estimate-preview"></div>
      </div>

      <div class="note-box" style="margin-top:24px;">
        <b>Hoje</b>
      </div>
      ${entries.length ? entries.map(renderEntryCard).join('') : '<div class="loading-state">Nenhuma refeição registrada hoje.</div>'}
    </div>
  `;

  document.getElementById('logout-btn').addEventListener('click', () => signOut());
  document.getElementById('nav-treino').addEventListener('click', () => { window.location.hash = '/treino'; });
  document.getElementById('nav-progresso').addEventListener('click', () => { window.location.hash = '/progresso'; });
  document.getElementById('nav-anamnese').addEventListener('click', () => { window.location.hash = '/anamnese'; });
  document.getElementById('nav-indicacao').addEventListener('click', () => { window.location.hash = '/indicacao'; });
  const navDieta = document.getElementById('nav-dieta');
  if (navDieta) navDieta.addEventListener('click', () => { window.location.hash = '/dieta'; });

  wireHistory(clientId, target);
  wireTargetForm(clientId, session, bodyComp);
  document.getElementById('nav-termo').addEventListener('click', () => openTermo('/nutricao'));
  if (usaIa) wireEstimateForm(clientId, session);
  else wireManualForm(clientId, session);
  wireDeleteButtons(session);
}

const ACTIVITY_OPTIONS = [
  { key: 'sedentario', label: 'Sedentário' },
  { key: 'leve', label: 'Leve (1-3x/semana)' },
  { key: 'moderado', label: 'Moderado (3-5x/semana)' },
  { key: 'intenso', label: 'Intenso (5-7x/semana)' },
];
const GOAL_OPTIONS = [
  { key: 'emagrecimento', label: 'Emagrecimento' },
  { key: 'manutencao', label: 'Manutenção' },
  { key: 'ganho_de_massa', label: 'Ganho de massa' },
];

function renderCheckinCard(last) {
  const done = last && last.week_start === weekStart();
  return `
    <div class="ex-card" style="border-color:${done ? 'var(--border)' : 'var(--green)'};">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div><div class="ex-name">✅ Check-in da semana</div>
        <div style="font-size:12px;color:var(--muted);margin-top:2px;">${done ? 'Feito nesta semana. Obrigado!' : 'Leva 1 minuto: sono, fome, água e como foi o plano.'}</div></div>
        <button class="logout-link" onclick="window.location.hash='/checkin'" style="font-weight:700;color:var(--green);white-space:nowrap;">${done ? 'Ver / corrigir' : 'Responder'}</button>
      </div>
    </div>
  `;
}

function renderAnamneseNutriCard(etapa1) {
  return `
    <div class="ex-card" style="border-color:${etapa1 ? 'var(--border)' : 'var(--green)'};">
      <div class="ex-name" style="margin-bottom:4px;">📝 Anamnese nutricional</div>
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;line-height:1.45;">
        ${etapa1
          ? `Respondida em ${new Date(etapa1.recorded_at + 'T00:00:00').toLocaleDateString('pt-BR')}. O restante a gente completa juntos na consulta.`
          : 'Responda antes da sua consulta: sua rotina, o que você comeu ontem e suas preferências. Leva uns 10 minutos.'}
      </div>
      <button class="logout-link" onclick="window.location.hash='/anamnese-nutricional'" style="font-weight:700;color:var(--green);">${etapa1 ? '✏️ Ver ou atualizar respostas' : '👉 Responder agora'}</button>
    </div>
  `;
}

function renderTargetCard(target, totals, bodyComp, anamneseHints) {
  const { goal: goalHint, hormoneUse } = anamneseHints;
  const bmr = bodyComp.weightKg && bodyComp.bodyFatPct ? calculateBMR({ weightKg: bodyComp.weightKg, bodyFatPct: bodyComp.bodyFatPct }) : null;
  const range = bmr ? bmrRange(bmr) : null;
  const fields = [
    { key: 'calories', label: 'Calorias', unit: 'kcal' },
    { key: 'protein_g', label: 'Proteína', unit: 'g' },
    { key: 'carb_g', label: 'Carbo', unit: 'g' },
    { key: 'fat_g', label: 'Gordura', unit: 'g' },
  ];
  return `
    <div class="ex-card">
      <div class="ex-name" style="margin-bottom:10px;">Hoje vs. Meta</div>
      ${fields.map(f => {
        const consumed = Math.round(totals[f.key]);
        const goal = target?.[f.key];
        const pct = goal ? Math.min(100, Math.round((consumed / goal) * 100)) : null;
        return `
          <div style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
              <span style="color:var(--muted);">${f.label}</span>
              <span style="color:var(--white);font-weight:600;">${consumed}${f.unit}${goal ? ` / ${goal}${f.unit}` : ''}</span>
            </div>
            ${goal ? `
              <div style="height:6px;border-radius:99px;background:var(--border);overflow:hidden;">
                <div style="height:100%;border-radius:99px;background:${pct >= 100 ? 'var(--green)' : 'var(--green)'};width:${pct}%;"></div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
      <button class="logout-link" id="toggle-target-form" style="margin-top:4px;">${target ? '✏️ Editar meta' : '🎯 Definir meta'}</button>
      <div id="target-form" style="display:none;margin-top:12px;">
        ${bodyComp.weightKg && bodyComp.bodyFatPct ? `
          <div class="stat-box" style="text-align:left;padding:10px;margin-bottom:10px;">
            <div class="form-label" style="margin:0 0 6px;">🧮 Calcular a partir da sua avaliação</div>
            <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">
              ${bodyComp.weightKg}kg · ${bodyComp.bodyFatPct}% gordura (${bodyComp.source}, ${formatDate(bodyComp.recordedAt)})
              ${goalHint ? ` · objetivo registrado: ${escapeHtml(goalHint)}` : ''}
            </div>
            <div style="background:var(--black3, rgba(255,255,255,0.04));border-radius:8px;padding:8px 10px;margin-bottom:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:11.5px;color:var(--muted);">🔥 Metabolismo basal estimado</span>
                <span style="font-size:14px;font-weight:700;color:var(--white);">~${bmr}kcal</span>
              </div>
              <div style="font-size:11px;color:var(--faint);margin-top:2px;">Faixa provável: ${range.low}–${range.high}kcal</div>
              ${bodyComp.deviceBmr ? `
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
                  <span style="font-size:11.5px;color:var(--muted);">⚖️ Basal mostrado pela balança</span>
                  <span style="font-size:13px;font-weight:600;color:var(--text);">${bodyComp.deviceBmr}kcal</span>
                </div>
                <div style="font-size:11px;color:var(--faint);margin-top:2px;">Os dois são estimativas por fórmulas diferentes, é normal não baterem.</div>
              ` : ''}
            </div>
            <div class="ex-stats" style="grid-template-columns:1fr 1fr;margin-bottom:8px;">
              <div>
                <label class="form-label">Nível de atividade</label>
                <select id="calc-activity" class="load-input" style="text-align:left;">
                  ${ACTIVITY_OPTIONS.map(a => `<option value="${a.key}" ${a.key === 'moderado' ? 'selected' : ''}>${a.label}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="form-label">Objetivo</label>
                <select id="calc-goal" class="load-input" style="text-align:left;">
                  ${GOAL_OPTIONS.map(g => `<option value="${g.key}" ${g.key === 'ganho_de_massa' ? 'selected' : ''}>${g.label}</option>`).join('')}
                </select>
              </div>
            </div>
            ${hormoneUse ? `
              <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12.5px;color:var(--text);">
                <input type="checkbox" id="calc-hormone" checked style="width:auto;">
                Uso de hormônios (proteína 2,75g/kg)
              </label>
            ` : ''}
            <button class="logout-link" id="calc-target-btn">Calcular e preencher abaixo</button>
          </div>
        ` : `
          <div style="font-size:11.5px;color:var(--faint);margin-bottom:10px;">
            Sem peso/%gordura registrado ainda pra calcular automaticamente — registre uma bioimpedância ou um lançamento em Evolução, ou preencha a meta manualmente abaixo.
          </div>
        `}
        <div class="ex-stats" style="grid-template-columns:1fr 1fr;margin-bottom:10px;">
          <div class="stat-box" style="text-align:left;padding:10px;">
            <label class="form-label">Calorias (kcal)</label>
            <input type="number" id="t-calories" class="load-input" style="text-align:left;" value="${target?.calories ?? ''}">
          </div>
          <div class="stat-box" style="text-align:left;padding:10px;">
            <label class="form-label">Proteína (g)</label>
            <input type="number" id="t-protein" class="load-input" style="text-align:left;" value="${target?.protein_g ?? ''}">
          </div>
          <div class="stat-box" style="text-align:left;padding:10px;">
            <label class="form-label">Carbo (g)</label>
            <input type="number" id="t-carb" class="load-input" style="text-align:left;" value="${target?.carb_g ?? ''}">
          </div>
          <div class="stat-box" style="text-align:left;padding:10px;">
            <label class="form-label">Gordura (g)</label>
            <input type="number" id="t-fat" class="load-input" style="text-align:left;" value="${target?.fat_g ?? ''}">
          </div>
        </div>
        <button class="send-btn" id="save-target-btn">Salvar meta</button>
        <div class="login-message" id="target-msg"></div>
      </div>
    </div>
  `;
}

function wireTargetForm(clientId, session, bodyComp) {
  const toggleBtn = document.getElementById('toggle-target-form');
  const form = document.getElementById('target-form');
  toggleBtn.addEventListener('click', () => {
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
  });
  const calcBtn = document.getElementById('calc-target-btn');
  if (calcBtn) {
    calcBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const suggestion = calculateTargetSuggestion({
        weightKg: bodyComp.weightKg,
        bodyFatPct: bodyComp.bodyFatPct,
        activityLevel: document.getElementById('calc-activity').value,
        goal: document.getElementById('calc-goal').value,
        hormoneUse: document.getElementById('calc-hormone')?.checked || false,
      });
      document.getElementById('t-calories').value = suggestion.calories;
      document.getElementById('t-protein').value = suggestion.protein_g;
      document.getElementById('t-carb').value = suggestion.carb_g;
      document.getElementById('t-fat').value = suggestion.fat_g;
    });
  }
  document.getElementById('save-target-btn').addEventListener('click', async () => {
    const msg = document.getElementById('target-msg');
    msg.textContent = '';
    try {
      await saveTarget(clientId, {
        calories: Number(document.getElementById('t-calories').value) || null,
        protein_g: Number(document.getElementById('t-protein').value) || null,
        carb_g: Number(document.getElementById('t-carb').value) || null,
        fat_g: Number(document.getElementById('t-fat').value) || null,
      });
      renderNutricao(session);
    } catch (err) {
      msg.textContent = 'Não consegui salvar a meta.';
      msg.classList.add('error');
    }
  });
}

function wireEstimateForm(clientId, session) {
  document.getElementById('estimate-btn').addEventListener('click', async () => {
    const btn = document.getElementById('estimate-btn');
    const msg = document.getElementById('estimate-msg');
    const preview = document.getElementById('estimate-preview');
    const description = document.getElementById('f-desc').value.trim();
    if (!description) {
      msg.textContent = 'Descreva o que você comeu primeiro.';
      msg.classList.add('error');
      return;
    }
    btn.disabled = true;
    msg.classList.remove('error');
    msg.textContent = 'Estimando...';
    preview.innerHTML = '';
    try {
      const estimate = await estimateFromDescription(description);
      msg.textContent = '';
      preview.innerHTML = `
        <div class="ex-stats" style="grid-template-columns:1fr 1fr;margin:10px 0;">
          <div class="stat-box"><div class="form-label">Calorias</div><div style="font-weight:700;color:var(--white);">${Math.round(estimate.calories)}kcal</div></div>
          <div class="stat-box"><div class="form-label">Proteína</div><div style="font-weight:700;color:var(--white);">${Math.round(estimate.protein_g)}g</div></div>
          <div class="stat-box"><div class="form-label">Carbo</div><div style="font-weight:700;color:var(--white);">${Math.round(estimate.carb_g)}g</div></div>
          <div class="stat-box"><div class="form-label">Gordura</div><div style="font-weight:700;color:var(--white);">${Math.round(estimate.fat_g)}g</div></div>
        </div>
        ${estimate.note ? `<div style="font-size:11.5px;color:var(--faint);margin-bottom:10px;">💬 ${escapeHtml(estimate.note)}</div>` : ''}
        <button class="send-btn" id="confirm-save-btn">Confirmar e salvar</button>
      `;
      document.getElementById('confirm-save-btn').addEventListener('click', async () => {
        try {
          await saveEntry(clientId, {
            loggedAt: todayISO(),
            mealType: document.getElementById('f-meal').value,
            description,
            calories: estimate.calories,
            protein_g: estimate.protein_g,
            carb_g: estimate.carb_g,
            fat_g: estimate.fat_g,
            source: 'agent',
          });
          renderNutricao(session);
        } catch (err) {
          msg.textContent = 'Não consegui salvar o registro.';
          msg.classList.add('error');
        }
      });
    } catch (err) {
      console.error('estimateFromDescription failed', err);
      msg.textContent = 'Não consegui estimar: ' + err.message;
      msg.classList.add('error');
    } finally {
      btn.disabled = false;
    }
  });
}

function openTermo(back) {
  try { sessionStorage.setItem('termo-voltar', back); } catch { /* ignore */ }
  window.location.hash = '/termo';
}

function wireManualForm(clientId, session) {
  document.getElementById('ia-optin').addEventListener('click', () => openTermo('/nutricao'));
  document.getElementById('manual-save-btn').addEventListener('click', async () => {
    const btn = document.getElementById('manual-save-btn');
    const msg = document.getElementById('estimate-msg');
    const description = document.getElementById('f-desc').value.trim();
    const num = k => Number(String(document.getElementById(`f-${k}`).value).replace(',', '.')) || 0;
    if (!description) { msg.textContent = 'Descreva o que você comeu primeiro.'; msg.classList.add('error'); return; }
    if (!num('kcal')) { msg.textContent = 'Informe pelo menos as calorias.'; msg.classList.add('error'); return; }
    btn.disabled = true;
    try {
      await saveEntry(clientId, {
        loggedAt: todayISO(), mealType: document.getElementById('f-meal').value, description,
        calories: num('kcal'), protein_g: num('p'), carb_g: num('c'), fat_g: num('g'), source: 'manual',
      });
      renderNutricao(session);
    } catch (err) {
      msg.textContent = 'Não consegui salvar o registro.';
      msg.classList.add('error');
      btn.disabled = false;
    }
  });
}

function renderDiarioCard() {
  return `
    <div class="ex-card" style="border-color:var(--green);">
      <div class="ex-name" style="margin-bottom:4px;">📓 Diário</div>
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;line-height:1.45;">Registre o seu dia: alimentação, jejum, treino, trabalho e bem-estar. Leva 1 minuto.</div>
      <button class="logout-link" onclick="window.location.hash='/diario'" style="font-weight:700;color:var(--green);">👉 Abrir o diário de hoje</button>
    </div>
  `;
}

function renderExamesCard() {
  return `
    <div class="ex-card">
      <div class="ex-name" style="margin-bottom:4px;">🧪 Meus exames</div>
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;line-height:1.45;">Registre os valores do seu exame de sangue para o plano levar em conta glicemia, ferro, vitaminas e mais.</div>
      <button class="logout-link" onclick="window.location.hash='/exames'" style="font-weight:700;color:var(--green);">👉 Abrir meus exames</button>
    </div>
  `;
}

function renderConsentCard() {
  return `
    <div class="ex-card" style="border-color:var(--green);">
      <div class="ex-name" style="margin-bottom:4px;">🔒 Antes de começar</div>
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;line-height:1.45;">A consultoria usa dados de saúde. Leia como eles são cuidados e dê a sua autorização — leva 1 minuto.</div>
      <button class="logout-link" onclick="sessionStorage.setItem('termo-voltar','/anamnese-nutricional');window.location.hash='/termo'" style="font-weight:700;color:var(--green);">👉 Ler e autorizar</button>
    </div>
  `;
}

function wireDeleteButtons(session) {
  document.querySelectorAll('.entry-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await deleteEntry(btn.dataset.id);
        renderNutricao(session);
      } catch (err) {
        btn.disabled = false;
      }
    });
  });
}

function renderEntryCard(entry) {
  const mealLabel = MEAL_TYPES.find(m => m.key === entry.meal_type)?.label || entry.meal_type;
  return `
    <div class="ex-card">
      <div class="ex-head">
        <div class="ex-name">${mealLabel}</div>
        <button class="entry-delete" data-id="${entry.id}" style="background:none;border:none;color:var(--faint);font-size:12px;cursor:pointer;">✕</button>
      </div>
      <div style="font-size:13px;color:var(--text);margin-top:4px;">${escapeHtml(entry.description)}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:6px;">
        ${Math.round(entry.calories || 0)}kcal · P ${Math.round(entry.protein_g || 0)}g · C ${Math.round(entry.carb_g || 0)}g · G ${Math.round(entry.fat_g || 0)}g
      </div>
    </div>
  `;
}

function formatDate(isoDate) {
  if (!isoDate) return '';
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('pt-BR');
}

function todayISO() {
  return localISO();
}

function wireHistory(clientId, target) {
  const body = document.getElementById('history-body');
  const buttons = document.querySelectorAll('[data-history-days]');
  async function load(days) {
    buttons.forEach(b => {
      const on = Number(b.dataset.historyDays) === days;
      b.style.fontWeight = on ? '700' : '';
      b.style.color = on ? 'var(--green)' : '';
    });
    body.innerHTML = '<div class="loading-state" style="padding:12px 0;">Carregando histórico...</div>';
    const [daily, weightSeries] = await Promise.all([fetchDailyHistory(clientId, days), fetchWeightSeries(clientId, days)]);
    if (!daily.length) {
      body.innerHTML = '<div class="loading-state" style="padding:12px 0;">Não consegui carregar o histórico agora.</div>';
      return;
    }
    body.innerHTML = renderHistoryHtml({ daily, summary: summarizeHistory(daily, target), target, weightSeries, buildTrendChart });
  }
  buttons.forEach(b => b.addEventListener('click', () => load(Number(b.dataset.historyDays))));
  load(7);
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
