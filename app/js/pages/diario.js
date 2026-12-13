import { signOut } from '../auth.js';
import { DIARY, FIELDS, localISO, shiftDay, fastHours, windowHours, fetchDiary, saveDiary, summarize } from '../lib/diario.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = v => (v == null ? '—' : v.toFixed(1).replace('.', ','));
const fmt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });

export async function renderDiario(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `<div class="loading-state">Carregando...</div>`;
  const clientId = session.user.id;
  let rows = await fetchDiary(clientId);
  if (rows === null) { root.innerHTML = `<div class="loading-state">Não consegui carregar o diário. Tente de novo em instantes.</div>`; return; }
  let day = localISO();
  let period = 7;
  let ans = {};
  const byDate = () => Object.fromEntries(rows.map(r => [r.data, r.respostas || {}]));
  const load = () => { ans = { ...(byDate()[day] || {}) }; };
  load();

  function field(f) {
    const v = ans[f.key];
    if (f.type === 'choice' || f.type === 'scale') return `<div class="ck-opts">${f.options.map((o, i) => {
      const val = f.type === 'scale' ? String(i + 1) : o;
      return `<button class="ck-opt ${String(v) === val ? 'sel' : ''}" data-q="${f.key}" data-v="${esc(val)}">${esc(o)}</button>`;
    }).join('')}</div>`;
    if (f.type === 'multi') return `<div class="ck-opts">${f.options.map(o => `<button class="ck-opt ${(v || []).includes(o) ? 'sel' : ''}" data-m="${f.key}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    if (f.type === 'time') return `<input class="nf-input" type="time" data-in="${f.key}" value="${esc(v || '')}">`;
    if (f.type === 'number') return `<input class="nf-input" type="number" step="0.1" inputmode="decimal" data-in="${f.key}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}">`;
    return `<textarea class="nf-input" rows="2" data-in="${f.key}">${esc(v || '')}</textarea>`;
  }

  function summaryHtml() {
    const s = summarize(rows, period);
    const cell = (label, value, sub = '') => `<div class="dr-cell"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    return `<div class="ex-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div class="ex-name">📊 Resumo</div>
        <div style="display:flex;gap:6px;">${[7, 30].map(p => `<button class="logout-link" data-period="${p}" style="${p === period ? 'font-weight:700;color:var(--green);' : ''}">${p} dias</button>`).join('')}</div>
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
    return `<div class="ex-card"><div class="ex-name" style="margin-bottom:8px;">🗓 Últimos dias</div>
      ${last.map(x => {
        const r = x.respostas || {}, j = fastHours(r, map[shiftDay(x.data, -1)]);
        const bits = [r.base_animal, r.refeicoes && `${r.refeicoes} ref.`, j != null && `jejum ${n1(j)} h`, r.doce && r.doce !== 'Não' && `doce ${r.doce}`, r.treino, r.forca && `força ${r.forca}/5`, r.energia && `energia ${r.energia}/5`].filter(Boolean);
        return `<button class="dr-day ${x.data === day ? 'sel' : ''}" data-day="${x.data}"><b>${fmt(x.data)}</b><span>${esc(bits.join(' · '))}</span></button>`;
      }).join('')}</div>`;
  }

  function render() {
    const map = byDate();
    const j = fastHours(ans, map[shiftDay(day, -1)]), w = windowHours(ans);
    root.innerHTML = `<div class="dr-wrap">
      <div class="hero">
        <div class="brand-name font-display">Taranttine</div>
        <div class="brand-sub">Personal</div>
        <h1 class="font-display" style="font-size:22px;text-transform:uppercase;color:var(--white);margin-top:10px;">📓 Diário</h1>
      </div>
      <div class="top-bar">
        <button class="logout-link" id="nav-back">← Voltar</button>
        <button class="logout-link" id="logout-btn" style="margin-left:12px;">Sair</button>
      </div>
      <div class="main">
        <div class="ex-card dr-nav">
          <button class="logout-link" data-shift="-1">‹ Anterior</button>
          <div style="text-align:center;"><b style="color:var(--white);">${day === localISO() ? 'Hoje' : fmt(day)}</b>
            <div style="font-size:12px;color:var(--muted);">${map[day] ? 'registrado · pode editar' : 'sem registro ainda'}</div></div>
          <button class="logout-link" data-shift="1" ${day >= localISO() ? 'disabled style="opacity:.3"' : ''}>Próximo ›</button>
        </div>
        ${(j != null || w != null) ? `<div class="ex-card" style="font-size:13px;color:var(--muted);">${j != null ? `🌙 Jejum desde ontem: <b style="color:var(--white);">${n1(j)} h</b>` : ''}${j != null && w != null ? ' · ' : ''}${w != null ? `⏱ Janela de alimentação: <b style="color:var(--white);">${n1(w)} h</b>` : ''}</div>` : ''}
        ${DIARY.map(([title, fs]) => `<div class="ex-card">
          <div class="ex-name" style="margin-bottom:12px;">${title}</div>
          ${fs.map(f => `<div class="dr-q"><div class="ck-label">${esc(f.label)}</div>${field(f)}</div>`).join('')}
        </div>`).join('')}
        <button class="send-btn" id="dr-save">Salvar o dia</button>
        <div class="login-message" id="dr-msg"></div>
        ${summaryHtml()}
        ${historyHtml()}
      </div>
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
    if (!root.querySelector('.dr-wrap')) { root.removeEventListener('click', onClick); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'nav-back') { window.location.hash = '/nutricao'; return; }
    if (b.id === 'logout-btn') { signOut(); return; }
    if (b.dataset.q) {
      ans[b.dataset.q] = ans[b.dataset.q] === b.dataset.v ? undefined : b.dataset.v;
      if (ans[b.dataset.q] === undefined) delete ans[b.dataset.q];
      b.parentElement.querySelectorAll('.ck-opt').forEach(x => x.classList.toggle('sel', x.dataset.v === ans[b.dataset.q]));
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
      load(); render(); window.scrollTo(0, 0);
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
