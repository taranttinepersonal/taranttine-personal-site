// Ficha de treino no visual do modelo que aparece no site (demo-relatorio.html),
// com os dados reais do aluno. Usada pela prévia em celular do painel.

export const FICHA_CSS = `
  body { margin: 0; padding: 0; background: var(--black2); }
  html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }
  .doc { padding: 26px 18px 30px; color: var(--text); }
  .hd { text-align: center; padding-bottom: 18px; border-bottom: 1px solid var(--border); margin-bottom: 18px; }
  .hd img { width: 56px; height: 56px; border-radius: 50%; margin-bottom: 8px; }
  .brand { font-family: 'Barlow Condensed', sans-serif; font-weight: 900; font-size: 20px; letter-spacing: .04em; color: var(--white); }
  .brand-sub { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .1em; margin-top: 4px; }
  .who { display: flex; justify-content: space-around; flex-wrap: wrap; gap: 12px; margin-bottom: 8px; }
  .who div { display: flex; flex-direction: column; align-items: center; text-align: center; max-width: 100%; }
  .who span { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .who b { font-size: 15px; color: var(--white); margin-top: 2px; }
  .wk-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 16px; }
  .wk-tab-btn { flex: 1 1 calc(50% - 8px); padding: 10px 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--black3); color: var(--muted); font: 700 12.5px 'Inter', sans-serif; cursor: pointer; }
  .wk-tab-btn.active { background: var(--green); color: var(--black); border-color: var(--green); }
  .wk-day { display: none; } .wk-day.active { display: block; }
  .sec { font-family: 'Barlow Condensed', sans-serif; font-size: 14px; font-weight: 800; text-transform: uppercase; color: var(--green); margin: 18px 0 10px; }
  .sec:first-child { margin-top: 0; }
  .group-label { font-size: 11px; font-weight: 700; color: var(--green); margin: 4px 0 8px; }
  .card { background: var(--black3); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 10px; }
  .name { font-weight: 700; font-size: 14px; color: var(--white); }
  .muscle { font-size: 10.5px; color: var(--muted); }
  .check { width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--border); display: flex; align-items: center; justify-content: center; font-size: 13px; color: var(--faint); flex: none; }
  .check.done { background: var(--green); border-color: var(--green); color: var(--black); }
  .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
  .stat { background: var(--black2); border-radius: 6px; padding: 6px 3px; text-align: center; display: flex; flex-direction: column; justify-content: center; }
  .stat b { font-size: 13px; color: var(--white); overflow-wrap: anywhere; }
  .stat b.long { font-size: 10.5px; line-height: 1.25; }
  .stat span { font-size: 9px; color: var(--muted); text-transform: uppercase; letter-spacing: .03em; margin-top: 1px; }
  .tip { font-size: 11.5px; color: var(--muted); background: var(--black2); border-radius: 6px; padding: 6px 8px; margin-top: 4px; }
  .gif { margin-top: 8px; border-radius: 8px; overflow: hidden; background: #fff; aspect-ratio: 1 / 1; }
  .gif img { display: block; width: 100%; height: 100%; object-fit: contain; }
  .note { font-size: 11.5px; color: #F0A500; background: rgba(240,165,0,.08); border: 1px solid rgba(240,165,0,.25); border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; }
  .pv-msg { padding: 120px 28px; text-align: center; color: var(--muted); font-size: 14px; line-height: 1.6; }
`;

export function fichaHtml({ name, goal, level, program, structure, done, gifUrl }) {
  const { days, sections, workoutExercises } = structure;
  const who = [['Cliente', name], ['Objetivo', goal], ['Nível', level]].filter(([, v]) => v);
  return `
    <div class="doc">
      <div class="hd">
        <img src="/app/icons/icon-192.png" alt="">
        <div class="brand">TARANTTINE PERSONAL</div>
        <div class="brand-sub">Ficha de Treino</div>
      </div>
      <div class="who">${who.map(([l, v]) => `<div><span>${l}</span><b>${esc(v)}</b></div>`).join('')}</div>
      ${program.health_note ? `<div class="note">⚠️ ${esc(program.health_note)}</div>` : ''}
      <div class="wk-tabs">
        ${days.map((d, i) => `<button type="button" class="wk-tab-btn${i === 0 ? ' active' : ''}" data-day="${d.id}">Treino ${esc(d.label)}${d.title ? ` · ${esc(d.title)}` : ''}</button>`).join('')}
      </div>
      ${days.map((d, i) => dayHtml(d, i, sections, workoutExercises, done, gifUrl)).join('') || '<div class="pv-msg">A ficha ainda não tem treinos.</div>'}
    </div>`;
}

function dayHtml(day, index, sections, exercises, done, gifUrl) {
  const mine = exercises.filter(e => e.workout_day_id === day.id);
  const blocks = sections.filter(s => s.workout_day_id === day.id).sort((a, b) => a.sort_order - b.sort_order);
  const inBlock = new Set(blocks.map(s => s.id));
  let html = `<div class="wk-day${index === 0 ? ' active' : ''}" id="day-${day.id}">`;
  for (const s of blocks) {
    const list = mine.filter(e => e.section_id === s.id);
    if (list.length) html += `<div class="sec">${esc(s.icon || '')} ${esc(s.title)}</div>${listHtml(list, done, gifUrl)}`;
  }
  html += listHtml(mine.filter(e => !inBlock.has(e.section_id)), done, gifUrl);
  return html + '</div>';
}

// marca onde começa uma série conjugada ou um circuito
function listHtml(list, done, gifUrl) {
  return list.map((ex, i) => {
    const g = ex.superset_group;
    let label = '';
    if (g && list[i - 1]?.superset_group !== g && list[i + 1]?.superset_group === g) {
      const group = list.slice(i).filter(e => e.superset_group === g);
      label = group.slice(0, -1).some(e => e.rest_seconds)
        ? '<div class="group-label">🔁 Circuito, com descanso entre os exercícios</div>'
        : '<div class="group-label">🔗 Série conjugada, sem descanso entre os exercícios</div>';
    }
    return label + cardHtml(ex, done.has(ex.id), gifUrl);
  }).join('');
}

function cardHtml(ex, isDone, gifUrl) {
  const muscle = ex.display_group || ex.exercises?.muscle_groups?.name || '';
  const gif = gifUrl && ex.exercises?.gif_path ? gifUrl(ex.exercises.gif_path) : null;
  const method = /^convencional$/i.test((ex.method || '').trim()) ? 'Convenc.' : (ex.method || '—');
  const stat = (value, label) => `<div class="stat"><b${String(value).length > 9 ? ' class="long"' : ''}>${esc(value)}</b><span>${label}</span></div>`;
  return `
    <div class="card">
      <div class="head">
        <div><div class="name">${esc(ex.exercises?.name || '')}</div><span class="muscle">${esc(muscle)}</span></div>
        <div class="check${isDone ? ' done' : ''}">✓</div>
      </div>
      <div class="stats">
        ${stat(ex.sets || '—', 'Séries')}
        ${stat(ex.reps || '—', 'Reps')}
        ${stat(ex.rest_seconds ? `${ex.rest_seconds}s` : '—', 'Descanso')}
        ${stat(method, 'Método')}
      </div>
      ${ex.tip ? `<div class="tip">💡 ${esc(ex.tip)}</div>` : ''}
      ${gif ? `<div class="gif"><img src="${esc(gif)}" alt="${esc(ex.exercises.name)}" loading="lazy"></div>` : ''}
    </div>`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
