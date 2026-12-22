// Aba "Dieta no app": a tela de dieta do aluno dentro da moldura de celular, com as mesmas funções do app.
// Só leitura: nada grava. O texto que ainda não foi salvo já aparece na prévia.
import { fetchVisibleDiet } from '../../../app/js/lib/diet.js';
import { fetchCycle, planStillVisible } from '../../../app/js/lib/cycle.js';
import { dietScreenHtml, dietCardHtml, renderPlan } from '../../../app/js/pages/dieta.js';
import { createPhonePreview } from './phonePreview.js';

const SHELL = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/app/css/tokens.css"><link rel="stylesheet" href="/app/css/app.css">
</head><body><div id="pv"></div></body></html>`;

const msg = (text) => `<div class="loading-state" style="padding:60px 24px;">${text}</div>`;

// getDraft(): o que está no formulário agora. onStatus(frase): explica o que o aluno está vendo.
export function createDietPreview(host, clientId, getDraft, onStatus) {
  let data = null;   // busca uma vez; digitar só redesenha
  const load = () => Promise.all([fetchVisibleDiet(clientId), fetchCycle(clientId)])
    .then(([visible, cycle]) => ({ plan: visible?.kind === 'plan' ? visible.plan : null, ended: !planStillVisible(cycle) }));

  async function paint(doc) {
    const root = doc.getElementById('pv');
    try {
      data ||= await load();
    } catch (e) {
      console.error(e);
      root.innerHTML = msg('Não consegui carregar a prévia.');
      return;
    }
    const y = doc.scrollingElement?.scrollTop || 0;
    const draft = getDraft();
    if (data.ended) {
      root.innerHTML = msg('A dieta não aparece no app deste aluno.');
      onStatus('O acompanhamento de nutrição terminou há mais de 30 dias, então o plano saiu do app.');
    } else if (data.plan) {
      if (!root.querySelector('#diet-main .pl')) {
        root.innerHTML = dietScreenHtml({ kind: 'plan' });
        renderPlan(root.querySelector('#diet-main'), clientId, data.plan, null, { preview: true });
      }
      onStatus('Este aluno vê o plano feito na aba Cardápio. O título e o texto daqui não aparecem enquanto existir esse plano.');
    } else if (draft.is_visible) {
      const legacy = { kind: 'legacy', ...draft };
      root.innerHTML = dietScreenHtml(legacy);
      root.querySelector('#diet-main').innerHTML = dietCardHtml(legacy);
      onStatus('Prévia do que está digitado. No celular do aluno muda quando você salvar.');
    } else {
      root.innerHTML = msg('O aluno não vê a aba de dieta.');
      onStatus('A caixa "Mostrar aba de dieta para este cliente" está desmarcada.');
    }
    doc.scrollingElement.scrollTop = y;
  }

  return createPhonePreview(host, clientId, {
    custom: { shell: SHELL, paint, caption: 'Dieta no app', toggle: '📱 Ver no celular', title: 'Dieta como o aluno vê' },
  });
}
