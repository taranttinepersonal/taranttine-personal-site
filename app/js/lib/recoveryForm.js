// Formulário da Recuperação, igual no app e no painel. Só mudam as classes de estilo.
import { FIELDS, KINDS, BORG, todayIso, activityLink } from './recoveryStats.js';

const APP = { card: 'ex-card', title: 'ex-name', label: 'form-label', input: 'load-input', button: 'send-btn', tab: 'logout-link', msg: 'login-message' };

// O aluno só cola o link e dá o esforço. Os outros números do treino são para o treinador (full).
const fieldsFor = (kind, full) => (kind === 'treino' && !full ? FIELDS.treino.filter(f => f.key === 'rpe') : FIELDS[kind]);

// Esforço em um toque (só no app do aluno), na escala de Borg.
const borgColor = (i) => (i <= 3 ? '#4cc38a' : i <= 6 ? '#e0b94a' : i <= 8 ? '#e8863a' : '#e5484d');
const effortHtml = (css) => `<div style="margin-top:12px;"><label class="${css.label}">Quão pesado foi o treino todo? (escala de Borg)</label>
  <div style="display:flex;flex-direction:column;gap:5px;">${BORG.map((label, i) => `<button type="button" data-rc-rpe="${i}" aria-pressed="false" style="display:flex;align-items:center;gap:12px;text-align:left;padding:6px 10px;border-radius:8px;border:1.5px solid var(--border2);background:var(--black3);color:var(--text);font-size:14px;cursor:pointer;"><b style="flex:0 0 30px;padding:3px 0;border-radius:6px;background:${borgColor(i)};color:#000;text-align:center;">${i}</b><span>${label}</span></button>`).join('')}</div>
  <input type="hidden" id="rc-rpe"></div>`;

// Marca a linha tocada. Devolve true quando o clique era no esforço.
export function pickEffort(root, target) {
  const chip = target.closest('[data-rc-rpe]');
  if (!chip) return false;
  root.querySelector('#rc-rpe').value = chip.dataset.rcRpe;
  root.querySelectorAll('[data-rc-rpe]').forEach(b => {
    const on = b === chip;
    b.style.borderColor = on ? 'var(--green)' : 'var(--border2)';
    b.style.background = on ? 'rgba(0,184,148,.22)' : 'var(--black3)';
    b.style.fontWeight = on ? '700' : '400';
    b.setAttribute('aria-pressed', on);
  });
  return true;
}

// --- Link do treino ---
// O "Compartilhar" do relógio manda uma frase e o endereço. O campo fica só com o endereço, com um ✅.
const linkNote = (root, text, ok) => {
  const el = root.querySelector('#rc-link-note');
  if (el) { el.textContent = text; el.style.color = ok ? 'var(--green)' : '#e0b94a'; }
};
export function useLink(root, text) {
  const link = activityLink(text);
  if (!link) return false;
  root.querySelector('#rc-link').value = link;
  linkNote(root, '✅ Link reconhecido. Agora marque o esforço e toque em Enviar.', true);
  return true;
}
const NO_ADDRESS = 'Veio só a frase, sem o endereço do treino. Copie a parte que começa com https e cole aqui.';

// Botão "Colar": lê tudo que foi copiado, porque o endereço pode vir separado da frase.
async function clipboardText() {
  if (!navigator.clipboard.read) return navigator.clipboard.readText();
  const parts = [];
  for (const item of await navigator.clipboard.read()) {
    for (const type of ['text/uri-list', 'text/plain']) {
      if (item.types.includes(type)) parts.push(await (await item.getType(type)).text());
    }
  }
  return parts.join('\n');
}
export async function pasteLink(root) {
  try {
    if (!useLink(root, await clipboardText())) linkNote(root, NO_ADDRESS);
  } catch {
    root.querySelector('#rc-link').focus();
    linkNote(root, 'Toque no balão "Colar" que aparece na tela. Se não aparecer, segure o dedo no campo e escolha "Colar".');
  }
}

// Colar direto no campo (segurando o dedo) também limpa e confirma.
export function wireLinkField(root) {
  const box = root.querySelector('#rc-link');
  if (!box) return;
  box.addEventListener('paste', (ev) => {
    const data = ev.clipboardData;
    if (data && useLink(root, `${data.getData('text/uri-list')}\n${data.getData('text/plain')}`)) ev.preventDefault();
  });
  box.addEventListener('input', (ev) => {
    const pasted = ev.inputType === 'insertFromPaste' || /\s/.test(box.value.trim());
    if (pasted && !useLink(root, box.value)) linkNote(root, NO_ADDRESS);
    if (!box.value) linkNote(root, '');
  });
}

export function recoveryFormHtml(kind, css = APP, { full = false, date = todayIso() } = {}) {
  const inp = (attrs) => `<input class="${css.input}" ${attrs} style="margin:0;">`;
  const field = (f) => f.type === 'hm'
    ? `<div><label class="${css.label}">${f.label} (horas e minutos)</label><div style="display:flex;gap:6px;">${inp('type="number" inputmode="numeric" min="0" max="16" id="rc-h" placeholder="h"')}${inp('type="number" inputmode="numeric" min="0" max="59" id="rc-m" placeholder="min"')}</div></div>`
    : `<div><label class="${css.label}">${f.label}${f.hint ? ` (${f.hint})` : ''}</label>${inp(`type="number" inputmode="numeric" min="${f.min}" max="${f.max}" id="rc-${f.key}"`)}</div>`;
  return `
    <div style="display:flex;gap:14px;margin-bottom:12px;">
      ${Object.entries(KINDS).map(([k, l]) => `<button type="button" class="${css.tab}" data-rc-kind="${k}" style="${k === kind ? 'font-weight:700;color:var(--green);' : ''}">${l}</button>`).join('')}
    </div>
    <label class="${css.label}">Dia</label>${inp(`type="date" id="rc-date" value="${date}" max="${todayIso()}"`)}
    ${kind === 'treino' ? `<label class="${css.label}" style="margin-top:12px;">Link do treino</label>
      ${full ? '' : `<button type="button" class="${css.button}" data-rc-paste style="margin:0 0 8px;">📋 Colar o link do treino</button>`}
      <textarea class="${css.input}" id="rc-link" rows="2" autocomplete="off" placeholder="O link aparece aqui" style="margin:0;resize:none;font-family:inherit;line-height:1.4;word-break:break-all;"></textarea>
      <div id="rc-link-note" aria-live="polite" style="font-size:12.5px;line-height:1.45;margin-top:6px;"></div>` : ''}
    ${kind === 'treino' && !full ? effortHtml(css) : `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">${fieldsFor(kind, full).map(field).join('')}</div>`}
    <label class="${css.label}" style="margin-top:12px;">Observação (opcional)</label>${inp('type="text" id="rc-note" maxlength="300"')}
    <button type="button" class="${css.button}" id="rc-save" style="margin-top:14px;">Enviar</button>
    <div class="${css.msg}" id="rc-msg"></div>`;
}

// Lê o formulário. Devolve { payload } ou { error } com a frase para mostrar.
export function readRecoveryForm(root, kind, { full = false } = {}) {
  const val = (id) => root.querySelector(id)?.value.trim() ?? '';
  const payload = { kind, recorded_on: val('#rc-date') || todayIso() };
  let filled = 0;
  for (const f of fieldsFor(kind, full)) {
    if (f.type === 'hm') {
      const h = val('#rc-h'), m = val('#rc-m');
      if (!h && !m) continue;
      const total = Number(h || 0) + Number(m || 0) / 60;
      if (!(total >= f.min && total <= f.max) || Number(m || 0) > 59) return { error: 'Confira as horas de sono.' };
      payload[f.key] = Math.round(total * 100) / 100;
    } else {
      const raw = val(`#rc-${f.key}`);
      if (!raw) continue;
      const n = Math.round(Number(raw.replace(',', '.')));
      if (!(n >= f.min && n <= f.max)) return { error: `${f.label}: use um número de ${f.min} a ${f.max}.` };
      payload[f.key] = n;
    }
    filled++;
  }
  const note = val('#rc-note');
  if (note) payload.note = note;
  const link = val('#rc-link');
  if (link) {
    payload.activity_url = activityLink(link);
    if (!payload.activity_url) return { error: 'Não achei o endereço do treino. Cole a parte que começa com https (Garmin, Strava, Polar, Coros ou Suunto).' };
    filled++;
  }
  if (!filled && !note) return { error: kind === 'treino' ? 'Cole o link do treino ou marque o esforço.' : 'Preencha pelo menos um número.' };
  return { payload };
}
