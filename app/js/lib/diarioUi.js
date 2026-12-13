import { DIARY, FIELDS, localISO, shiftDay, fastHours, windowHours, fetchDiary, saveDiary, summarize } from './diario.js';

// Tela do diário, igual no app (aluno) e no painel (treinador lançando pelo
// aluno). Estilos próprios, para funcionar com o CSS do app e do painel.
const STYLE = `
.dr { display: grid; gap: 12px; color: var(--text, #e6e6e6); }
.dr .dr-card { background: var(--black2, #141416); border: 1px solid var(--border, #2a2a2d); border-radius: 14px; padding: 16px; }
.dr .dr-title { font-weight: 700; color: var(--white, #fff); font-size: 15px; margin-bottom: 12px; }
.dr .dr-q { margin-bottom: 14px; } .dr .dr-q:last-child { margin-bottom: 0; }
.dr .dr-label { font-size: 14px; margin-bottom: 8px; }
.dr .dr-opts { display: flex; flex-wrap: wrap; gap: 6px; }
.dr .dr-opt { font-size: 12.5px; padding: 8px 11px; border-radius: 12px; border: 1px solid var(--border2, #33333a); background: var(--black3, #1b1b1f); color: var(--text, #e6e6e6); cursor: pointer; font-family: inherit; }
.dr .dr-opt.sel { border-color: #00B894; background: rgba(0,184,148,.14); color: #fff; }
.dr .dr-in { width: 100%; background: var(--black3, #1b1b1f); border: 1.5px solid var(--border2, #33333a); border-radius: 8px; padding: 10px; color: var(--text, #e6e6e6); font: inherit; font-size: 16px; }
.dr .dr-link { background: none; border: 0; color: var(--muted, #9a9a9a); cursor: pointer; font: inherit; font-size: 13px; padding: 4px; }
.dr .dr-link.on { color: #00B894; font-weight: 700; }
.dr .dr-save { width: 100%; padding: 14px; border-radius: 12px; border: 0; background: #00B894; color: #06110d; font: inherit; font-weight: 800; font-size: 15px; cursor: pointer; }
.dr .dr-msg { font-size: 13px; color: var(--muted, #9a9a9a); min-height: 1em; }
.dr .dr-nav { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.dr .dr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.dr .dr-cell { border: 1px solid var(--border2, #33333a); border-radius: 10px; padding: 8px 10px; display: grid; gap: 1px; }
.dr .dr-cell span { font-size: 11px; color: var(--muted, #9a9a9a); }
.dr .dr-cell b { font-size: 18px; color: var(--white, #fff); font-variant-numeric: tabular-nums; }
.dr .dr-cell small { font-size: 10.5px; color: var(--faint, #777); }
.dr .dr-day { display: grid; gap: 2px; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid var(--border2, #33333a); padding: 8px 0; color: var(--text, #e6e6e6); cursor: pointer; font-family: inherit; }
.dr .dr-day:last-child { border-bottom: 0; }
.dr .dr-day b { font-size: 13px; color: var(--white, #fff); text-transform: capitalize; }
.dr .dr-day span { font-size: 12px; color: var(--muted, #9a9a9a); }
.dr .dr-day.sel b { color: #00B894; }
`;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = v => (v == null ? '—' : v.toFixed(1).replace('.', ','));
const fmt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });

export async function mountDiario(root, { clientId, mode = 'app' }) {
  if (!document.getElementById('dr-style')) {
    const st = document.createElement('style'); st.id = 'dr-style'; st.textContent = STYLE; document.head.appendChild(st);
  }
  root.innerHTML = `<div class="dr"><div class="dr-msg">Carregando...</div></div>`;
  let rows = await fetchDiary(clientId);
  if (rows === null) { root.innerHTML = `<div class="dr"><div class="dr-msg">Não consegui carregar o diário.${mode === 'admin' ? ' Confira se o comando do banco 0050 foi rodado.' : ' Tente de novo em instantes.'}</div></div>`; return; }
  let day = localISO();
  let period = 7;
  let ans = {};
  const byDate = () => Object.fromEntries(rows.map(r => [r.data, r.respostas || {}]));
  const load = () => { ans = { ...(byDate()[day] || {}) }; };
  load();

  function field(f) {
    const v = ans[f.key];
    if (f.type === 'choice' || f.type === 'scale') return `<div class="dr-opts">${f.options.map((o, i) => {
      const val = f.type === 'scale' ? String(i + 1) : o;
      return `<button class="dr-opt ${String(v) === val ? 'sel' : ''}" data-q="${f.key}" data-v="${esc(val)}">${esc(o)}</button>`;
    }).join('')}</div>`;
    if (f.type === 'multi') return `<div class="dr-opts">${f.options.map(o => `<button class="dr-opt ${(v || []).includes(o) ? 'sel' : ''}" data-m="${f.key}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    if (f.type === 'time') return `<input class="dr-in" type="time" data-in="${f.key}" value="${esc(v || '')}">`;
    if (f.type === 'number') return `<input class="dr-in" type="number" step="0.1" inputmode="decimal" data-in="${f.key}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}">`;
    return `<textarea class="dr-in" rows="2" data-in="${f.key}">${esc(v || '')}</textarea>`;
  }

  function summaryHtml() {
    const s = summarize(rows, period);
    const cell = (label, value, sub = '') => `<div class="dr-cell"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    return `<div class="dr-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div class="dr-title" style="margin:0;">📊 Resumo</div>
        <div style="display:flex;gap:6px;">${[7, 30].map(p => `<button class="dr-link ${p === period ? 'on' : ''}" data-period="${p}">${p} dias</button>`).join('')}</div>
      </div>
      ${s.dias ? `<div class="dr-grid">
        ${cell('Dias registrados', s.dias)}
        ${cell('Base animal 80%+', `${s.baseAnimal80}/${s.dias}`)}
        ${cell('Doces', s.doces)}
        ${cell('Treinos', s.treinos)}
        ${cell('Jejum noturno médio', s.jejumMedio == null ? '—' : `${n1(s.jejumMedio)} h`)}
        ${cell('Dias com jejum 16 h+', s.diasJejumLongo)}
        ${cell('Força · jejum 16 h+', n1(s.forcaJejumLongo), 'de 1 a 5')}
        ${cell('Força · outros dias', n1(s.forcaOutros), 'de 1 a 5')}
        ${cell('Energia', n1(s.energia), 'de 1 a 5')}
        ${cell('Sono', s.sono_h == null ? '—' : `${n1(s.sono_h)} h`, `qualidade ${n1(s.sono_q)}`)}
        ${cell('Fome', n1(s.fome), 'de 1 a 5')}
        ${cell('Humor', n1(s.humor), 'de 1 a 5')}
      </div>` : '<div style="font-size:13px;color:var(--muted);">Ainda não há dias registrados nesse período.</div>'}
    </div>`;
  }

  function historyHtml() {
    const map = byDate();
    const last = rows.slice(0, 14);
    if (!last.length) return '';
    return `<div class="dr-card"><div class="dr-title">🗓 Últimos dias</div>
      ${last.map(x => {
        const r = x.respostas || {}, j = fastHours(r, map[shiftDay(x.data, -1)]);
        const bits = [r.base_animal, r.refeicoes && `${r.refeicoes} ref.`, j != null && `jejum ${n1(j)} h`, r.doce && r.doce !== 'Não' && `doce ${r.doce}`, r.treino, r.forca && `força ${r.forca}/5`, r.energia && `energia ${r.energia}/5`].filter(Boolean);
        return `<button class="dr-day ${x.data === day ? 'sel' : ''}" data-day="${x.data}"><b>${fmt(x.data)}</b><span>${esc(bits.join(' · '))}</span></button>`;
      }).join('')}</div>`;
  }

  function render() {
    const map = byDate();
    const j = fastHours(ans, map[shiftDay(day, -1)]), w = windowHours(ans);
    root.innerHTML = `<div class="dr">
        <div class="dr-card dr-nav">
          <button class="dr-link" data-shift="-1">‹ Anterior</button>
          <div style="text-align:center;"><b style="color:var(--white, #fff);">${day === localISO() ? 'Hoje' : fmt(day)}</b>
            <div style="font-size:12px;color:var(--muted, #9a9a9a);">${map[day] ? 'registrado · pode editar' : 'sem registro ainda'}</div></div>
          <button class="dr-link" data-shift="1" ${day >= localISO() ? 'disabled style="opacity:.3"' : ''}>Próximo ›</button>
        </div>
        ${(j != null || w != null) ? `<div class="dr-card" style="font-size:13px;color:var(--muted, #9a9a9a);">${j != null ? `🌙 Jejum desde ontem: <b style="color:var(--white, #fff);">${n1(j)} h</b>` : ''}${j != null && w != null ? ' · ' : ''}${w != null ? `⏱ Janela de alimentação: <b style="color:var(--white, #fff);">${n1(w)} h</b>` : ''}</div>` : ''}
        ${DIARY.map(([title, fs]) => `<div class="dr-card">
          <div class="dr-title">${title}</div>
          ${fs.map(f => `<div class="dr-q"><div class="dr-label">${esc(f.label)}</div>${field(f)}</div>`).join('')}
        </div>`).join('')}
        <button class="dr-save" id="dr-save">Salvar o dia</button>
        <div class="dr-msg" id="dr-msg"></div>
        ${summaryHtml()}
        ${historyHtml()}
    </div>`;
  }

  function collect() {
    root.querySelectorAll('[data-in]').forEach(el => {
      const v = el.value.trim();
      if (v === '') delete ans[el.dataset.in]; else ans[el.dataset.in] = FIELDS[el.dataset.in].type === 'number' ? v.replace(',', '.') : v;
    });
  }

  render();
  root.addEventListener('click', async function onClick(e) {
    if (!root.isConnected || !root.querySelector('.dr')) { root.removeEventListener('click', onClick); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.q) {
      ans[b.dataset.q] = ans[b.dataset.q] === b.dataset.v ? undefined : b.dataset.v;
      if (ans[b.dataset.q] === undefined) delete ans[b.dataset.q];
      b.parentElement.querySelectorAll('.dr-opt').forEach(x => x.classList.toggle('sel', x.dataset.v === ans[b.dataset.q]));
      return;
    }
    if (b.dataset.m) {
      const set = new Set(ans[b.dataset.m] || []);
      set.has(b.dataset.v) ? set.delete(b.dataset.v) : set.add(b.dataset.v);
      ans[b.dataset.m] = [...set];
      b.classList.toggle('sel', set.has(b.dataset.v));
      return;
    }
    if (b.dataset.shift || b.dataset.day) {
      collect();
      day = b.dataset.day || shiftDay(day, Number(b.dataset.shift));
      if (day > localISO()) day = localISO();
      load(); render(); root.scrollIntoView({ block: 'start' });
      return;
    }
    if (b.dataset.period) { collect(); period = Number(b.dataset.period); const y = window.scrollY; render(); window.scrollTo(0, y); return; }
    if (b.id === 'dr-save') {
      collect();
      const msg = document.getElementById('dr-msg');
      if (!Object.keys(ans).length) { msg.textContent = 'Preencha pelo menos um campo.'; return; }
      b.disabled = true; b.textContent = 'Salvando...';
      try {
        await saveDiary(clientId, day, ans);
        rows = rows.filter(r => r.data !== day).concat({ data: day, respostas: { ...ans } }).sort((a, c) => (a.data < c.data ? 1 : -1));
        const y = window.scrollY; render(); window.scrollTo(0, y);
        document.getElementById('dr-msg').textContent = '✅ Dia salvo.';
      } catch (err) {
        console.error('saveDiary failed', err);
        msg.textContent = 'Não consegui salvar. Confira a internet e tente de novo.';
        b.disabled = false; b.textContent = 'Salvar o dia';
      }
    }
  });
}
