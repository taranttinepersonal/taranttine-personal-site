import { getSession } from '../../../app/js/auth.js';
import { navigate } from '../../../app/js/router.js';
import { supabase } from '../../../app/js/supabaseClient.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v ?? '').trim().toLowerCase();

// Quem preencheu o formulário do site e ainda não é aluno. Envio repetido vira uma linha só (a mais nova).
async function pendingAnamneses() {
  const [{ data: rows }, { data: profiles }] = await Promise.all([
    supabase.from('anamneses').select('id, full_name, email, phone, recorded_at, created_at, respostas').is('client_id', null).order('created_at', { ascending: false }).limit(100),
    supabase.from('profiles').select('email'),
  ]);
  const taken = new Set((profiles || []).map(p => norm(p.email)).filter(Boolean));
  const people = new Map();
  for (const row of rows || []) {
    const r = row.respostas || {};
    const email = String(row.email || r['E-mail'] || '').trim();
    const key = norm(email) || String(row.phone || '').replace(/\D/g, '') || row.id;
    if (taken.has(norm(email))) continue;
    if (people.has(key)) { people.get(key).ids.push(row.id); continue; }
    const birth = String(r['Data de nascimento'] || '');
    people.set(key, {
      ids: [row.id], email, date: row.recorded_at, r,
      name: String(row.full_name || r['Nome completo'] || '').trim() || 'Sem nome',
      phone: String(row.phone || r['Telefone / WhatsApp'] || '').trim(),
      birth: /^\d{4}-\d{2}-\d{2}$/.test(birth) ? birth : '',
    });
  }
  return [...people.values()];
}

export function renderNewClient(main) {
  main.innerHTML = `
    <div class="admin-header">
      <div class="admin-title">Novo Cliente</div>
      <a href="#/clientes" class="admin-btn">← Voltar</a>
    </div>

    <div class="admin-card admin-form">
      <div id="nc-from" hidden>
        <label>Preencheu o formulário do site</label>
        <select id="nc-anamnese"><option value="">Escolha para preencher sozinho</option></select>
        <div class="admin-row-sub" id="nc-resumo" style="margin-top:6px;"></div>
      </div>
      <label>Nome completo</label>
      <input type="text" id="nc-name" placeholder="Nome do aluno">
      <label>E-mail (login do cliente)</label>
      <input type="email" id="nc-email" placeholder="email@exemplo.com">
      <label>Telefone</label>
      <input type="text" id="nc-phone" placeholder="Ex: 67999999999">
      <label>Data de nascimento</label>
      <input type="date" id="nc-birth">
      <button class="admin-btn primary" id="nc-save" style="margin-top:12px;">Criar cliente</button>
      <div class="admin-msg" id="nc-msg"></div>
    </div>
  `;

  let people = [], chosen = null;
  pendingAnamneses().then((list) => {
    const select = document.getElementById('nc-anamnese');
    if (!select || !list.length) return;
    people = list;
    select.insertAdjacentHTML('beforeend', list.map((p, i) =>
      `<option value="${i}">${esc(p.name)} · ${esc(String(p.date || '').split('-').reverse().join('/'))}</option>`).join(''));
    document.getElementById('nc-from').hidden = false;
    select.addEventListener('change', () => {
      chosen = people[select.value] || null;
      const set = (id, v) => { document.getElementById(id).value = v || ''; };
      set('nc-name', chosen?.name); set('nc-email', chosen?.email); set('nc-phone', chosen?.phone); set('nc-birth', chosen?.birth);
      const r = chosen?.r || {};
      document.getElementById('nc-resumo').textContent = [r['Modalidade de acompanhamento'], r['Objetivo principal'], r['Nível atual'],
        r['Disponibilidade semanal'], r['Regiões com dor'] && `dor: ${[].concat(r['Regiões com dor']).join(', ')}`].filter(Boolean).join(' · ');
    });
  }).catch((e) => console.warn('anamneses', e));

  document.getElementById('nc-save').addEventListener('click', async () => {
    const msg = document.getElementById('nc-msg');
    const btn = document.getElementById('nc-save');
    const full_name = document.getElementById('nc-name').value.trim();
    const email = document.getElementById('nc-email').value.trim();
    const phone = document.getElementById('nc-phone').value.trim();
    const birth_date = document.getElementById('nc-birth').value;

    if (!full_name || !email) {
      msg.textContent = 'Preencha nome e e-mail.';
      msg.classList.add('error');
      return;
    }

    btn.disabled = true;
    msg.textContent = '';
    msg.classList.remove('error');

    try {
      const session = await getSession();
      const res = await fetch('/.netlify/functions/create-client', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ full_name, email, phone, birth_date }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao criar cliente');

      if (chosen) {
        // liga o formulário ao aluno recém-criado; se falhar, o cadastro continua valendo
        const { error } = await supabase.from('anamneses').update({ client_id: data.id }).in('id', chosen.ids);
        if (error) alert('Aluno criado, mas a anamnese não foi ligada a ele: ' + error.message);
      }

      navigate(`/cliente/${data.id}/avaliacao`);
    } catch (err) {
      msg.textContent = 'Erro: ' + err.message;
      msg.classList.add('error');
      btn.disabled = false;
    }
  });
}
