// Relatório de treinos e cargas de qualquer aluno (presencial ou online), a qualquer momento.
// Soma o histórico de todas as fichas; o documento é o mesmo da aba Apresentação.
import { loadPresencialClient, loadEvolutionExtras } from '../lib/presencialData.js';
import { buildEvolution, evolutionHtml, evolutionToWhatsApp, PERIODS } from '../../../app/js/lib/evolutionDoc.js';

export async function renderCargas(main, clientId) {
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  let d, extras;
  try {
    [d, extras] = await Promise.all([loadPresencialClient(clientId), loadEvolutionExtras(clientId)]);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="admin-empty">Não consegui carregar o relatório: ${esc(e.message)}</div>`;
    return;
  }
  let period = 'inicio', comment = '';
  const logo = `${location.origin}/app/icons/icon-512.png`;
  const doc = () => { const m = buildEvolution(d, extras, { period, comment }); return { m, html: evolutionHtml(m, logo) }; };

  main.innerHTML = `
    <div class="admin-header">
      <div class="admin-title">${esc(d.profile.full_name)} · Treinos e cargas</div>
      <a href="#/clientes" class="admin-btn">← Voltar</a>
    </div>
    <div class="admin-card admin-form pc-pres-tools">
      <label for="cg-period">Período</label>
      <select id="cg-period">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === 'inicio' ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <label for="cg-comment">Observações (aparecem no relatório)</label>
      <textarea id="cg-comment" placeholder="Opcional: um recado pro aluno"></textarea>
      <div class="pc-pres-actions">
        <button class="admin-btn primary" id="cg-pdf">Gerar PDF</button>
        <button class="admin-btn" id="cg-wa">Mensagem no WhatsApp</button>
      </div>
      <div class="admin-row-sub" id="cg-msg">No PDF, escolha "Salvar como PDF" na janela de impressão.</div>
    </div>
    <iframe id="cg-preview" class="pc-preview" title="Prévia do relatório de treinos e cargas"></iframe>`;

  const frame = main.querySelector('#cg-preview');
  const refresh = () => { frame.srcdoc = doc().html; };
  refresh();
  main.querySelector('#cg-period').addEventListener('change', (e) => { period = e.target.value; refresh(); });
  main.querySelector('#cg-comment').addEventListener('change', (e) => { comment = e.target.value; refresh(); });
  main.querySelector('#cg-pdf').addEventListener('click', () => {
    const w = window.open('', '_blank');
    if (!w) { main.querySelector('#cg-msg').textContent = 'O navegador bloqueou a nova janela. Libere pop-ups para este site e tente de novo.'; return; }
    w.document.write(doc().html); w.document.close();
    const go = () => setTimeout(() => w.print(), 300);
    w.onload = () => { const ready = w.document.fonts?.ready; ready ? ready.then(go) : go(); };
  });
  main.querySelector('#cg-wa').addEventListener('click', () => {
    let n = String(extras.phone || '').replace(/\D/g, '');
    if (n && n.length <= 11) n = '55' + n; // celular sem DDI
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(evolutionToWhatsApp(doc().m))}`, '_blank');
  });
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
