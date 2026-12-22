// Formulário da Recuperação, igual no app e no painel. Só mudam as classes de estilo.
import { FIELDS, KINDS, todayIso, activityLink } from './recoveryStats.js';

const APP = { card: 'ex-card', title: 'ex-name', label: 'form-label', input: 'load-input', button: 'send-btn', tab: 'logout-link', msg: 'login-message' };

// O aluno só cola o link e dá o esforço. Os outros números do treino são para o treinador (full).
const fieldsFor = (kind, full) => (kind === 'treino' && !full ? FIELDS.treino.filter(f => f.key === 'rpe') : FIELDS[kind]);

// Esforço em um toque (só no app do aluno).
const effortHtml = (css) => `<div style="margin-top:4px;"><label class="${css.label}">Quão pesado foi? (0 leve, 10 máximo)</label>
  <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:6px;">${Array.from({ length: 11 }, (_, i) => `<button type="button" data-rc-rpe="${i}" style="padding:10px 0;border-radius:8px;border:1.5px solid var(--border2);background:var(--black3);color:var(--text);font-weight:700;font-size:14px;cursor:pointer;">${i}</button>`).join('')}</div>
  <input type="hidden" id="rc-rpe"></div>`;

// Marca o número tocado. Devolve true quando o clique era no esforço.
export function pickEffort(root, target) {
  const chip = target.closest('[data-rc-rpe]');
  if (!chip) return false;
  root.querySelector('#rc-rpe').value = chip.dataset.rcRpe;
  root.querySelectorAll('[data-rc-rpe]').forEach(b => {
    const on = b === chip;
    b.style.background = on ? 'var(--green)' : 'var(--black3)';
    b.style.color = on ? '#000' : 'var(--text)';
    b.setAttribute('aria-pressed', on);
  });
  return true;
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
      ${inp('type="text" id="rc-link" autocomplete="off" placeholder="O link aparece aqui"')}` : ''}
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
    if (!payload.activity_url) return { error: 'Não achei o link. Compartilhe o treino de novo e cole aqui (Garmin, Strava, Polar, Coros ou Suunto).' };
    filled++;
  }
  if (!filled && !note) return { error: kind === 'treino' ? 'Cole o link do treino ou marque o esforço.' : 'Preencha pelo menos um número.' };
  return { payload };
}
