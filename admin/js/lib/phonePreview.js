// Prévia em formato de celular: o treino ativo do cliente como ele vê no app.
// O desenho vem de app/js/lib/workoutView.js (o mesmo do app do aluno), dentro de um
// iframe pra usar o CSS do app sem misturar com o do painel. Só leitura: nada grava.
import { supabase } from '../../../app/js/supabaseClient.js';
import { fetchHistoryForProgram, fetchCompletions } from '../../../app/js/lib/loadHistory.js';
import { PROFILE_FIELDS, PROGRAM_FIELDS, fetchWorkoutStructure, heroHtml, tabsHtml, daysHtml } from '../../../app/js/lib/workoutView.js';

const SCREEN_W = 390, SCREEN_H = 800;   // "tela" do celular antes de reduzir
const MAX_SCALE = 0.74, MIN_SCALE = 0.56;
const STORE = 'pc_preview_oculta';

const SHELL = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app/css/tokens.css"><link rel="stylesheet" href="/app/css/app.css">
<style>
  html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }
  .check-circle, .load-input, .send-btn { pointer-events: none; }
  .pv-msg { padding: 120px 28px; text-align: center; color: var(--muted); font-size: 14px; line-height: 1.6; }
</style></head><body><div id="pv"><div class="pv-msg">Carregando o treino...</div></div></body></html>`;

export function createPhonePreview(host, clientId) {
  const wide = window.matchMedia('(min-width: 1000px)');
  // tela grande: aberta (a menos que ele tenha ocultado); celular: abre pelo botão
  let open = wide.matches ? localStorage.getItem(STORE) !== '1' : false;
  let dayId = null, html = null, seq = 0, frame = null;

  host.innerHTML = `
    <button type="button" class="admin-btn pc-pv-toggle"></button>
    <div class="pc-pv">
      <div class="pc-pv-phone">
        <div class="pc-pv-screen"><iframe title="Treino como o cliente vê no app" width="${SCREEN_W}" height="${SCREEN_H}"></iframe></div>
      </div>
      <div class="pc-pv-caption">Como o cliente vê no app</div>
    </div>`;
  const toggle = host.querySelector('.pc-pv-toggle');
  const box = host.querySelector('.pc-pv');
  frame = host.querySelector('iframe');
  frame.addEventListener('load', () => { wire(); draw(); });
  frame.srcdoc = SHELL;

  const doc = () => frame.contentDocument;

  function wire() {
    doc().addEventListener('click', (e) => {
      const tab = e.target.closest('.tab-btn');
      if (tab) { showDay(tab.dataset.day); return; }
      const gif = e.target.closest('[data-gif-toggle]');
      if (gif) {
        const b = doc().querySelector(`[data-gif-box="${gif.dataset.gifToggle}"]`);
        const visible = b.style.display !== 'none';
        b.style.display = visible ? 'none' : 'block';
        gif.textContent = visible ? '▶ Ver execução' : '▼ Fechar';
      }
    });
    doc().addEventListener('focusin', (e) => { if (e.target.matches('.load-input')) e.target.blur(); });
  }

  // escreve o conteúdo mantendo o treino escolhido e a posição da rolagem
  function draw() {
    const root = doc()?.getElementById('pv');
    if (!root || html == null) return;
    const y = doc().scrollingElement?.scrollTop || 0;
    root.innerHTML = html;
    root.querySelectorAll('.load-input').forEach(i => { i.readOnly = true; i.tabIndex = -1; });
    if (dayId && root.querySelector(`#day-${CSS.escape(dayId)}`)) activate(dayId);
    doc().scrollingElement.scrollTop = y;
  }

  function activate(id) {
    const d = doc(), content = d?.getElementById(`day-${id}`);
    if (!content) return;
    d.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.day === id));
    d.querySelectorAll('.tab-content').forEach(t => t.classList.toggle('active', t === content));
  }

  function showDay(id) { dayId = id; activate(id); }

  async function load() {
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
    toggle.textContent = open ? 'Ocultar prévia' : '📱 Ver como o cliente vê';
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
    supabase.from('profiles').select(PROFILE_FIELDS).eq('id', clientId).single(),
    supabase.from('workout_programs').select(PROGRAM_FIELDS).eq('client_id', clientId).eq('is_active', true).maybeSingle(),
  ]);
  if (e1 || e2) throw e1 || e2;
  if (!program) return '<div class="pv-msg">Nenhuma ficha ativa.</div>';
  const structure = await fetchWorkoutStructure(program.id);
  const ids = structure.workoutExercises.map(we => we.id);
  const [history, done] = await Promise.all([fetchHistoryForProgram(clientId, ids), fetchCompletions(clientId, ids)]);
  return `${heroHtml(profile, program)}${tabsHtml(structure.days)}<div class="main">${daysHtml(structure, history, done, profile?.show_gifs !== false)}</div>`;
}
