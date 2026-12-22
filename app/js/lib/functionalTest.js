import { readComp, buildSteps, INFO } from './compensations.js';

// Teste funcional (triagem de movimento): funções puras (sem Supabase) pra testar sozinhas.
// 7 padrões de movimento, nota 0-3 (0 = dor, 1 = não completa o padrão, 2 = completa com compensação,
// 3 = faz corretamente). Testes bilaterais têm nota por lado; vale o PIOR lado. É triagem para decidir
// o que corrigir primeiro: NÃO é diagnóstico. Dor no teste = nota 0 → encaminhar, não prescrever corretivo.

export const TESTS = [
  { key: 'agachamento', label: 'Agachamento profundo', bilateral: false,
    how: 'Bastão sobre a cabeça, braços esticados, pés na largura dos ombros. Agacha o máximo que conseguir (até 3 tentativas). Se não passar, repete com um calço de 2-3 cm sob os calcanhares. Para ver as compensações, faça 5 repetições e filme de frente, de lado e de trás.',
    crit: { 3: 'Tronco paralelo às canelas, coxa abaixo da horizontal, joelhos alinhados aos pés e bastão sobre os pés.', 2: 'Faz o agachamento correto, mas só com um calço sob os calcanhares.', 1: 'Mesmo com o calço: tronco e canelas não paralelos, coxa não passa da horizontal, joelhos saem do alinhamento ou a lombar arredonda.' } },
  { key: 'barreira', label: 'Passo sobre a barreira', bilateral: true,
    how: 'Bastão nos ombros, barreira na altura da tuberosidade da tíbia. Passa uma perna por cima, toca o calcanhar no chão do outro lado e volta, sem perder o alinhamento. Testa os dois lados.',
    crit: { 3: 'Quadril, joelho e tornozelo alinhados, lombar quieta e bastão paralelo à barreira.', 2: 'Perde o alinhamento, mexe a lombar ou o bastão não fica paralelo.', 1: 'Encosta o pé na barreira ou perde o equilíbrio.' } },
  { key: 'avanco', label: 'Avanço em linha', bilateral: true,
    how: 'Bastão nas costas tocando cabeça, coluna torácica e sacro. Pé da frente sobre a linha; distância entre os pés = comprimento da tíbia. Desce até o joelho de trás tocar o chão atrás do calcanhar da frente. Testa os dois lados.',
    crit: { 3: 'Mantém os 3 contatos do bastão, tronco quieto, pés na linha e o joelho toca atrás do calcanhar.', 2: 'Perde um contato do bastão, mexe o tronco, os pés saem da linha ou o joelho não toca atrás do calcanhar.', 1: 'Perde o equilíbrio.' } },
  { key: 'ombro', label: 'Mobilidade de ombro', bilateral: true,
    how: 'Meça o comprimento da mão. Punhos fechados: um passa por cima do ombro e o outro por baixo, o mais perto possível um do outro, sem "andar" com as mãos. Testa os dois lados. Teste de liberação: mão no ombro oposto e levanta o cotovelo (dor = nota 0).',
    crit: { 3: 'Punhos a até 1 comprimento de mão um do outro.', 2: 'Entre 1 e 1,5 comprimento de mão.', 1: 'Mais de 1,5 comprimento de mão.' } },
  { key: 'slr', label: 'Elevação ativa da perna esticada', bilateral: true,
    how: 'Deitado, com um apoio sob os joelhos. Sobe uma perna esticada, com o pé em dorsiflexão, o máximo que conseguir, sem mexer a outra. Veja onde fica o osso do tornozelo em relação à outra perna. Testa os dois lados.',
    crit: { 3: 'O tornozelo chega entre o meio da coxa e a ponta do osso do quadril (espinha ilíaca).', 2: 'Chega entre o meio da coxa e a linha do joelho.', 1: 'Fica abaixo da linha do joelho.' } },
  { key: 'flexao', label: 'Estabilidade do tronco na flexão', bilateral: false,
    how: 'De bruços, polegares na linha da testa (homem) ou do queixo (mulher). Empurra o corpo todo de uma vez, sem a lombar ceder. Teste de liberação: extensão da coluna (press-up); dor = nota 0.',
    crit: { 3: '1 repetição com o corpo em bloco (polegares na testa, homem; no queixo, mulher).', 2: '1 repetição com as mãos mais baixas (queixo, homem; clavícula, mulher).', 1: 'Não faz nem com as mãos mais baixas.' } },
  { key: 'rotacional', label: 'Estabilidade rotacional', bilateral: true,
    how: 'Quatro apoios, com uma tábua ou linha entre as mãos e os joelhos. Estende braço e perna do mesmo lado e leva cotovelo ao joelho, sem perder o alinhamento. Se não conseguir, tenta na diagonal. Testa os dois lados. Teste de liberação: sentar sobre os calcanhares com o peito nas coxas; dor = nota 0.',
    crit: { 3: 'Faz a repetição do mesmo lado (braço e perna do mesmo lado) com a coluna paralela à tábua.', 2: 'Só consegue na diagonal (braço de um lado e perna do outro), com a coluna paralela.', 1: 'Não consegue nem na diagonal.' } },
];
export const TEST_BY_KEY = Object.fromEntries(TESTS.map(t => [t.key, t]));
export const MAX_TOTAL = TESTS.length * 3;
export const SCORE_LABEL = { 0: 'Dor', 1: 'Não completa', 2: 'Com compensação', 3: 'Correto' };

const valid = (n) => Number.isInteger(n) && n >= 1 && n <= 3;

// nota final de um teste: dor = 0; bilateral = pior lado; null = ainda não preenchido
export function testScore(test, r) {
  if (!r) return null;
  if (r.pain) return 0;
  if (test.bilateral) return valid(r.l) && valid(r.r) ? Math.min(r.l, r.r) : null;
  return valid(r.s) ? r.s : null;
}
// assimetria: lados com notas diferentes (o lado mais fraco é o que tem a menor nota)
export function asymmetry(test, r) {
  if (!test.bilateral || !r || r.pain || !valid(r.l) || !valid(r.r) || r.l === r.r) return null;
  return { weak: r.l < r.r ? 'esquerdo' : 'direito', diff: Math.abs(r.l - r.r) };
}

export const BANDS = {
  dor: { label: 'Dor em algum teste: encaminhar antes de corrigir', cls: 'down' },
  atencao: { label: 'Atenção: revise os padrões com nota baixa', cls: 'warn' },
  bom: { label: 'Bom padrão de movimento', cls: 'up' },
  parcial: { label: 'Avaliação incompleta', cls: 'muted' },
};
export function summarize(results = {}) {
  const scores = {}, asym = [], pains = [];
  for (const t of TESTS) {
    const r = results[t.key];
    scores[t.key] = testScore(t, r);
    const a = asymmetry(t, r); if (a) asym.push({ key: t.key, ...a });
    if (scores[t.key] === 0) pains.push(t.key);
  }
  const done = TESTS.filter(t => scores[t.key] != null).length;
  const complete = done === TESTS.length;
  const total = complete ? TESTS.reduce((s, t) => s + scores[t.key], 0) : null;
  // Faixas: até 14 = atenção, 15 ou mais = bom padrão. O FMS aponta o que treinar; sozinho NÃO prevê lesão
  // (Moran et al., 2017), então a faixa serve para priorizar, não para prever. Um padrão com nota 1
  // (não completa o movimento) pede atenção mesmo com o total alto.
  const hasOne = TESTS.some(t => scores[t.key] === 1);
  const band = pains.length ? 'dor' : !complete ? 'parcial' : (total <= 14 || hasOne) ? 'atencao' : 'bom';
  return { scores, asym, pains, done, complete, total, band };
}

// ---------- corretivos ----------
// Ordem de cada lista = prioridade. mob = mobilidade/preparação (vem primeiro); cor = ativação/estabilidade.
const X = (id, sets, reps, tip = '', uni = false) => ({ id, sets, reps, tip, uni });
export const PROTOCOLS = {
  agachamento: {
    mob: [X('EX485', 2, '10 cada lado', 'Joelho vai à frente do pé sem o calcanhar sair do chão.', true), X('EX486', 2, '8 cada lado', 'Gire o quadril devagar, sem arredondar a lombar.', true), X('EX1347', 2, '30s', 'Calcanhar no chão, perna de trás esticada.'), X('EX2082', 2, '10 cada lado', 'Gire o tronco olhando para a mão de cima.', true)],
    cor: [X('EX1573', 3, '8', 'Desça devagar e pause 2s embaixo. Se o calcanhar sair do chão, use um calço.'), X('EX040', 2, '8 cada lado', 'Lombar encostada no chão.', true)],
  },
  barreira: {
    mob: [X('EX2084', 2, '30s cada lado', 'Glúteo contraído, sem arquear a lombar.', true), X('EX486', 2, '8 cada lado', 'Movimento lento e controlado.', true)],
    cor: [X('EX2088', 3, '20-30s cada lado', 'Quadril nivelado, joelho levemente flexionado.', true), X('EX1585', 2, '12 cada lado', 'Quadril empilhado, sem rolar para trás.', true), X('EX1786', 2, '8 cada lado', 'Quadril parado enquanto a perna sobe.', true)],
  },
  avanco: {
    mob: [X('EX2084', 2, '30s cada lado', 'Glúteo contraído, tronco alto.', true), X('EX485', 2, '10 cada lado', 'Joelho à frente do pé, calcanhar no chão.', true)],
    cor: [X('EX2088', 3, '20-30s cada lado', 'Olhar fixo à frente.', true), X('EX1585', 2, '12 cada lado', 'Glúteo médio ativo.', true), X('EX2070', 2, '8 cada lado', 'Sem carga, desça devagar mantendo o tronco alto.', true)],
  },
  ombro: {
    mob: [X('EX2086', 2, '10', 'Braços esticados, vá só até onde não arquear a lombar.'), X('EX2085', 2, '10', 'Costas, lombar e cabeça encostadas na parede.'), X('EX1245', 2, '30s cada lado', 'Sem elevar o ombro.', true), X('EX1121', 2, '30s cada lado', 'Alongue o lado do tronco, sem inclinar para a frente.', true)],
    cor: [X('EX252', 2, '15 cada lado', 'Cotovelo colado ao corpo, carga leve.', true), X('EX158', 2, '15', 'Puxe a corda em direção ao rosto, cotovelos altos.'), X('EX1776', 2, '12', 'Carga leve, polegares para cima.')],
  },
  slr: {
    mob: [X('EX1431', 2, '30s cada lado', 'Perna esticada, sem arredondar a coluna.', true), X('EX2084', 2, '30s cada lado', 'Alonga o flexor do quadril da perna de trás.', true)],
    cor: [X('EX2078', 2, '8 cada lado', 'Lombar colada no chão enquanto desliza a perna.', true), X('EX040', 2, '8 cada lado', 'Respire soltando o ar ao estender a perna.', true), X('EX349', 2, '12', 'Suba contraindo o glúteo, sem arquear a lombar.')],
  },
  flexao: {
    mob: [X('EX2080', 2, '10', 'Movimento suave, no ritmo da respiração.'), X('EX2082', 2, '10 cada lado', 'Gire o tronco olhando para a mão de cima.', true)],
    cor: [X('EX054', 3, '20-30s', 'Corpo em linha, costelas fechadas e glúteo contraído.'), X('EX040', 2, '8 cada lado', 'Lombar encostada no chão.', true), X('EX393', 2, '8', 'Flexão com apoio alto: corpo em bloco, sem a lombar ceder.')],
  },
  rotacional: {
    mob: [X('EX2080', 2, '10', 'Movimento suave, sem forçar a amplitude.'), X('EX486', 2, '8 cada lado', 'Gire o quadril devagar.', true)],
    cor: [X('EX2081', 3, '6 cada lado', 'Segure 3s com braço e perna esticados, coluna paralela ao chão.', true), X('EX2061', 2, '20-30s cada lado', 'Quadril alto, corpo em linha.', true), X('EX2087', 2, '10 cada lado', 'Resista à rotação, tronco parado.', true)],
  },
};
export const BLOCK_MAX = { mob: 3, cor: 3 };

// Monta o plano de correção a partir das notas. Regras:
//  - dor (nota 0): vira alerta (encaminhar) e NÃO recebe corretivo;
//  - nota 1: protocolo completo; nota 2: mobilidade (2) + 1 corretivo; nota 3: nada;
//  - prioridade: menor nota primeiro; assimetria desempata (lado fraco primeiro);
//  - bloco curto pra colocar na ficha: até 3 de mobilidade + até 3 de estabilidade (mobilidade vem primeiro).
export function buildPlan(results = {}) {
  const s = summarize(results);
  const alerts = [];
  for (const k of s.pains) alerts.push({ type: 'dor', key: k, text: `Dor no teste "${TEST_BY_KEY[k].label}": não prescreva corretivo para esse padrão. Encaminhe para avaliação (médico ou fisioterapeuta) e evite o movimento até a liberação.` });
  for (const a of s.asym) alerts.push({ type: 'assimetria', key: a.key, text: `Assimetria em "${TEST_BY_KEY[a.key].label}": lado ${a.weak} mais fraco. Comece por ele e faça 1 série extra.` });
  const priorities = [];
  TESTS.forEach((t, i) => {
    const score = s.scores[t.key];
    if (score == null || score === 0 || score === 3) return;
    const asym = s.asym.find(a => a.key === t.key) || null, p = PROTOCOLS[t.key];
    const take = (list, n) => list.slice(0, n).map(e => ({ ...e, test: t.key, weak: asym && e.uni ? asym.weak : null,
      note: asym && e.uni ? `Lado ${asym.weak} mais fraco (${t.label.toLowerCase()}): comece por ele e faça 1 série a mais.` : '' }));
    priorities.push({
      key: t.key, label: t.label, score, asym, order: i,
      mob: take(p.mob, score === 1 ? p.mob.length : 2),
      cor: take(p.cor, score === 1 ? p.cor.length : 1),
    });
  });
  priorities.sort((a, b) => a.score - b.score || (b.asym ? 1 : 0) - (a.asym ? 1 : 0) || a.order - b.order);

  const comp = readComp(results);
  if (comp.painIgnored) alerts.push({ type: 'dor', key: 'compensacao', text: 'Houve dor no agachamento: as compensações marcadas nele ficaram fora do bloco. Encaminhe antes de corrigir.' });
  const steps = comp.any;
  let block;
  if (steps) {
    // Bloco em 4 passos: as compensações vêm na frente; os outros testes entram como "alongar" e "ativar".
    const extra = priorities.filter(p => !(p.key === 'agachamento' && comp.agach.length)).map(p => ({
      alongar: p.mob.map(e => ({ id: e.id, side: e.weak ? [e.weak] : [], uni: e.uni, tip: e.tip, reps: e.reps, sets: e.sets })),
      ativar: p.cor.map(e => ({ id: e.id, side: e.weak ? [e.weak] : [], uni: e.uni, tip: INFO[e.id]?.tip ?? e.tip, reps: e.reps, sets: 2 })),
    }));
    block = buildSteps(results, extra);
  } else {
    const uniq = (list, n) => { const seen = new Set(), out = []; for (const e of list) { if (!seen.has(e.id)) { seen.add(e.id); out.push(e); } if (out.length >= n) break; } return out; };
    block = [...uniq(priorities.flatMap(p => p.mob), BLOCK_MAX.mob).map(e => ({ ...e, kind: 'mob' })), ...uniq(priorities.flatMap(p => p.cor), BLOCK_MAX.cor).map(e => ({ ...e, kind: 'cor' }))];
  }
  return { summary: s, alerts, priorities, block, steps, comp };
}

// Compara duas avaliações (a anterior e a atual): por teste, a nota anterior e se subiu, caiu ou ficou igual.
export function compare(prev, cur) {
  const tests = {};
  for (const t of TESTS) {
    const a = prev.scores[t.key], b = cur.scores[t.key];
    tests[t.key] = { prev: a, cur: b, delta: a != null && b != null ? b - a : null };
  }
  return { tests, totalDelta: prev.total != null && cur.total != null ? cur.total - prev.total : null };
}
