// Formulário da Recuperação, igual no app e no painel. Só mudam as classes de estilo.
import { FIELDS, KINDS, todayIso } from './recoveryStats.js';

const APP = { card: 'ex-card', title: 'ex-name', label: 'form-label', input: 'load-input', button: 'send-btn', tab: 'logout-link', msg: 'login-message' };

export function recoveryFormHtml(kind, css = APP) {
  const inp = (attrs) => `<input class="${css.input}" ${attrs} style="margin:0;">`;
  const field = (f) => f.type === 'hm'
    ? `<div><label class="${css.label}">${f.label} (horas e minutos)</label><div style="display:flex;gap:6px;">${inp('type="number" inputmode="numeric" min="0" max="16" id="rc-h" placeholder="h"')}${inp('type="number" inputmode="numeric" min="0" max="59" id="rc-m" placeholder="min"')}</div></div>`
    : `<div><label class="${css.label}">${f.label}${f.hint ? ` (${f.hint})` : ''}</label>${inp(`type="number" inputmode="numeric" min="${f.min}" max="${f.max}" id="rc-${f.key}"`)}</div>`;
  return `
    <div style="display:flex;gap:14px;margin-bottom:12px;">
      ${Object.entries(KINDS).map(([k, l]) => `<button type="button" class="${css.tab}" data-rc-kind="${k}" style="${k === kind ? 'font-weight:700;color:var(--green);' : ''}">${l}</button>`).join('')}
    </div>
    <label class="${css.label}">Dia</label>${inp(`type="date" id="rc-date" value="${todayIso()}" max="${todayIso()}"`)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">${FIELDS[kind].map(field).join('')}</div>
    <label class="${css.label}" style="margin-top:12px;">Print do relógio (opcional)</label>
    <input type="file" accept="image/*" id="rc-file" style="font-size:12px;color:var(--muted);max-width:100%;">
    <label class="${css.label}" style="margin-top:12px;">Observação (opcional)</label>${inp('type="text" id="rc-note" maxlength="300"')}
    <button type="button" class="${css.button}" id="rc-save" style="margin-top:14px;">Enviar</button>
    <div class="${css.msg}" id="rc-msg"></div>`;
}

// Lê o formulário. Devolve { payload, file } ou { error } com a frase para mostrar.
export function readRecoveryForm(root, kind) {
  const val = (id) => root.querySelector(id)?.value.trim() ?? '';
  const payload = { kind, recorded_on: val('#rc-date') || todayIso() };
  let filled = 0;
  for (const f of FIELDS[kind]) {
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
  const file = root.querySelector('#rc-file')?.files?.[0] || null;
  if (file && file.size > 15 * 1024 * 1024) return { error: 'A imagem passa de 15 MB. Mande um print no lugar da foto.' };
  if (!filled && !file && !note) return { error: 'Preencha pelo menos um número ou anexe o print.' };
  return { payload, file };
}
