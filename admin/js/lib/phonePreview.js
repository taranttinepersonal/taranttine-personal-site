// Prévia em formato de celular: a ficha ativa do cliente, no visual do modelo do site
// (fichaView.js), dentro de um iframe pra não misturar o CSS com o do painel.
// Só leitura: nada grava.
import { supabase, exerciseGifUrl } from '../../../app/js/supabaseClient.js';
import { fetchCompletions } from '../../../app/js/lib/loadHistory.js';
import { LEVEL_BANDS } from '../../../app/js/lib/progression.js';
import { PROGRAM_FIELDS, fetchWorkoutStructure } from '../../../app/js/lib/workoutView.js';
import { FICHA_CSS, fichaHtml } from './fichaView.js';

const SCREEN_W = 390, SCREEN_H = 800;   // "tela" do celular antes de reduzir
const MAX_SCALE = 0.74, MIN_SCALE = 0.56;
const STORE = 'pc_preview_oculta';

const SHELL = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app/css/tokens.css">
<style>${FICHA_CSS}</style></head><body><div id="pv"><div class="pv-msg">Carregando o treino...</div></div></body></html>`;

// always: sempre aberta, sem botão de ocultar (painel rápido do cliente)
// custom: a mesma moldura para outra tela do aluno: { shell, paint(document), caption, toggle, title }
export function createPhonePreview(host, clientId, { always = false, custom = null } = {}) {
  const wide = window.matchMedia('(min-width: 1000px)');
  // tela grande: aberta (a menos que ele tenha ocultado); celular: abre pelo botão
  let open = always || (wide.matches ? localStorage.getItem(STORE) !== '1' : false);
  let dayId = null, html = null, seq = 0, frame = null, ready = false;

  host.innerHTML = `
    <button type="button" class="admin-btn pc-pv-toggle"></button>
    <div class="pc-pv">
      <div class="pc-pv-phone">
        <div class="pc-pv-screen"><iframe title="${custom?.title || 'Ficha de treino do cliente'}" width="${SCREEN_W}" height="${SCREEN_H}"></iframe></div>
      </div>
      <div class="pc-pv-caption">${custom?.caption || 'Ficha de Treino'}</div>
    </div>`;
  const toggle = host.querySelector('.pc-pv-toggle');
  const box = host.querySelector('.pc-pv');
  frame = host.querySelector('iframe');
  frame.addEventListener('load', () => {
    ready = true;
    if (custom) { if (open) load(); return; }
    wire(); draw();
  });
  frame.srcdoc = custom?.shell || SHELL;

  const doc = () => frame.contentDocument;

  function wire() {
    doc().addEventListener('click', (e) => {
      const tab = e.target.closest('.wk-tab-btn');
      if (tab) showDay(tab.dataset.day);
    });
  }

  // escreve o conteúdo mantendo o treino escolhido e a posição da rolagem
  function draw() {
    const root = doc()?.getElementById('pv');
    if (!root || html == null) return;
    const y = doc().scrollingElement?.scrollTop || 0;
    root.innerHTML = html;
    if (dayId && root.querySelector(`#day-${CSS.escape(dayId)}`)) activate(dayId);
    doc().scrollingElement.scrollTop = y;
  }

  function activate(id) {
    const d = doc(), content = d?.getElementById(`day-${id}`);
    if (!content) return;
    d.querySelectorAll('.wk-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.day === id));
    d.querySelectorAll('.wk-day').forEach(t => t.classList.toggle('active', t === content));
  }

  function showDay(id) { dayId = id; activate(id); }

  async function load() {
    if (custom) { if (ready) await custom.paint(doc()); return; }
    const mine = ++seq;
    let out;
    try {
      out = await buildHtml(clientId);
    } catch (e) {
      console.error(e);
      out = '<div class="pv-msg">Não consegui carregar a prévia.</div>';
    }
    if (mine !== seq) return;   // chegou uma atualização mais nova
    html = out;
    draw();
  }

  function fit() {
    if (!host.isConnected) { window.removeEventListener('resize', fit); wide.removeEventListener('change', fit); return; }
    const room = window.innerHeight - 150;   // menu do painel + legenda + moldura
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, room / SCREEN_H));
    host.style.setProperty('--pv-scale', scale.toFixed(3));
  }

  function paintState() {
    box.hidden = !open;
    toggle.textContent = open ? 'Ocultar prévia' : (custom?.toggle || '📱 Ver ficha no celular');
    toggle.hidden = always;
  }

  toggle.addEventListener('click', () => {
    open = !open;
    if (wide.matches) localStorage.setItem(STORE, open ? '0' : '1');
    paintState();
    if (open) load();
  });
  window.addEventListener('resize', fit);
  wide.addEventListener('change', fit);
  fit();
  paintState();
  if (open) load();

  return {
    refresh() { if (open && host.isConnected) load(); },
    showDay,
  };
}

async function buildHtml(clientId) {
  const [{ data: profile, error: e1 }, { data: program, error: e2 }] = await Promise.all([
    supabase.from('profiles').select('full_name, show_gifs').eq('id', clientId).single(),
    supabase.from('workout_programs').select(PROGRAM_FIELDS).eq('client_id', clientId).eq('is_active', true).maybeSingle(),
  ]);
  if (e1 || e2) throw e1 || e2;
  if (!program) return '<div class="pv-msg">Nenhuma ficha ativa.</div>';
  const structure = await fetchWorkoutStructure(program.id);
  const [done, goal, level] = await Promise.all([
    fetchCompletions(clientId, structure.workoutExercises.map(we => we.id)),
    fetchGoal(clientId),
    fetchLevel(clientId),
  ]);
  return fichaHtml({
    name: profile?.full_name || '', goal, level, program, structure, done,
    gifUrl: profile?.show_gifs !== false ? exerciseGifUrl : null,
  });
}

// objetivo da anamnese mais recente que tiver um (sem o emoji do botão)
async function fetchGoal(clientId) {
  const { data } = await supabase.from('anamneses').select('respostas, recorded_at')
    .eq('client_id', clientId).order('recorded_at', { ascending: false });
  const goal = (data || []).map(a => a.respostas?.['Objetivo principal']).find(Boolean);
  return goal ? String(goal).replace(/^[^\p{L}]+/u, '').trim() : '';
}

async function fetchLevel(clientId) {
  const { data } = await supabase.from('training_level_assessments').select('nivel_final, recorded_at')
    .eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(1);
  return LEVEL_BANDS[data?.[0]?.nivel_final]?.label || '';
}
