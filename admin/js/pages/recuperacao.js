// Recuperação de um aluno no painel: aviso, médias, curvas e os registros.
import { supabase } from '../../../app/js/supabaseClient.js';
import { buildTrendChart } from '../../../app/js/lib/chart.js';
import { KINDS, logSummary, recoverySignal, recoveryMonthly, todayIso, SIGNAL_RULE } from '../../../app/js/lib/recoveryStats.js';
import { recoveryFormHtml, readRecoveryForm } from '../../../app/js/lib/recoveryForm.js';
import {
  fetchRecoveryLogs, saveRecoveryLog, deleteRecoveryLog, fetchRecoveryConsent, isMissingRecovery,
} from '../../../app/js/lib/recovery.js';

const CSS = { label: '', input: '', button: 'admin-btn primary', tab: 'admin-btn', msg: 'admin-msg' };

export async function renderRecoveryAdmin(main, clientId) {
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  let kind = 'treino', date = todayIso(), logs, consent, name = '';
  try {
    const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', clientId).single();
    name = profile?.full_name || '';
    [logs, consent] = await Promise.all([fetchRecoveryLogs(clientId), fetchRecoveryConsent(clientId)]);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="admin-empty">${isMissingRecovery(e) ? 'Falta rodar a migração 0058 no SQL Editor do Supabase.' : `Não consegui carregar: ${esc(e.message)}`}</div>`;
    return;
  }

  const paint = () => {
    const signal = recoverySignal(logs);
    const mensal = recoveryMonthly(logs);
    const chart = (key, title) => {
      const points = logs.filter(l => l.kind === 'manha' && l[key] != null).slice(0, 60)
        .map(l => ({ date: l.recorded_on, value: Number(l[key]) })).reverse();
      const built = buildTrendChart([{ points, color: 'var(--green)' }]);
      return built ? `<div class="admin-row-sub" style="margin:10px 0 4px;">${title}</div>${built.svg}` : '';
    };
    const charts = chart('sleep_hours', 'Sono (horas)') + chart('hrv', 'VFC (ms)') + chart('resting_hr', 'FC de repouso (bpm)');

    main.innerHTML = `
      <div class="admin-header">
        <div class="admin-title">${esc(name)} · Recuperação</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><a href="#/cliente/${clientId}/cargas" class="admin-btn">🏋 Treinos e cargas</a><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      </div>
      <div class="admin-card" ${signal?.length ? 'style="border-color:#F0A500;"' : ''}>
        ${signal === null ? '<b>Ainda sem base para comparar.</b> Precisa de 3 manhãs na última semana e 5 nas 4 semanas anteriores.'
          : signal.length ? `⚠️ <b>Olhar antes do próximo treino:</b> ${signal.map(esc).join('; ')}.` : '✅ As últimas manhãs estão dentro do normal dele(a).'}
        <div class="admin-row-sub" style="margin-top:6px;">${SIGNAL_RULE}</div>
      </div>
      ${mensal ? `<div class="admin-card" style="overflow-x:auto;"><div class="admin-section-title" style="margin-top:0;">Médias por mês</div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;"><tr><th></th>${mensal.months.map(m => `<th style="text-align:right;padding:4px 6px;color:var(--muted);">${m}</th>`).join('')}</tr>
        ${mensal.rows.map(r => `<tr><td style="padding:5px 0;">${r.label}</td>${r.cells.map(c => `<td style="text-align:right;padding:5px 6px;">${c ?? '—'}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}
      ${charts ? `<div class="admin-card">${charts}</div>` : ''}
      <div class="admin-card">
        <div class="admin-section-title" style="margin-top:0;">Registros</div>
        ${consent ? '' : '<div class="admin-row-sub" style="margin-bottom:8px;">O aluno ainda não autorizou o envio no app.</div>'}
        ${logs.length ? logs.slice(0, 60).map(l => `
          <div class="admin-row">
            <div><div class="admin-row-name">${fmtDate(l.recorded_on)} · ${KINDS[l.kind]}</div>
              <div class="admin-row-sub">${esc(logSummary(l)) || (l.activity_url ? 'Treino compartilhado' : 'Só a observação')}${l.note ? ` · “${esc(l.note)}”` : ''}</div></div>
            <div class="admin-row-actions">${l.activity_url ? `<a class="admin-btn primary" href="${esc(l.activity_url)}" target="_blank" rel="noopener noreferrer">Abrir treino</a><button class="admin-btn" data-fill="${l.recorded_on}">Completar números</button>` : ''}<button class="admin-btn danger" data-del="${l.id}">Apagar</button></div>
          </div>`).join('') : '<div class="admin-empty">Nenhum registro ainda. O aluno envia pelo app, em "⌚ Recuperação".</div>'}
      </div>
      <details class="admin-card admin-form" id="rc-form"><summary>Lançar por ele(a) ou completar os números de um treino</summary>
        <div style="margin-top:12px;">${recoveryFormHtml(kind, CSS, { full: true, date })}</div></details>`;
    wire();
  };

  const reload = async () => { logs = await fetchRecoveryLogs(clientId); paint(); };

  function wire() {
    const form = main.querySelector('#rc-form');
    form.addEventListener('click', async (ev) => {
      const k = ev.target.closest('[data-rc-kind]');
      if (k) { kind = k.dataset.rcKind; date = form.querySelector('#rc-date').value; paint(); main.querySelector('#rc-form').open = true; return; }
      if (ev.target.id !== 'rc-save') return;
      const msg = form.querySelector('#rc-msg');
      const { payload, error } = readRecoveryForm(form, kind, { full: true });
      if (error) { msg.textContent = error; return; }
      ev.target.disabled = true;
      try { await saveRecoveryLog(clientId, payload); await reload(); }
      catch (e) { console.error(e); msg.textContent = 'Erro ao salvar: ' + e.message; ev.target.disabled = false; }
    });
    main.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Apagar este registro?')) return;
        try { await deleteRecoveryLog(logs.find(l => l.id === b.dataset.del)); await reload(); }
        catch (e) { console.error(e); alert('Erro: ' + e.message); }
      };
    });
    // abre o formulário já no dia do treino; salvar completa o mesmo registro
    main.querySelectorAll('[data-fill]').forEach(b => {
      b.onclick = () => {
        kind = 'treino'; date = b.dataset.fill; paint();
        const box = main.querySelector('#rc-form'); box.open = true; box.scrollIntoView({ behavior: 'smooth' });
      };
    });
  }
  paint();
}

function fmtDate(iso) { return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
