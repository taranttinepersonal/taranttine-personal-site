import { supabase } from '../../../app/js/supabaseClient.js';

const STATUS = [['novo', 'Novo'], ['contatado', 'Contatado'], ['convertido', 'Virou cliente'], ['desistiu', 'Desistiu']];
// cadastro feito por você (não veio do formulário do site): a origem guarda o tipo
const MANUAL = { 'manual-horario': 'Espera de horário', 'manual-consultoria': 'Consultoria' };
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');

export async function renderWaitlist(main) {
  main.closest('.admin-shell')?.classList.add('wide');
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  const { data, error } = await supabase.from('waitlist').select('*').order('created_at', { ascending: false });
  if (error) {
    main.innerHTML = `<div class="admin-msg error">Não consegui carregar. Confira se o comando do banco 0030 já foi rodado no Supabase.</div>`;
    return;
  }
  const rows = data || [];
  const count = k => rows.filter(r => r.status === k).length;
  const link = `${location.origin}/lista-espera.html`;

  main.innerHTML = `
    <div class="admin-header"><div class="admin-title">Lista de espera</div><div class="ag-headbtns"><button class="admin-btn primary" id="wl-add">+ Adicionar</button></div></div>
    <div class="rx-daybar" style="position:static;">
      <div class="rx-day-cell ok"><span>Na lista</span><b>${rows.length}</b><small>inscrições</small></div>
      <div class="rx-day-cell ${count('novo') ? 'faltou' : 'ok'}"><span>Novos</span><b>${count('novo')}</b><small>ainda sem contato</small></div>
      <div class="rx-day-cell"><span>Contatados</span><b>${count('contatado')}</b><small>&nbsp;</small></div>
      <div class="rx-day-cell ok"><span>Viraram cliente</span><b>${count('convertido')}</b><small>&nbsp;</small></div>
    </div>
    <div class="admin-card">
      <div class="admin-row-sub">Link da página (ainda não divulgado em nenhum lugar do site):</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
        <code style="background:var(--black3);padding:6px 10px;border-radius:6px;font-size:12.5px;">${link}</code>
        <button class="admin-btn" id="wl-copy">Copiar link</button>
        <a class="admin-btn" href="/lista-espera.html" target="_blank" rel="noopener">Abrir</a>
      </div>
      <div class="admin-row-sub" style="margin-top:6px;">Dica: some <code>?origem=instagram</code> (ou bio, stories, anuncio) ao link para saber de onde veio cada inscrição.</div>
      <div class="admin-msg" id="wl-msg"></div>
    </div>
    <div class="admin-card">${rows.length ? `
      <div class="rx-scroll"><table class="rx-table">
        <thead><tr><th>Nome</th><th>Objetivo</th><th>Formato</th><th>Aluno?</th><th>Origem</th><th>Entrou em</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map(r => `
          <tr>
            <td><div class="rx-food">${esc(r.nome)}</div><div class="admin-row-sub">${esc(r.whatsapp)}${r.email ? ` · ${esc(r.email)}` : ''}</div>${r.mensagem ? `<div class="admin-row-sub">💬 ${esc(r.mensagem)}</div>` : ''}</td>
            <td>${esc(r.objetivo || '—')}</td><td>${esc(r.modalidade || '—')}</td><td>${esc(r.ja_aluno || '—')}</td>
            <td class="admin-row-sub">${MANUAL[r.origem] ? `<span class="pc-badge ${r.origem === 'manual-horario' ? 'warn' : 'phase'}">${MANUAL[r.origem]}</span><div>cadastro manual</div>` : esc(shortOrigin(r.origem))}</td>
            <td>${new Date(r.created_at).toLocaleDateString('pt-BR')}</td>
            <td><select data-status="${r.id}">${STATUS.map(([k, l]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td style="white-space:nowrap;"><a class="admin-btn" target="_blank" rel="noopener" href="https://wa.me/${waDigits(r.whatsapp)}?text=${encodeURIComponent(waText(r))}">💬</a>${MANUAL[r.origem] ? ` <button class="admin-btn" data-del="${r.id}" title="Remover da lista" aria-label="Remover da lista">🗑</button>` : ''}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : '<div class="admin-empty">Ninguém na lista ainda.</div>'}
    </div>
  `;

  document.getElementById('wl-add').addEventListener('click', () => openAdd(main));
  main.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    const r = rows.find(x => x.id === b.dataset.del);
    if (!r || !confirm(`Remover ${r.nome} da lista de espera? Não dá pra desfazer.`)) return;
    const { error: e } = await supabase.from('waitlist').delete().eq('id', r.id);
    if (e) { alert('Não consegui remover: ' + e.message); return; }
    renderWaitlist(main);
  }));
  document.getElementById('wl-copy').addEventListener('click', async () => {
    const msg = document.getElementById('wl-msg');
    try { await navigator.clipboard.writeText(link); msg.textContent = 'Link copiado.'; } catch { msg.textContent = link; }
  });
  main.querySelectorAll('[data-status]').forEach(sel => sel.addEventListener('change', async () => {
    const { error: e } = await supabase.from('waitlist').update({ status: sel.value }).eq('id', sel.dataset.status);
    const msg = document.getElementById('wl-msg');
    msg.className = e ? 'admin-msg error' : 'admin-msg';
    msg.textContent = e ? 'Não consegui salvar o status.' : 'Status atualizado.';
  }));
}

// cadastro manual: quem você anota na hora (ex.: aluno esperando um horário abrir)
function openAdd(main) {
  const m = document.createElement('div');
  m.className = 'pc-modal';
  m.innerHTML = `<div class="pc-modal-card admin-form ag-modal">
    <div class="pc-sum-title">Adicionar à lista de espera</div>
    <label>Esperando o quê?<select id="wa-tipo"><option value="manual-horario">Um horário de treino</option><option value="manual-consultoria">A consultoria (treino + nutrição)</option></select></label>
    <label>Nome<input id="wa-nome" autocomplete="off"></label>
    <div class="ag-row3"><label>WhatsApp<input id="wa-fone" inputmode="tel" placeholder="(67) 99999-9999"></label><label>E-mail (opcional)<input id="wa-email" type="email"></label></div>
    <div class="ag-row3"><label>Formato<select id="wa-mod"><option value="Presencial">Presencial</option><option value="Online">Online</option><option value="">Tanto faz</option></select></label>
      <label>Objetivo (opcional)<input id="wa-obj" placeholder="Ex.: emagrecer, hipertrofia"></label></div>
    <label id="wa-horario-box">Dias e horários que procura<input id="wa-horario" placeholder="Ex.: seg, qua e sex depois das 18h"></label>
    <label>Observação (opcional)<input id="wa-obs" placeholder="Ex.: indicada pela Joyce, só pode de manhã"></label>
    <div class="admin-msg" id="wa-msg"></div>
    <div class="pc-modal-actions"><button class="admin-btn" data-close>Cancelar</button><button class="admin-btn primary" id="wa-save">Adicionar</button></div></div>`;
  document.body.appendChild(m);
  const q = (s) => m.querySelector(s), close = () => m.remove();
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); });
  q('#wa-tipo').addEventListener('change', () => { q('#wa-horario-box').style.display = q('#wa-tipo').value === 'manual-horario' ? '' : 'none'; });
  q('#wa-save').addEventListener('click', async () => {
    const msg = q('#wa-msg'), btn = q('#wa-save');
    const fail = (t) => { msg.textContent = t; msg.classList.add('error'); btn.disabled = false; };
    const tipo = q('#wa-tipo').value, nome = q('#wa-nome').value.trim(), fone = q('#wa-fone').value.trim();
    if (!nome) return fail('Escreva o nome.');
    if (onlyDigits(fone).length < 10) return fail('Informe o WhatsApp com DDD.');
    btn.disabled = true;
    const horario = tipo === 'manual-horario' ? q('#wa-horario').value.trim() : '';
    const obs = q('#wa-obs').value.trim();
    const mensagem = [horario && `Horário que procura: ${horario}`, obs].filter(Boolean).join(' · ') || null;
    const { error } = await supabase.from('waitlist').insert({
      nome, whatsapp: fone, email: q('#wa-email').value.trim() || null, objetivo: q('#wa-obj').value.trim() || null,
      modalidade: q('#wa-mod').value || null, mensagem, consentimento: true, origem: tipo, status: 'novo',
    });
    if (error) { console.error(error); return fail('Não consegui salvar: ' + error.message); }
    close(); await renderWaitlist(main);
    const note = document.getElementById('wl-msg'); if (note) { note.className = 'admin-msg'; note.textContent = `${nome} entrou na lista de espera.`; }
  });
  q('#wa-nome').focus();
}
function waText(r) {
  const nome = String(r.nome).split(' ')[0];
  if (r.origem === 'manual-horario') return `Oi, ${nome}! Aqui é o Taranttine. Abriu uma possibilidade de horário para treino e lembrei de você, que estava na lista de espera. Ainda tem interesse?`;
  return `Oi, ${nome}! Aqui é o Taranttine. Vi que você entrou na lista de espera da consultoria de treino e nutrição.`;
}
function waDigits(p) { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('55') ? d : `55${d}`; }
function shortOrigin(o) { if (!o) return '—'; try { return new URL(o).hostname.replace('www.', ''); } catch { return o; } }
function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
