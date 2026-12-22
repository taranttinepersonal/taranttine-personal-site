// Compensações do agachamento (braços acima da cabeça e unilateral) e o bloco corretivo em 4 passos:
// soltar, alongar, ativar e integrar. Funções puras, sem Supabase.
// A ligação "compensação -> músculo" é hipótese para testar e reavaliar, não diagnóstico.
// Ficam em results._comp: { agach: [chaves], lado, calco, maos, uni: { l: [], r: [] }, uniDor, semRolo }.

export const VIEWS = { frente: 'De frente', lado: 'De lado', tras: 'De trás' };

// e = músculos que costumam estar curtos ou trabalhando demais; p = os que costumam participar pouco
export const SQUAT = {
  pes_fora: { view: 'frente', label: 'Pés viram para fora',
    e: 'panturrilha (sóleo e lateral) e bíceps femoral', p: 'gastrocnêmio medial, posteriores mediais e glúteos',
    soltar: ['EX2089', 'EX2092'], alongar: ['EX1347', 'EX1431'], ativar: ['EX326', 'EX1070', 'EX349'], integrar: ['EX883'] },
  pes_desabam: { view: 'frente', label: 'Arco do pé desaba',
    e: 'panturrilha lateral, tensor da fáscia lata e bíceps femoral', p: 'tibiais, gastrocnêmio medial e glúteo médio',
    soltar: ['EX2089', 'EX2091'], alongar: ['EX1347', 'EX2084:tfl'], ativar: ['EX2099', 'EX2098', 'EX1070'], integrar: ['EX883'] },
  joelho_dentro: { view: 'frente', label: 'Joelhos para dentro',
    e: 'adutores, tensor da fáscia lata, panturrilha lateral e bíceps femoral', p: 'glúteo médio e máximo, tibiais e posteriores mediais',
    soltar: ['EX2090', 'EX2091', 'EX2089'], alongar: ['EX1660', 'EX2084:tfl', 'EX1347'], ativar: ['EX1070', 'EX349', 'EX2098'], integrar: ['EX272', 'EX883'] },
  joelho_fora: { view: 'frente', label: 'Joelhos para fora',
    e: 'piriforme, bíceps femoral, glúteo mínimo e panturrilha', p: 'adutores, posteriores mediais e glúteo máximo',
    soltar: ['EX2094', 'EX2092', 'EX2089'], alongar: ['EX1659', 'EX1431', 'EX1347'], ativar: ['EX1808', 'EX326', 'EX349'], integrar: ['EX272'] },
  tronco_frente: { view: 'lado', label: 'Tronco cai muito à frente',
    e: 'panturrilha, flexores do quadril e abdômen superficial', p: 'tibial anterior, glúteo máximo, eretores e core profundo',
    soltar: ['EX2089', 'EX2093'], alongar: ['EX1347', 'EX2084'], ativar: ['EX349', 'EX2098', 'EX2081'], integrar: ['EX272', 'EX1514'] },
  lombar_arqueia: { view: 'lado', label: 'Lombar arqueia',
    e: 'flexores do quadril, eretores e grande dorsal', p: 'glúteo máximo, posteriores e core profundo',
    soltar: ['EX2093', 'EX2095'], alongar: ['EX2084', 'EX1317'], ativar: ['EX349', 'EX040', 'EX054'], integrar: ['EX272'] },
  lombar_arredonda: { view: 'lado', label: 'Lombar arredonda',
    e: 'posteriores de coxa, adutor magno e abdômen superficial', p: 'glúteo máximo, eretores, flexores do quadril e core profundo',
    soltar: ['EX2092', 'EX2090'], alongar: ['EX1431', 'EX1660'], ativar: ['EX349', 'EX2100', 'EX2081'], integrar: ['EX272'] },
  bracos_caem: { view: 'lado', label: 'Braços caem à frente',
    e: 'grande dorsal, redondo maior e peitorais', p: 'trapézio médio e inferior, romboides e manguito rotador',
    soltar: ['EX2095', 'EX2096', 'EX2097'], alongar: ['EX1317', 'EX1245'], ativar: ['EX1776', 'EX252'], integrar: ['EX1207'] },
  calcanhar_sobe: { view: 'tras', label: 'Calcanhar sai do chão',
    e: 'sóleo', p: 'tibial anterior',
    soltar: ['EX2089'], alongar: ['EX1347', 'EX485'], ativar: ['EX2098'], integrar: ['EX1573'] },
  desvio_lado: { view: 'tras', label: 'Quadril foge para um lado', asym: true,
    e: 'do lado para onde foge: adutores e tensor da fáscia lata. Do outro: piriforme, bíceps femoral e panturrilha', p: 'glúteo médio do lado para onde foge e adutores do outro',
    soltar: ['EX2090@mesmo', 'EX2094@outro', 'EX2091@mesmo', 'EX2089@outro'], alongar: ['EX2084:tfl@mesmo', 'EX1659@outro', 'EX1347@outro'], ativar: ['EX1070@mesmo', 'EX1808@outro'], integrar: ['EX272'] },
};

export const SINGLE = {
  uni_joelho: { label: 'Joelho para dentro',
    soltar: ['EX2090', 'EX2091', 'EX2089'], alongar: ['EX1660', 'EX2084:tfl', 'EX1347'], ativar: ['EX1070', 'EX349'], integrar: ['EX883'] },
  uni_cai: { label: 'Quadril cai',
    soltar: ['EX2090'], alongar: ['EX1660'], ativar: ['EX1070', 'EX2061'], integrar: ['EX288'] },
  uni_sobe: { label: 'Quadril sobe',
    soltar: ['EX2091'], alongar: ['EX2084:tfl'], ativar: ['EX1070', 'EX1808'], integrar: ['EX288'] },
  uni_gira: { label: 'Tronco gira',
    soltar: ['EX2090', 'EX2094'], alongar: ['EX1660', 'EX1659'], ativar: ['EX2087', 'EX2061', 'EX349'], integrar: ['EX883'] },
};

// Ordem em que as compensações disputam as vagas do bloco
const PRIORITY = ['joelho_dentro', 'uni_joelho', 'lombar_arqueia', 'tronco_frente', 'uni_cai', 'uni_sobe', 'bracos_caem', 'lombar_arredonda', 'joelho_fora', 'pes_desabam', 'pes_fora', 'calcanhar_sobe', 'desvio_lado', 'uni_gira'];

export const PHASES = ['soltar', 'alongar', 'ativar', 'integrar'];
export const PHASE_LABEL = { soltar: '1 · soltar', alongar: '2 · alongar', ativar: '3 · ativar', integrar: '4 · integrar' };
export const PHASE_MAX = { soltar: 3, alongar: 3, ativar: 3, integrar: 1 };

// reg = região (pe, quadril, tronco, ombro), usada pelos testes com calço e com mãos na cintura; uni = um lado por vez
const I = (reg, uni, tip, reps = '') => ({ reg, uni, tip, reps });
export const INFO = {
  EX2089: I('pe', true, 'Role devagar, sem prender a respiração.'),
  EX2090: I('quadril', true, 'Rolo na parte de dentro da coxa.'),
  EX2091: I('quadril', true, 'Fique perto do quadril e não role em cima do joelho.'),
  EX2092: I('quadril', true, 'Role do glúteo até antes do joelho.'),
  EX2093: I('quadril', true, 'Role do quadril até antes do joelho.'),
  EX2094: I('quadril', true, 'Cruze a perna do lado que vai soltar.'),
  EX2095: I('ombro', true, 'Deitado de lado, rolo logo abaixo da axila.'),
  EX2096: I('ombro', false, 'Mãos na nuca. Role só o meio das costas, sem descer pra lombar.'),
  EX2097: I('ombro', true, 'Bolinha entre o peito e a parede, perto do ombro. Pressão leve.'),
  EX1347: I('pe', true, 'Calcanhar no chão e perna de trás esticada.'),
  EX485: I('pe', true, 'Joelho vai à frente do pé sem o calcanhar sair do chão.', '10 cada lado'),
  EX1660: I('quadril', false, 'Afaste os joelhos e leve o quadril pra trás sem forçar.'),
  EX1431: I('quadril', true, 'Puxe a perna até sentir alongar, sem tirar o quadril do chão.'),
  EX1659: I('quadril', true, 'Tornozelo sobre o joelho e tronco à frente, coluna reta.'),
  EX2084: I('quadril', true, 'Contraia o glúteo da perna de trás, sem arquear a lombar.'),
  EX1317: I('ombro', false, 'Leve o quadril em direção aos calcanhares e deixe o peito descer.'),
  EX1245: I('ombro', false, 'Sem elevar os ombros.'),
  EX1070: I('quadril', true, 'Suba a perna sem rolar o quadril pra trás. Segure 2s e desça em 4s.'),
  EX349: I('quadril', false, 'Aperte o glúteo em cima por 2s e desça em 4s, sem arquear a lombar.'),
  EX326: I('quadril', false, 'Pontas dos pés um pouco pra dentro. Volte em 4s.'),
  EX1808: I('quadril', true, 'Suba a perna de baixo, segure 2s e desça em 4s.'),
  EX040: I('tronco', false, 'Lombar encostada no chão do começo ao fim.', '8 cada lado'),
  EX054: I('tronco', false, 'Corpo em linha, costelas fechadas e glúteo contraído.', '20 a 30s'),
  EX2081: I('tronco', false, 'Estique braço e perna opostos e segure 2s, sem girar o quadril.', '8 cada lado'),
  EX2087: I('tronco', true, 'Empurre à frente sem deixar o tronco girar.', '10 cada lado'),
  EX2061: I('tronco', true, 'Quadril alto e corpo em linha.', '20 a 30s cada lado'),
  EX252: I('ombro', true, 'Cotovelo colado no corpo e carga leve. Volte em 4s.'),
  EX1776: I('ombro', false, 'Carga leve. Segure 2s em cima e desça em 4s.'),
  EX2098: I('pe', false, 'Calcanhares no chão. Suba as pontas, segure 2s e desça em 4s.'),
  EX2099: I('pe', false, 'Aperte a bolinha entre os calcanhares enquanto sobe e desce.'),
  EX2100: I('quadril', true, 'Joelho acima do quadril por 2s, sem jogar o tronco pra trás.'),
  EX272: I('quadril', false, 'Desça devagar com os joelhos na direção dos pés.'),
  EX883: I('quadril', true, 'Suba, equilibre 2s em cima e desça controlando. Comece sem peso.'),
  EX1207: I('ombro', false, 'Agache, suba e puxe o elástico juntando as escápulas.'),
  EX1514: I('tronco', false, 'Agache e suba levando os braços acima da cabeça, sem arquear a lombar.'),
  EX1573: I('quadril', false, 'Use um calço sob os calcanhares enquanto o tornozelo não ganha amplitude.'),
  EX288: I('quadril', true, 'Quadril quadrado pro chão. Comece sem peso.'),
};
const TFL_TIP = 'Incline o tronco para o lado oposto ao joelho de trás, para alongar a lateral do quadril.';
const DOSE = { soltar: { sets: 1, reps: '30s' }, alongar: { sets: 1, reps: '30s' }, ativar: { sets: 2, reps: '10 a 15' }, integrar: { sets: 2, reps: '10 a 15' } };

const other = (side) => (side === 'esquerdo' ? 'direito' : 'esquerdo');

// quais compensações estão marcadas (ignora o que teve dor)
export function readComp(results = {}) {
  const c = results._comp || {};
  const agach = results.agachamento?.pain ? [] : (c.agach || []).filter(k => SQUAT[k]);
  const uni = { l: [], r: [] };
  if (!c.uniDor) for (const s of ['l', 'r']) uni[s] = (c.uni?.[s] || []).filter(k => SINGLE[k]);
  const painIgnored = (results.agachamento?.pain && (c.agach || []).length > 0) || (!!c.uniDor && ((c.uni?.l || []).length + (c.uni?.r || []).length) > 0);
  return { agach, uni, lado: c.lado || '', calco: c.calco || '', maos: c.maos || '', uniDor: !!c.uniDor, semRolo: !!c.semRolo, painIgnored, any: agach.length > 0 || uni.l.length > 0 || uni.r.length > 0 };
}

export function compLabels(results) {
  const c = readComp(results);
  const lado = (k) => (k === 'desvio_lado' && c.lado ? ` (${c.lado})` : '');
  return {
    agach: c.agach.map(k => SQUAT[k].label + lado(k)),
    uni: ['l', 'r'].flatMap(s => c.uni[s].map(k => `${SINGLE[k].label} (${s === 'l' ? 'esquerda' : 'direita'})`)),
  };
}

// chaves "l:uni_joelho" para comparar duas avaliações
export function compKeys(results) {
  const c = readComp(results);
  return new Map([
    ...c.agach.map(k => [k, SQUAT[k].label]),
    ...['l', 'r'].flatMap(s => c.uni[s].map(k => [`${s}:${k}`, `${SINGLE[k].label} no unilateral ${s === 'l' ? 'esquerdo' : 'direito'}`])),
  ]);
}

// leitura dos dois testes que mostram de onde vem a compensação
export function causes(results) {
  const c = readComp(results), out = [];
  if (c.calco === 'melhora') out.push('Melhorou com calço no calcanhar: comece pelo tornozelo e pelo pé.');
  if (c.calco === 'mantem') out.push('Continuou mesmo com o calço: comece pelo quadril.');
  if (c.maos === 'melhora') out.push('Melhorou com as mãos na cintura: comece pelo dorsal e pelo peitoral.');
  if (c.maos === 'mantem') out.push('Continuou com as mãos na cintura: comece pelos flexores do quadril e pelo core.');
  return out;
}

// regiões que passam na frente, conforme os testes com calço e com mãos na cintura
function preferred(key, c) {
  if (['joelho_dentro', 'tronco_frente', 'pes_desabam', 'pes_fora'].includes(key) && c.calco) return c.calco === 'melhora' ? ['pe'] : ['quadril'];
  if (key === 'lombar_arqueia' && c.maos) return c.maos === 'melhora' ? ['ombro'] : ['quadril', 'tronco'];
  return null;
}

function parse(code) {
  const [head, rel] = code.split('@');
  const [id, variant] = head.split(':');
  return { id, variant: variant || '', rel: rel || '' };
}

// Monta o bloco. extra = corretivos dos outros testes do FMS ({ alongar: [...], ativar: [...] }, já no formato de item).
export function buildSteps(results, extra = []) {
  const c = readComp(results);
  const sources = [];
  for (const key of PRIORITY) {
    const single = !!SINGLE[key];
    const sides = single ? ['l', 'r'].filter(s => c.uni[s].includes(key)) : [];
    if (single ? !sides.length : !c.agach.includes(key)) continue;
    const def = single ? SINGLE[key] : SQUAT[key];
    const pref = preferred(key, c);
    const src = {};
    for (const phase of PHASES) {
      let list = def[phase].map(parse).map(p => {
        let side = sides.map(s => (s === 'l' ? 'esquerdo' : 'direito'));
        let only = false;
        if (def.asym && p.rel && c.lado) { side = [p.rel === 'mesmo' ? c.lado : other(c.lado)]; only = true; }
        return { ...p, side, only };
      });
      if (pref) list = [...list].sort((a, b) => (pref.includes(INFO[a.id].reg) ? 0 : 1) - (pref.includes(INFO[b.id].reg) ? 0 : 1));
      src[phase] = list;
    }
    sources.push(src);
  }
  for (const e of extra) sources.push(e);

  const block = [];
  for (const phase of PHASES) {
    if (phase === 'soltar' && c.semRolo) continue;
    const picked = new Map();
    const depthMax = Math.max(0, ...sources.map(s => (s[phase] || []).length));
    for (let d = 0; d < depthMax; d++) {
      for (const s of sources) {
        const it = (s[phase] || [])[d];
        if (!it) continue;
        const cur = picked.get(it.id);
        if (cur) { (it.side || []).forEach(x => cur.sides.add(x)); if (!it.only) cur.only = false; continue; }
        if (picked.size >= PHASE_MAX[phase]) continue;
        picked.set(it.id, { ...it, sides: new Set(it.side || []), only: !!it.only });
      }
    }
    for (const it of picked.values()) {
      const info = INFO[it.id];
      const sides = [...it.sides];
      const one = sides.length === 1 ? sides[0] : '';
      let reps = it.reps || info?.reps || DOSE[phase].reps;
      if (info?.uni && !/cada lado/.test(reps) && !(one && it.only)) reps += ' cada lado';
      const note = !one || !(info?.uni ?? it.uni) ? '' : it.only ? `Só no lado ${one}.` : `Comece pelo lado ${one} e faça 1 série a mais nele.`;
      block.push({ id: it.id, kind: phase, sets: it.sets || DOSE[phase].sets, reps, tip: it.variant === 'tfl' ? TFL_TIP : [phase === 'soltar' ? 'Pare no ponto mais sensível.' : '', it.tip ?? info?.tip ?? ''].filter(Boolean).join(' '), note });
    }
  }
  return block;
}
