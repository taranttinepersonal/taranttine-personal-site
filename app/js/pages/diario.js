import { signOut } from '../auth.js';
import { mountDiario } from '../lib/diarioUi.js';

export async function renderDiario(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `
    <div class="hero">
      <div class="brand-name font-display">Taranttine</div>
      <div class="brand-sub">Personal</div>
      <h1 class="font-display" style="font-size:22px;text-transform:uppercase;color:var(--white);margin-top:10px;">📓 Diário</h1>
    </div>
    <div class="top-bar">
      <button class="logout-link" id="nav-back">← Voltar</button>
      <button class="logout-link" id="logout-btn" style="margin-left:12px;">Sair</button>
    </div>
    <div class="main"><div id="dr-root"></div></div>`;
  document.getElementById('nav-back').addEventListener('click', () => { window.location.hash = '/nutricao'; });
  document.getElementById('logout-btn').addEventListener('click', () => signOut());
  mountDiario(document.getElementById('dr-root'), { clientId: session.user.id, mode: 'app' });
}
