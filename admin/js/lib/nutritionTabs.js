// Nutrição do aluno num lugar só: as telas em abas numeradas, na ordem do atendimento.
// Cada aba continua sendo a sua própria tela (e o seu próprio endereço); aqui só entra a barra de cima.
import { supabase } from '../../../app/js/supabaseClient.js';

export const NUTRITION_TABS = [
  ['consulta', 'Consulta'], ['nutricao', 'Meta e ciclo'], ['exames', 'Exames'], ['mapa', 'Mapa'],
  ['prescricao', 'Cardápio'], ['dieta', 'Dieta no app'], ['diario', 'Diário'], ['carnivora', 'Carnívora'],
];

export function mountNutrition(main, clientId, page, render) {
  main.innerHTML = `
    <nav class="tabs admin-tabs nutri-tabs" aria-label="Nutrição, passo a passo">
      ${NUTRITION_TABS.map(([key, label]) => `<a class="tab-btn${key === page ? ' active' : ''}" href="#/cliente/${clientId}/${key}" data-nt="${key}"${key === page ? ' aria-current="page"' : ''}${key === 'diario' && page !== 'diario' ? ' hidden' : ''}>${label}</a>`).join('')}
    </nav>
    <div class="nutri-body"></div>`;
  const nav = main.querySelector('.nutri-tabs');
  // no celular a barra rola: a aba aberta começa à vista
  const show = () => { const a = nav.querySelector('.active'); if (a) nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2; };
  show();
  // o diário só aparece para quem está com ele ligado (liga em "Meta e ciclo")
  supabase.from('profiles').select('diario').eq('id', clientId).single().then(({ data }) => {
    const diary = nav.querySelector('[data-nt="diario"]');
    if (data?.diario && diary.hidden) { diary.hidden = false; show(); }
  });
  return render(main.querySelector('.nutri-body'), clientId);
}
