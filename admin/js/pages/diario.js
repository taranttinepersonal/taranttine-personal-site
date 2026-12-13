import { supabase } from '../../../app/js/supabaseClient.js';
import { mountDiario } from '../../../app/js/lib/diarioUi.js';

// Diário do aluno no painel: mesma tela do app, lançando pelo aluno.
export async function renderDiaryAdmin(main, clientId) {
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', clientId).single();
  main.innerHTML = `
    <div class="admin-header">
      <div class="admin-title">${esc(profile?.full_name || '')} · Diário</div>
      <a href="#/cliente/${clientId}/nutricao" class="admin-btn">← Nutrição</a>
    </div>
    <div id="dr-root" style="max-width:720px;"></div>`;
  mountDiario(document.getElementById('dr-root'), { clientId, mode: 'admin' });
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
