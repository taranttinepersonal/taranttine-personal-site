import { route, setNotFound, startRouter, navigate } from '../../app/js/router.js';
import { getSession, getProfile, onAuthStateChange, signOut } from '../../app/js/auth.js';
import { mountRestTimer } from './lib/restTimer.js';
import { renderLogin } from '../../app/js/pages/login.js';
import { renderClients } from './pages/clients.js';
import { renderNewClient } from './pages/newClient.js';
import { renderWorkoutEditor } from './pages/workoutEditor.js';
import { renderAnnouncements } from './pages/announcements.js';
import { renderDiet } from './pages/diet.js';
import { renderProgress } from './pages/progress.js';
import { renderNutritionHistory } from './pages/nutritionHistory.js';
import { renderLabs } from './pages/labs.js';
import { renderDiaryAdmin } from './pages/diario.js';
import { renderPrescription } from './pages/prescription.js';
import { renderLibrary } from './pages/library.js';
import { renderCheckins } from './pages/checkins.js';
import { renderWaitlist } from './pages/waitlist.js';
import { renderReferrals } from './pages/referrals.js';
import { renderPlano50Admin } from './pages/plano50.js';
import { renderClientData } from './pages/clientData.js';
import { renderAssessment } from './pages/assessment.js';
import { renderReport } from './pages/report.js';
import { renderCargas } from './pages/cargas.js';
import { renderRecoveryAdmin } from './pages/recuperacao.js';
import { renderAnamneseReport } from './pages/anamneseReport.js';
import { renderPresenciais } from './pages/presenciais.js';
import { renderPresencial } from './pages/presencial.js';
import { renderAgenda } from './pages/agenda.js';
import { renderFinanceiro } from './pages/financeiro.js';
import { renderDespesas } from './pages/despesas.js';
import { renderPacotes } from './pages/pacotes.js';
import { renderVideoAnalysis } from './pages/videoAnalysis.js';
import { renderRadar } from './pages/radar.js';
import { renderConsulta } from './pages/consulta.js';
import { renderMapa } from './pages/mapa.js';
import { renderCarnivora } from './pages/carnivora.js';
import { renderVias } from './pages/vias.js';
import { mountNutrition } from './lib/nutritionTabs.js';
import { renderGuia } from './pages/guia.js';
import { renderTexto } from './pages/texto.js';
import { enablePushNotifications, isPushConfigured, getNotificationPermission } from '../../app/js/push.js';

const NAV_ITEMS = [
  { path: '/clientes', label: 'Clientes' },
  { path: '/agenda', label: 'Agenda' },
  { path: '/presenciais', label: 'Presenciais' },
  { path: '/financeiro', label: 'Financeiro' },
  { path: '/pacotes', label: 'Pacotes' },
  { path: '/video', label: 'Vídeo' },
  { path: '/radar', label: 'Radar' },
  { path: '/texto', label: 'Texto' },
  { path: '/vias', label: 'Vias' },
  { path: '/despesas', label: 'Despesas' },
  { path: '/avisos', label: 'Avisos' },
  { path: '/indicacoes', label: 'Indicações' },
  { path: '/checkins', label: 'Check-ins' },
  { path: '/biblioteca', label: 'Biblioteca' },
  { path: '/lista-espera', label: 'Lista de espera' },
  { path: '/plano50', label: 'Plano 50' },
  { href: '/admin/estudo/', label: 'Estudo' },
  { path: '/guia', label: 'Guia' },
];

function renderShell(activePath, contentHtmlOrRenderer) {
  const root = document.getElementById('app-root');
  const showPushBtn = isPushConfigured() && getNotificationPermission() === 'default';
  root.innerHTML = `
    <div class="admin-shell">
      <div class="admin-nav">
        ${NAV_ITEMS.map(item => item.href ? `<a href="${item.href}">${item.label}</a>` : `<a href="#${item.path}" class="${activePath.startsWith(item.path) ? 'active' : ''}">${item.label}</a>`).join('')}
        ${showPushBtn ? `<a href="#" id="admin-enable-push" style="flex:0 0 auto;padding:14px 12px;">🔔</a>` : ''}
        <a href="#" id="admin-logout" style="flex:0 0 auto;padding:14px 16px;">Sair</a>
      </div>
      <div class="admin-main" id="admin-main"></div>
    </div>
  `;
  document.getElementById('admin-logout').addEventListener('click', (e) => { e.preventDefault(); signOut(); });
  const pushBtn = document.getElementById('admin-enable-push');
  if (pushBtn) {
    pushBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      const session = await getSession();
      if (!session) return;
      pushBtn.textContent = '...';
      const result = await enablePushNotifications(session.user.id);
      if (result.ok) {
        pushBtn.textContent = '✅';
      } else {
        pushBtn.textContent = '🔔';
        if (result.reason === 'denied') alert('Permissão negada. Ative notificações nas configurações do navegador para receber avisos.');
      }
    });
  }
  mountRestTimer(); // fica fora de #app-root: continua contando ao trocar de aba
  return document.getElementById('admin-main');
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/app/sw.js', { scope: '/admin/' }).catch((err) => {
      console.error('admin sw registration failed', err);
    });
  });
}

async function requireTrainer() {
  const session = await getSession();
  if (!session) { navigate('/login'); return null; }
  const profile = await getProfile();
  if (!profile || profile.role !== 'trainer') {
    window.location.href = '/app/';
    return null;
  }
  return session;
}

route('/', async () => navigate('/clientes'));

route('/login', async () => {
  const session = await getSession();
  if (session) return navigate('/clientes');
  renderLogin();
});

route('/clientes', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/clientes');
  renderClients(main);
});

route('/cliente/novo', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/clientes');
  renderNewClient(main);
});

route('/agenda', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/agenda');
  renderAgenda(main);
});

route('/financeiro', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/financeiro');
  renderFinanceiro(main);
});

route('/pacotes', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/pacotes');
  renderPacotes(main);
});

route('/video', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/video');
  renderVideoAnalysis(main);
});

route('/radar', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/radar');
  renderRadar(main);
});

route('/guia', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/guia');
  renderGuia(main);
});

route('/texto', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/texto');
  renderTexto(main);
});

route('/vias', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/vias');
  renderVias(main);
});

route('/despesas', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/despesas');
  renderDespesas(main);
});

route('/presenciais', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/presenciais');
  renderPresenciais(main);
});

route('/avisos', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/avisos');
  renderAnnouncements(main);
});

route('/checkins', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/checkins');
  renderCheckins(main);
});

route('/lista-espera', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/lista-espera');
  renderWaitlist(main);
});

route('/biblioteca', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/biblioteca');
  renderLibrary(main);
});

route('/plano50', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/plano50');
  renderPlano50Admin(main);
});

route('/indicacoes', async () => {
  if (!(await requireTrainer())) return;
  const main = renderShell('/indicacoes');
  renderReferrals(main);
});

// dynamic routes: /cliente/<id>/treino, /cliente/<id>/dieta — handled via setNotFound below,
// since router.js only dispatches exact static-path matches.
async function handleDynamicRoutes() {
  const hash = window.location.hash.slice(1) || '/';
  const treinoMatch = hash.match(/^\/cliente\/([^/]+)\/treino$/);
  const dietaMatch = hash.match(/^\/cliente\/([^/]+)\/dieta$/);
  const evolucaoMatch = hash.match(/^\/cliente\/([^/]+)\/evolucao$/);
  const nutricaoMatch = hash.match(/^\/cliente\/([^/]+)\/nutricao$/);
  const prescricaoMatch = hash.match(/^\/cliente\/([^/]+)\/prescricao$/);
  const dadosMatch = hash.match(/^\/cliente\/([^/]+)\/dados$/);
  const avaliacaoMatch = hash.match(/^\/cliente\/([^/]+)\/avaliacao$/);
  const recuperacaoMatch = hash.match(/^\/cliente\/([^/]+)\/recuperacao$/);
  const cargasMatch = hash.match(/^\/cliente\/([^/]+)\/cargas$/);
  const relatorioMatch = hash.match(/^\/cliente\/([^/]+)\/relatorio$/);
  const consultaMatch = hash.match(/^\/cliente\/([^/]+)\/consulta$/);
  const mapaMatch = hash.match(/^\/cliente\/([^/]+)\/mapa$/);
  const carnivoraMatch = hash.match(/^\/cliente\/([^/]+)\/carnivora$/);
  const viasMatch = hash.match(/^\/vias\/([a-z_]+)$/);
  const examesMatch = hash.match(/^\/cliente\/([^/]+)\/exames$/);
  const diarioMatch = hash.match(/^\/cliente\/([^/]+)\/diario$/);
  const anamneseMatch = hash.match(/^\/cliente\/([^/]+)\/anamnese\/([^/]+)$/);
  const presencialMatch = hash.match(/^\/presencial\/([^/]+)$/);
  if (viasMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/vias');
    renderVias(main, viasMatch[1]);
  } else if (carnivoraMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, carnivoraMatch[1], 'carnivora', renderCarnivora);
  } else if (mapaMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, mapaMatch[1], 'mapa', renderMapa);
  } else if (consultaMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, consultaMatch[1], 'consulta', renderConsulta);
  } else if (presencialMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/presenciais');
    renderPresencial(main, presencialMatch[1]);
  } else if (treinoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderWorkoutEditor(main, treinoMatch[1]);
  } else if (dietaMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, dietaMatch[1], 'dieta', renderDiet);
  } else if (evolucaoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderProgress(main, evolucaoMatch[1]);
  } else if (prescricaoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, prescricaoMatch[1], 'prescricao', renderPrescription);
  } else if (nutricaoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, nutricaoMatch[1], 'nutricao', renderNutritionHistory);
  } else if (dadosMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderClientData(main, dadosMatch[1]);
  } else if (avaliacaoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderAssessment(main, avaliacaoMatch[1]);
  } else if (diarioMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, diarioMatch[1], 'diario', renderDiaryAdmin);
  } else if (examesMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    mountNutrition(main, examesMatch[1], 'exames', renderLabs);
  } else if (recuperacaoMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderRecoveryAdmin(main, recuperacaoMatch[1]);
  } else if (cargasMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderCargas(main, cargasMatch[1]);
  } else if (relatorioMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderReport(main, relatorioMatch[1]);
  } else if (anamneseMatch) {
    if (!(await requireTrainer())) return;
    const main = renderShell('/clientes');
    renderAnamneseReport(main, anamneseMatch[1], anamneseMatch[2]);
  }
}

setNotFound(async () => {
  await handleDynamicRoutes();
});

onAuthStateChange((session) => {
  const hash = window.location.hash.slice(1) || '/';
  if (session && (hash === '/login' || hash === '/')) navigate('/clientes');
  if (!session && hash !== '/login') navigate('/login');
});

startRouter();
