// Cronômetro de descanso flutuante. Fica fora de #app-root, por isso continua contando quando a aba muda.
// A contagem guarda o horário do fim (não soma segundos): tela bloqueada ou página recarregada não atrasam o tempo.
// Qualquer tela pode iniciar com um botão <button data-rest-start="60" data-rest-label="Agachamento">.
const CFG_KEY = 'tp_rest_cfg', STATE_KEY = 'tp_rest_state';
export const DEFAULTS = { sound: 'bipe', volume: 80, loud: false, warn: 10, size: 'm', favs: [30, 45, 60, 90, 120], flash: true, awake: true, where: 'sempre', pos: { x: 1, y: 0.78 } };
export const MIN = 5, MAX = 900, OVER_LIMIT = 600; // segundos
const SIZES = { p: 58, m: 72, g: 92 };
const SOUNDS = { bipe: 'Bipe', sino: 'Sino', apito: 'Apito', nenhum: 'Sem som' };

export const clampSec = (n) => Math.min(MAX, Math.max(MIN, Math.round(Number(n) || 0)));
export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export function parseFavs(text) {
  const list = (String(text).match(/\d+/g) || []).map(Number).filter(n => n >= MIN && n <= MAX);
  return [...new Set(list)].sort((a, b) => a - b).slice(0, 6);
}
// o que mostrar agora: fase, texto e fração que falta
export function view(st, now, warn) {
  if (st.status === 'idle') return { phase: 'idle', text: clock(st.total), frac: 1 };
  const ms = st.status === 'pause' ? st.left : st.endAt - now;
  if (ms <= 0) return { phase: 'done', text: `+${clock(Math.floor(-ms / 1000))}`, frac: 0, over: -ms / 1000 };
  const s = Math.ceil(ms / 1000);
  return { phase: st.status === 'pause' ? 'pause' : s <= warn ? 'warn' : 'run', text: clock(s), frac: Math.min(1, ms / (st.total * 1000)) };
}

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let ui = null;

// ---- som ----
let ctx = null;
function wakeAudio(cfg) { // precisa acontecer dentro de um toque: o Safari só libera o som assim
  try {
    if (navigator.audioSession) navigator.audioSession.type = cfg.loud ? 'playback' : 'transient';
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* aparelho sem som */ }
}
function tone(freq, at, dur, gain, type = 'sine', wobble = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.value = freq;
  if (wobble) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 28; lg.gain.value = wobble; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
async function play(cfg, kind) {
  if (cfg.sound === 'nenhum' || !cfg.volume) return;
  wakeAudio(cfg); if (!ctx) return;
  try {
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]);
    const v = (cfg.volume / 100) ** 1.5 * 0.9;
    if (kind === 'warn') { tone(660, 0, 0.14, v * 0.5); return; }
    if (cfg.sound === 'sino') { for (const at of [0, 0.9]) { tone(1047, at, 1.1, v * 0.7); tone(2093, at, 0.6, v * 0.25); } }
    else if (cfg.sound === 'apito') { for (const at of [0, 0.45]) tone(2300, at, 0.36, v * 0.6, 'triangle', 90); }
    else for (const at of [0, 0.22, 0.44, 0.9, 1.12, 1.34]) tone(988, at, 0.16, v * 0.6, 'square');
  } catch { /* sem som */ }
}

export function startRest(seconds, label = '') { mountRestTimer(); ui.start(seconds, label); }

export function mountRestTimer() {
  if (ui) { ui.place(); return; }
  const cfg = { ...DEFAULTS, ...read(CFG_KEY) };
  if (!SOUNDS[cfg.sound]) cfg.sound = DEFAULTS.sound;
  if (!SIZES[cfg.size]) cfg.size = DEFAULTS.size;
  if (!Array.isArray(cfg.favs) || !cfg.favs.length) cfg.favs = DEFAULTS.favs;
  const st = { status: 'idle', total: 60, endAt: 0, left: 0, label: '', warned: false, rang: false, ...read(STATE_KEY) };
  st.total = clampSec(st.total); st.base = clampSec(st.base || st.total); // base: o tempo combinado; total: o desta contagem, com os +15
  let timer = 0, lock = null, phase = '';

  const box = document.createElement('div');
  box.className = 'rt'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Cronômetro de descanso');
  box.innerHTML = `<button type="button" class="rt-main"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle class="rt-ring" cx="50" cy="50" r="45" pathLength="100"/></svg><span class="rt-time" aria-hidden="true"></span><span class="rt-hint" aria-hidden="true"></span></button>
    <button type="button" class="rt-more" aria-label="Tempos e ajustes do cronômetro" aria-expanded="false">⋯</button>`;
  const panel = document.createElement('div'); panel.className = 'rt-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Tempos e ajustes do cronômetro');
  const flash = document.createElement('div'); flash.className = 'rt-flash'; flash.hidden = true;
  const live = document.createElement('div'); live.className = 'rt-live'; live.setAttribute('aria-live', 'polite');
  document.body.append(flash, box, panel, live);
  const main = box.querySelector('.rt-main'), more = box.querySelector('.rt-more'), time = box.querySelector('.rt-time'), hint = box.querySelector('.rt-hint'), ring = box.querySelector('.rt-ring');

  const saveCfg = () => write(CFG_KEY, cfg), saveState = () => write(STATE_KEY, st);

  // ---- tela acesa ----
  async function keepAwake() {
    const want = cfg.awake && st.status === 'run' && !document.hidden;
    try {
      if (want && !lock) { const l = await navigator.wakeLock?.request('screen'); if (!l) return; lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); if (st.status !== 'run') keepAwake(); }
      else if (!want && lock) { const l = lock; lock = null; await l.release(); }
    } catch { /* aparelho não deixa manter acesa */ }
  }

  // ---- contagem ----
  function set(next) {
    Object.assign(st, next); saveState(); clearInterval(timer); timer = 0;
    if (st.status === 'run') timer = setInterval(tick, 200);
    keepAwake(); tick(); place();
  }
  function start(seconds, label = '', base = seconds) { wakeAudio(cfg); const total = clampSec(seconds); set({ status: 'run', total, base: clampSec(base), endAt: Date.now() + total * 1000, label, warned: total <= cfg.warn, rang: false }); }
  const reset = () => set({ status: 'idle', left: 0, total: st.base });
  function toggle() {
    const v = view(st, Date.now(), cfg.warn);
    if (v.phase === 'idle') start(st.total, st.label);
    else if (v.phase === 'done') reset();
    else if (v.phase === 'pause') { wakeAudio(cfg); set({ status: 'run', endAt: Date.now() + st.left }); }
    else set({ status: 'pause', left: Math.max(1, st.endAt - Date.now()) });
  }
  function adjust(d) {
    const v = view(st, Date.now(), cfg.warn);
    if (v.phase === 'idle') { const total = clampSec(st.total + d); set({ total, base: total }); return; }
    if (v.phase === 'done') { if (d > 0) start(d, st.label, st.base); return; } // acabou e quer mais um pouco
    const left = Math.min(MAX * 1000, Math.max(1000, (v.phase === 'pause' ? st.left : st.endAt - Date.now()) + d * 1000));
    set({ ...(v.phase === 'pause' ? { left } : { endAt: Date.now() + left }), total: Math.max(st.total, Math.ceil(left / 1000)), warned: left <= cfg.warn * 1000 });
  }
  function tick() {
    const v = view(st, Date.now(), cfg.warn);
    if (v.phase === 'done' && v.over > OVER_LIMIT) { reset(); return; }
    time.textContent = v.text; time.classList.toggle('long', v.text.length > 4); ring.style.strokeDashoffset = String(100 - v.frac * 100);
    if (v.phase === 'warn' && !st.warned) { st.warned = true; saveState(); play(cfg, 'warn'); }
    if (v.phase === 'done' && !st.rang) {
      st.rang = true; saveState();
      if (v.over < 60) { play(cfg, 'end'); try { navigator.vibrate?.([300, 120, 300]); } catch { /* sem vibração */ } }
      live.textContent = 'Descanso acabou';
    }
    flash.hidden = !(cfg.flash && v.phase === 'done' && v.over < 6);
    if (v.phase === phase) return;
    phase = v.phase; box.dataset.phase = phase; if (phase !== 'done') live.textContent = '';
    hint.textContent = { idle: 'iniciar', run: 'pausar', warn: 'pausar', pause: 'pausado', done: 'parar' }[phase];
    main.setAttribute('aria-label', { idle: `Iniciar descanso de ${st.total} segundos`, run: 'Pausar descanso', warn: 'Pausar descanso', pause: 'Continuar descanso', done: 'Descanso acabou. Parar aviso' }[phase]);
    head();
  }

  // ---- posição: guardada em proporção da tela, para valer em pé e deitado ----
  const room = () => ({ w: Math.max(0, document.documentElement.clientWidth - box.offsetWidth - 16), h: Math.max(0, window.innerHeight - box.offsetHeight - 16) });
  function place() {
    const path = location.hash.slice(1) || '/', login = path.startsWith('/login');
    if (login && st.status !== 'idle') { st.status = 'idle'; st.total = st.base; clearInterval(timer); saveState(); keepAwake(); phase = ''; tick(); }
    box.hidden = login || (cfg.where === 'treino' && st.status === 'idle' && panel.hidden && !path.startsWith('/presencia'));
    if (box.hidden) { closePanel(); return; }
    box.style.setProperty('--rt', `${SIZES[cfg.size]}px`);
    const r = room(); box.style.left = `${8 + cfg.pos.x * r.w}px`; box.style.top = `${8 + cfg.pos.y * r.h}px`;
    if (!panel.hidden) placePanel();
  }
  function moveTo(left, top) {
    const r = room(), part = (v, max) => (max ? Math.min(1, Math.max(0, (v - 8) / max)) : 0);
    cfg.pos = { x: part(left, r.w), y: part(top, r.h) }; place();
  }
  let drag = null, moved = false;
  box.addEventListener('pointerdown', (e) => { if (e.button || drag) return; moved = false; const b = box.getBoundingClientRect(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: b.left, t: b.top, on: false }; });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on && Math.hypot(dx, dy) < 8) return;
    if (!drag.on) { drag.on = true; moved = true; closePanel(); box.classList.add('drag'); try { box.setPointerCapture(drag.id); } catch { /* segue sem captura */ } }
    moveTo(drag.l + dx, drag.t + dy);
  });
  const drop = (e) => { if (!drag || e.pointerId !== drag.id) return; if (drag.on) { box.classList.remove('drag'); saveCfg(); setTimeout(() => { moved = false; }, 60); } drag = null; };
  window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop);
  box.addEventListener('click', (e) => {
    if (moved) { moved = false; return; } // soltou depois de arrastar: não conta como toque
    if (e.target.closest('.rt-more')) { if (panel.hidden) openPanel(); else closePanel(); } else if (e.target.closest('.rt-main')) toggle();
  });
  main.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (!d) return;
    e.preventDefault(); const b = box.getBoundingClientRect(); moveTo(b.left + d[0], b.top + d[1]); saveCfg();
  });

  // ---- painel ----
  const opt = (map, cur) => Object.entries(map).map(([k, t]) => `<option value="${k}" ${String(cur) === k ? 'selected' : ''}>${t}</option>`).join('');
  const favs = () => cfg.favs.map(s => `<button type="button" data-fav="${s}">${s < 60 || s % 60 ? `${s} s` : `${s / 60} min`}</button>`).join('');
  function head() { const h = panel.querySelector('.rt-label'); if (h) h.textContent = st.label || 'Descanso'; }
  function openPanel() {
    const check = (k, text, note = '') => `<label class="rt-check"><input type="checkbox" data-cfg="${k}" ${cfg[k] ? 'checked' : ''}><span>${text}${note ? `<small>${note}</small>` : ''}</span></label>`;
    panel.innerHTML = `<div class="rt-head"><b class="rt-label">${esc(st.label || 'Descanso')}</b><button type="button" data-do="close" aria-label="Fechar">✕</button></div>
      <div class="rt-favs">${favs()}</div>
      <div class="rt-row"><button type="button" data-do="minus">−15 s</button><button type="button" data-do="plus">+15 s</button><button type="button" data-do="reset">Zerar</button></div>
      <details><summary>Ajustes</summary>
        <label>Som no fim<span class="rt-pair"><select data-cfg="sound">${opt(SOUNDS, cfg.sound)}</select><button type="button" data-do="test">Ouvir</button></span></label>
        <label>Volume<input type="range" min="10" max="100" step="5" data-cfg="volume" value="${cfg.volume}"></label>
        <label>Aviso antes do fim<select data-cfg="warn">${opt({ 0: 'Sem aviso', 5: '5 segundos', 10: '10 segundos', 15: '15 segundos' }, cfg.warn)}</select></label>
        <label>Tamanho do botão<select data-cfg="size">${opt({ p: 'Pequeno', m: 'Médio', g: 'Grande' }, cfg.size)}</select></label>
        <label>Onde aparece<select data-cfg="where">${opt({ sempre: 'Em todas as abas', treino: 'Só em Presenciais ou contando' }, cfg.where)}</select></label>
        <label>Meus tempos, em segundos<input type="text" inputmode="text" data-cfg="favs" value="${cfg.favs.join(', ')}"><small>Até 6 tempos, de ${MIN} a ${MAX}, separados por vírgula.</small></label>
        ${check('flash', 'Piscar a borda da tela no fim')}
        ${'wakeLock' in navigator ? check('awake', 'Manter a tela acesa contando') : ''}
        ${navigator.audioSession ? check('loud', 'Tentar tocar com o iPhone no silencioso', 'Pode pausar a música do aparelho.') : ''}
      </details>`;
    panel.hidden = false; more.setAttribute('aria-expanded', 'true'); placePanel();
    panel.querySelector('details').addEventListener('toggle', placePanel);
  }
  function closePanel() { if (panel.hidden) return; panel.hidden = true; more.setAttribute('aria-expanded', 'false'); if (panel.contains(document.activeElement)) more.focus(); }
  function placePanel() {
    if (panel.hidden) return;
    const b = box.getBoundingClientRect(), W = document.documentElement.clientWidth, H = window.innerHeight, up = b.top - 16, down = H - b.bottom - 16;
    if (Math.max(up, down) < 260) { // celular deitado: abre ao lado, com a altura toda
      panel.style.maxHeight = `${H - 16}px`; panel.style.top = '8px';
      panel.style.left = `${Math.max(8, Math.min(W - panel.offsetWidth - 8, b.left > W / 2 ? b.left - 8 - panel.offsetWidth : b.right + 8))}px`; return;
    }
    panel.style.maxHeight = 'none'; const need = panel.scrollHeight + 2, below = down >= need || down >= up;
    const h = Math.min(need, below ? down : up); panel.style.maxHeight = `${Math.max(150, h)}px`;
    panel.style.left = `${Math.max(8, Math.min(W - panel.offsetWidth - 8, b.right - panel.offsetWidth))}px`;
    panel.style.top = `${Math.max(8, below ? b.bottom + 8 : b.top - 8 - panel.offsetHeight)}px`;
  }
  panel.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]'); if (fav) { start(Number(fav.dataset.fav), st.status === 'idle' ? '' : st.label); closePanel(); return; }
    const act = e.target.closest('[data-do]')?.dataset.do; if (!act) return;
    ({ close: closePanel, minus: () => adjust(-15), plus: () => adjust(15), reset, test: () => play(cfg, 'end') })[act]();
  });
  panel.addEventListener('change', (e) => {
    const k = e.target.dataset.cfg; if (!k) return;
    if (k === 'favs') { const list = parseFavs(e.target.value); if (list.length) cfg.favs = list; e.target.value = cfg.favs.join(', '); panel.querySelector('.rt-favs').innerHTML = favs(); }
    else cfg[k] = e.target.type === 'checkbox' ? e.target.checked : ['warn', 'volume'].includes(k) ? Number(e.target.value) : e.target.value;
    saveCfg(); keepAwake(); tick(); place();
  });
  document.addEventListener('pointerdown', (e) => {
    if (st.status === 'run' && ctx && ctx.state !== 'running') wakeAudio(cfg);
    if (!panel.hidden && !panel.contains(e.target) && !box.contains(e.target)) { closePanel(); place(); }
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { closePanel(); place(); } });
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-rest-start]'); if (b) start(Number(b.dataset.restStart) || st.base, b.dataset.restLabel || ''); });
  document.addEventListener('visibilitychange', () => { keepAwake(); if (!document.hidden) tick(); });
  window.addEventListener('resize', place); window.addEventListener('hashchange', place);

  ui = { place, start };
  place(); set({}); // retoma a contagem se a página foi recarregada
}
