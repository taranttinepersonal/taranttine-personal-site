import { supabase } from '../supabaseClient.js';
import { PROFILE_FIELDS, PROGRAM_FIELDS, fetchWorkoutStructure, heroHtml, cycleBarHtml, topBarHtml, tabsHtml, daysHtml } from '../lib/workoutView.js';
import { signOut } from '../auth.js';
import {
  fetchHistoryForProgram, saveLoad,
  fetchCompletions, toggleCompletion,
} from '../lib/loadHistory.js';
import { enablePushNotifications, isPushConfigured, getNotificationPermission } from '../push.js';
import { fetchVisibleDiet } from '../lib/diet.js';
import { fetchMyPackage } from '../lib/packageFetch.js';
import { fetchNextAssessment, prepCardHtml } from '../lib/assessmentPrep.js';

const TRAINER_WHATSAPP = '5567992567211';

export async function renderWorkout(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `<div class="loading-state">Carregando seu treino...</div>`;

  const clientId = session.user.id;

  supabase.rpc('touch_last_active').then(() => {});

  // profile, program and diet only depend on clientId — fetch them together
  // instead of waiting on each other, since every round trip here delays
  // the first paint of the workout screen.
  const [{ data: profile }, { data: program, error: programError }, diet, nextAssessment] = await Promise.all([
    supabase.from('profiles').select(PROFILE_FIELDS).eq('id', clientId).single(),
    supabase.from('workout_programs').select(PROGRAM_FIELDS).eq('client_id', clientId).eq('is_active', true).single(),
    fetchVisibleDiet(clientId),
    fetchNextAssessment(supabase, clientId),
  ]);

  if (programError || !program) {
    root.innerHTML = `
      <div class="loading-state">
        Nenhum treino ativo encontrado ainda.<br>Fale com seu treinador.
        <br><br><button class="logout-link" id="logout-btn">Sair</button>
      </div>`;
    document.getElementById('logout-btn').addEventListener('click', () => { signOut(); });
    return;
  }

  const structure = await fetchWorkoutStructure(program.id);
  const { days, workoutExercises } = structure;

  const exerciseIds = workoutExercises.map(we => we.id);
  const [historyByExercise, completedToday] = await Promise.all([
    fetchHistoryForProgram(clientId, exerciseIds),
    fetchCompletions(clientId, exerciseIds),
  ]);

  root.innerHTML = `
    ${heroHtml(profile, program, `
      ${plano50Banner(profile)}
      ${isPushConfigured() && getNotificationPermission() === 'default' ? `
        <button class="logout-link" id="enable-push-btn" style="margin-top:8px;">🔔 Ativar notificações</button>
      ` : ''}`)}
    ${cycleBarHtml(profile)}
    ${topBarHtml(!!diet)}
    ${tabsHtml(days)}
    <div class="main">
      ${prepCardHtml(nextAssessment, { compact: true })}
      ${daysHtml(structure, historyByExercise, completedToday, profile?.show_gifs !== false)}
    </div>
  `;

  const cicloToggle = document.getElementById('ciclo-toggle');
  if (cicloToggle) {
    const cicloKey = `taranttine_ciclo_${clientId}`;
    const cicloOn = localStorage.getItem(cicloKey) === '1';
    cicloToggle.checked = cicloOn;
    document.body.classList.toggle('ciclo-mode', cicloOn);
    document.getElementById('ciclo-banner').classList.toggle('visible', cicloOn);
    cicloToggle.addEventListener('change', () => {
      document.body.classList.toggle('ciclo-mode', cicloToggle.checked);
      document.getElementById('ciclo-banner').classList.toggle('visible', cicloToggle.checked);
      localStorage.setItem(cicloKey, cicloToggle.checked ? '1' : '0');
    });
  }

  // "Meu pacote": o botão só aparece pra quem tem pacote do novo modelo (semana extra)
  fetchMyPackage().then((pkg) => {
    if (!pkg) return;
    const bar = document.querySelector('.top-bar');
    if (!bar || document.getElementById('nav-pacote')) return;
    const b = document.createElement('button');
    b.className = 'logout-link'; b.id = 'nav-pacote'; b.style.marginLeft = '12px'; b.textContent = '📦 Pacote';
    b.addEventListener('click', () => { window.location.hash = '/pacote'; });
    bar.insertBefore(b, document.getElementById('logout-btn'));
  });

  document.getElementById('logout-btn').addEventListener('click', () => signOut());
  document.getElementById('nav-progresso').addEventListener('click', () => { window.location.hash = '/progresso'; });
  document.getElementById('nav-recuperacao').addEventListener('click', () => { window.location.hash = '/recuperacao'; });
  document.getElementById('nav-anamnese').addEventListener('click', () => { window.location.hash = '/anamnese'; });
  document.getElementById('nav-indicacao').addEventListener('click', () => { window.location.hash = '/indicacao'; });
  document.getElementById('nav-nutricao').addEventListener('click', () => { window.location.hash = '/nutricao'; });
  const navDieta = document.getElementById('nav-dieta');
  if (navDieta) navDieta.addEventListener('click', () => { window.location.hash = '/dieta'; });

  const pushBtn = document.getElementById('enable-push-btn');
  if (pushBtn) {
    pushBtn.addEventListener('click', async () => {
      pushBtn.textContent = 'Ativando...';
      const result = await enablePushNotifications(clientId);
      if (result.ok) {
        pushBtn.textContent = '✅ Notificações ativadas';
        pushBtn.disabled = true;
      } else {
        pushBtn.textContent = '🔔 Ativar notificações';
        if (result.reason === 'denied') alert('Permissão negada. Ative notificações nas configurações do navegador para receber avisos.');
      }
    });
  }

  root.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      root.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`day-${btn.dataset.day}`).classList.add('active');
    });
  });

  wireExerciseCards(root, clientId, program.title, profile?.full_name || '');
}

// Plano 50 Dias: avisa quantos dias faltam e, na reta final, convida a continuar.
function plano50Banner(profile) {
  if (!profile || profile.plan !== 'plano50' || !profile.access_expires_at) return '';
  const left = Math.max(0, Math.ceil((new Date(profile.access_expires_at) - new Date()) / 86400000));
  if (left > 10) {
    return `<div class="health-note" style="background:rgba(0,184,148,0.06);border-color:rgba(0,184,148,0.2);color:var(--muted);">⏳ Plano 50 Dias · faltam <b>${left} dias</b> de acesso</div>`;
  }
  const text = encodeURIComponent('Oi! Estou no final do Plano 50 Dias e quero saber como continuar como aluno.');
  return `<div class="health-note" style="background:rgba(240,165,0,0.08);border-color:rgba(240,165,0,0.3);color:#F0A500;">⏳ Faltam <b>${left} dia${left === 1 ? '' : 's'}</b> do seu Plano 50 Dias. Quer continuar evoluindo com acompanhamento? <a href="https://wa.me/${TRAINER_WHATSAPP}?text=${text}" style="color:#F0A500;font-weight:700;">Fale comigo no WhatsApp</a></div>`;
}

function wireExerciseCards(root, clientId, programTitle, clientName) {
  root.querySelectorAll('[data-check]').forEach(el => {
    el.addEventListener('click', async () => {
      const exId = el.dataset.check;
      const dayId = el.dataset.day;
      const willBeDone = !el.classList.contains('checked');
      el.classList.toggle('checked', willBeDone);
      el.closest('.ex-card').classList.toggle('done', willBeDone);
      try {
        await toggleCompletion(clientId, exId, willBeDone);
      } catch (err) {
        console.error('toggleCompletion failed', err);
      }
      updateDayProgress(root, dayId);
    });
  });

  root.querySelectorAll('[data-load]').forEach(el => {
    el.addEventListener('change', async () => {
      const exId = el.dataset.load;
      const value = el.value.trim();
      if (!value) return;
      try {
        await saveLoad(clientId, exId, value);
        const box = el.closest('.ex-card').querySelector('.history-box');
        const today = new Date().toLocaleDateString('pt-BR');
        box.textContent = `📊 Histórico: ${value}kg (${today})`;
        box.classList.add('has-data');
      } catch (err) {
        console.error('saveLoad failed', err);
      }
    });
  });

  root.querySelectorAll('[data-gif-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const box = root.querySelector(`[data-gif-box="${btn.dataset.gifToggle}"]`);
      const visible = box.style.display !== 'none';
      box.style.display = visible ? 'none' : 'block';
      btn.textContent = visible ? '▶ Ver execução' : '▼ Fechar';
    });
  });

  root.querySelectorAll('[data-send-day]').forEach(btn => {
    btn.addEventListener('click', () => sendWeeklyLoad(root, btn.dataset.sendDay, btn.dataset.dayLabel, clientName));
  });
}

function updateDayProgress(root, dayId) {
  const dayEl = document.getElementById(`day-${dayId}`);
  const cards = dayEl.querySelectorAll('.ex-card');
  const done = dayEl.querySelectorAll('.ex-card.done').length;
  const total = cards.length;
  root.querySelector(`[data-count="${dayId}"]`).textContent = `${done}/${total}`;
  const ring = root.querySelector(`.ring-fill[data-day="${dayId}"]`);
  ring.style.strokeDashoffset = 113 - (113 * done / (total || 1));
}

function sendWeeklyLoad(root, dayId, dayLabel, clientName) {
  const dayEl = document.getElementById(`day-${dayId}`);
  const cards = dayEl.querySelectorAll('.ex-card');
  const today = new Date().toLocaleDateString('pt-BR');
  let msg = `🏋️ *TARANTTINE PERSONAL*\n`;
  msg += `*Registro de Treino ${dayLabel} — ${clientName}*\n`;
  msg += `📅 ${today}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
  let doneCount = 0;
  cards.forEach(card => {
    const name = card.querySelector('.ex-name').textContent;
    const isDone = card.classList.contains('done');
    const load = card.querySelector('.load-input').value.trim();
    if (isDone) doneCount++;
    msg += `${isDone ? '✅' : '⬜'} *${name}*`;
    if (load) msg += ` — ${load}kg`;
    msg += `\n`;
  });
  msg += `\n━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `Concluídos: ${doneCount}/${cards.length}\n`;
  msg += `_Enviado via app Taranttine Personal_`;
  const encoded = encodeURIComponent(msg);
  window.open(`https://wa.me/${TRAINER_WHATSAPP}?text=${encoded}`, '_blank');
}
