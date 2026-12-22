// Recuperação no app do aluno: o que o relógio mostrou de manhã ou depois do treino.
import { signOut } from '../auth.js';
import { KINDS, logSummary } from '../lib/recoveryStats.js';
import { recoveryFormHtml, readRecoveryForm } from '../lib/recoveryForm.js';
import {
  fetchRecoveryLogs, saveRecoveryLog, deleteRecoveryLog, printUrl,
  fetchRecoveryConsent, acceptRecoveryConsent, isMissingRecovery,
} from '../lib/recovery.js';

export async function renderRecovery(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `<div class="loading-state">Carregando...</div>`;
  const clientId = session.user.id;
  let kind = new Date().getHours() < 12 ? 'manha' : 'treino';
  let consent = null, logs = [];

  const shell = (body) => `
    <div class="hero">
      <div class="brand-name font-display">Taranttine</div>
      <div class="brand-sub">Personal</div>
      <h1 class="font-display" style="font-size:22px;text-transform:uppercase;color:var(--white);margin-top:10px;">⌚ Recuperação</h1>
    </div>
    <div class="top-bar">
      <button class="logout-link" id="nav-treino">🏋 Treino</button>
      <button class="logout-link" id="nav-progresso" style="margin-left:12px;">📈 Evolução</button>
      <button class="logout-link" id="logout-btn" style="margin-left:12px;">Sair</button>
    </div>
    <div class="main">${body}</div>`;
  const wireNav = () => {
    root.querySelector('#nav-treino').onclick = () => { window.location.hash = '/treino'; };
    root.querySelector('#nav-progresso').onclick = () => { window.location.hash = '/progresso'; };
    root.querySelector('#logout-btn').onclick = () => signOut();
  };

  try {
    consent = await fetchRecoveryConsent(clientId);
    if (consent) logs = await fetchRecoveryLogs(clientId);
  } catch (e) {
    console.error(e);
    root.innerHTML = shell(`<div class="ex-card">${isMissingRecovery(e) ? 'Essa parte ainda está sendo ativada. Volta aqui mais tarde.' : 'Não consegui carregar. Confere a internet e tenta de novo.'}</div>`);
    wireNav();
    return;
  }

  const paint = () => {
    if (!consent) {
      root.innerHTML = shell(`
        <div class="ex-card">
          <div class="ex-name" style="margin-bottom:10px;">Antes de começar</div>
          <p style="font-size:13px;line-height:1.55;margin-bottom:10px;">Aqui você me manda os números do seu relógio: sono, VFC, Body Battery, batimentos e o esforço do treino. Se quiser, o print também.</p>
          <p style="font-size:13px;line-height:1.55;margin-bottom:10px;">São dados de saúde. Só você e eu vemos, e eu uso pra ajustar o seu treino. Não é diagnóstico. Você apaga qualquer registro aqui mesmo quando quiser.</p>
          <p style="font-size:12px;margin-bottom:12px;"><a href="/privacidade.html" target="_blank" style="color:var(--green);">Como seus dados são tratados</a></p>
          <label class="tm-check"><input type="checkbox" id="rc-ok"> <span><b>Autorizo</b> o uso desses dados de saúde no meu treino.</span></label>
          <button class="send-btn" id="rc-accept">Começar</button>
          <div class="login-message" id="rc-msg"></div>
        </div>`);
      wireNav();
      root.querySelector('#rc-accept').onclick = async (ev) => {
        const msg = root.querySelector('#rc-msg');
        if (!root.querySelector('#rc-ok').checked) { msg.textContent = 'Marca a autorização pra continuar.'; return; }
        ev.target.disabled = true;
        try {
          await acceptRecoveryConsent(clientId);
          consent = true;
          logs = await fetchRecoveryLogs(clientId);
          paint();
        } catch (e) {
          console.error(e);
          msg.textContent = 'Não consegui salvar. Confere a internet e tenta de novo.';
          ev.target.disabled = false;
        }
      };
      return;
    }

    root.innerHTML = shell(`
      <div class="ex-card" id="rc-form">${recoveryFormHtml(kind)}</div>
      <div class="ex-card">
        <div class="ex-name" style="margin-bottom:6px;">Meus registros</div>
        ${logs.length ? logs.slice(0, 20).map(l => `
          <div style="padding:10px 0;border-bottom:1px solid var(--border2);">
            <div style="font-size:12px;color:var(--faint);">${fmtDate(l.recorded_on)} · ${KINDS[l.kind]}</div>
            <div style="font-size:13px;margin:3px 0;">${esc(logSummary(l)) || 'Só o print'}${l.note ? `<br><span style="color:var(--muted);">${esc(l.note)}</span>` : ''}</div>
            ${l.print_path ? `<button class="logout-link" data-print="${l.id}">Ver print</button>` : ''}
            <button class="logout-link" data-del="${l.id}" style="margin-left:${l.print_path ? '12px' : '0'};">Apagar</button>
          </div>`).join('') : '<div style="font-size:13px;color:var(--muted);">Nada ainda. O primeiro envio leva uns 30 segundos.</div>'}
      </div>`);
    wireNav();

    const form = root.querySelector('#rc-form');
    form.addEventListener('click', async (ev) => {
      const k = ev.target.closest('[data-rc-kind]');
      if (k) { kind = k.dataset.rcKind; paint(); return; }
      if (ev.target.id !== 'rc-save') return;
      const msg = form.querySelector('#rc-msg');
      const { payload, file, error } = readRecoveryForm(form, kind);
      if (error) { msg.textContent = error; return; }
      ev.target.disabled = true; ev.target.textContent = 'Enviando...';
      try {
        await saveRecoveryLog(clientId, payload, file);
        logs = await fetchRecoveryLogs(clientId);
        paint();
        root.querySelector('#rc-msg').textContent = '✅ Recebido!';
      } catch (e) {
        console.error(e);
        msg.textContent = 'Não consegui enviar. Confere a internet e tenta de novo.';
        ev.target.disabled = false; ev.target.textContent = 'Enviar';
      }
    });

    root.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Apagar este registro?')) return;
        try {
          await deleteRecoveryLog(logs.find(l => l.id === b.dataset.del));
          logs = await fetchRecoveryLogs(clientId);
          paint();
        } catch (e) { console.error(e); alert('Não consegui apagar. Tenta de novo.'); }
      };
    });
    root.querySelectorAll('[data-print]').forEach(b => {
      b.onclick = async () => {
        // abre a aba antes de buscar o link: o Safari bloqueia se abrir depois
        const w = window.open('', '_blank');
        try {
          const url = await printUrl(logs.find(l => l.id === b.dataset.print).print_path);
          if (w) w.location.href = url; else window.location.href = url;
        } catch (e) { console.error(e); w?.close(); alert('Não consegui abrir o print.'); }
      };
    });
  };
  paint();
}

function fmtDate(iso) { return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
