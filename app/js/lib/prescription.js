// Motor de prescrição: mesma lógica da planilha "Prescrição Taranttine"
// (Numbers), agora na plataforma. Tudo aqui é puro (sem DOM, sem Supabase),
// para poder ser testado e reaproveitado no PDF e no app do aluno.
//
// Cada alimento de uma refeição-modelo tem um papel:
//   P = fonte de proteína, C = carboidrato, G = gordura, L = livre (verduras),
//   X = porção fixa (ex: 1 pote de iogurte; conta nos macros mas não escala)
// e é ajustado para bater o macro do seu papel, na ordem C → P → G,
// descontando o que os outros papéis já trazem. L fica na quantidade-base.

let tacoCache = null;

export async function loadTaco() {
  if (tacoCache) return tacoCache;
  const res = await fetch('/app/data/taco.json');
  const json = await res.json();
  const map = new Map();
  json.alimentos.forEach(([id, nome, grupo, kcal, prot, carb, gord, fibra]) => {
    map.set(id, { id, nome, grupo, kcal, prot: prot || 0, carb: carb || 0, gord: gord || 0, fibra });
  });
  tacoCache = map;
  return map;
}

// Nomes curtos para o plano (a TACO usa nomes técnicos longos).
export const FRIENDLY = {
  1: 'Arroz integral cozido', 3: 'Arroz branco cozido', 7: 'Aveia em flocos', 52: 'Pão de forma integral',
  53: 'Pão francês', 70: 'Abobrinha cozida', 78: 'Alface', 88: 'Batata-doce cozida', 91: 'Batata inglesa cozida',
  100: 'Brócolis cozido', 109: 'Cenoura cozida', 129: 'Mandioca cozida', 142: 'Pepino', 149: 'Repolho',
  157: 'Tomate', 163: 'Abacate', 182: 'Banana prata', 214: 'Laranja pera', 222: 'Maçã fuji', 225: 'Mamão formosa',
  226: 'Mamão papaia', 235: 'Melancia', 239: 'Morango', 256: 'Uva itália', 260: 'Azeite de oliva extra virgem',
  301: 'Merluza assada', 377: 'Patinho grelhado', 410: 'Peito de frango grelhado', 439: 'Presunto magro',
  448: 'Iogurte natural', 456: 'Leite em pó desnatado', 461: 'Queijo minas frescal', 488: 'Ovo cozido', 507: 'Mel de abelha', 533: 'Cuscuz de milho',
  557: 'Amendoim',
  344: 'Contra-filé grelhado', 346: 'Contra-filé magro grelhado', 381: 'Picanha grelhada', 326: 'Carne moída (acém) cozida',
  370: 'Miolo de alcatra grelhado', 413: 'Sobrecoxa de frango assada', 398: 'Coxa de frango cozida', 432: 'Lombo de porco assado',
  317: 'Salmão grelhado', 318: 'Sardinha assada', 356: 'Fígado bovino grelhado', 262: 'Manteiga sem sal', 347: 'Costela bovina assada', 353: 'Cupim assado', 361: 'Fraldinha com gordura cozida',
  342: 'Contra-filé de costela grelhado', 411: 'Sobrecoxa com pele assada', 430: 'Costela de porco assada', 490: 'Ovo frito', 463: 'Queijo mozarela', 469: 'Ricota', 561: 'Feijão carioca cozido', 567: 'Feijão preto cozido', 589: 'Castanha-do-pará', 594: 'Linhaça',
};

export function foodName(food) {
  return FRIENDLY[food.id] || food.nome;
}

// Alimentos próprios (custom_foods) entram no mesmo mapa da TACO com a
// chave "c:<id>" e, se tiverem grupo, nas listas de substituição.
let groups = null;
function currentGroups() { return groups || SUB_GROUPS; }

export function registerCustomFoods(taco, rows) {
  groups = SUB_GROUPS.map(g => ({ ...g, ids: [...g.ids] }));
  (rows || []).forEach(r => {
    const key = `c:${r.id}`;
    taco.set(key, {
      id: key, nome: r.nome, grupo: r.grupo || 'Alimentos próprios', kcal: Number(r.kcal), prot: Number(r.prot) || 0,
      carb: Number(r.carb) || 0, gord: Number(r.gord) || 0, fibra: r.fibra, custom: true,
      unidadeNome: r.unidade_nome || null, unidadeG: Number(r.unidade_g) || null, soUnidade: !!r.so_unidade,
    });
    if (r.grupo) {
      let g = groups.find(x => x.nome === r.grupo);
      if (!g) { g = { nome: r.grupo, ids: [] }; groups.push(g); }
      g.ids.push(key);
    }
  });
}

// Modelos do banco substituem os padrão de mesmo código; inativos somem.
export function mergeModels(rows) {
  const byCode = new Map(MODELS.map(m => [m.code, { ...m, padrao: true }]));
  (rows || []).forEach(r => {
    if (r.ativo === false) { byCode.delete(r.code); return; }
    byCode.set(r.code, { code: r.code, tipo: r.tipo, nome: r.nome, items: r.items, padrao: false, dbId: r.id });
  });
  return [...byCode.values()];
}

// Grupos de substituição: alimentos que se trocam entre si.
export const SUB_GROUPS = [
  { nome: 'Cereais e tubérculos', ids: [3, 1, 88, 129, 91, 533] },
  { nome: 'Pães e aveia', ids: [53, 52, 533, 7] },
  { nome: 'Feijões', ids: [561, 567] },
  { nome: 'Frutas', ids: [182, 222, 226, 225, 214, 239, 235, 256] },
  { nome: 'Carnes e peixes', ids: [410, 377, 301, 344, 346, 381, 326, 370, 413, 398, 432, 317, 318, 347, 353, 361, 342, 411, 430] },
  { nome: 'Vísceras', ids: [356] },
  { nome: 'Proteínas do café e lanche', ids: [488, 490, 461, 456, 439, 463, 469] },
  { nome: 'Gorduras boas', ids: [260, 589, 557, 163, 594] },
  { nome: 'Gorduras de cozinha', ids: [262] },
  { nome: 'Verduras e legumes', ids: [78, 157, 100, 70, 109, 149, 142] },
  { nome: 'Doces', ids: [507] },
];

export const MODELS = [
  { code: 'CAF-A', tipo: 'CAF', nome: 'Café tradicional', items: [[53, 50, 'C'], [488, 100, 'P'], [461, 30, 'P'], [226, 150, 'C']] },
  { code: 'CAF-B', tipo: 'CAF', nome: 'Café prático', items: [[448, 170, 'X'], [456, 20, 'P'], [7, 30, 'C'], [182, 90, 'C'], [594, 10, 'G']] },
  { code: 'CAF-C', tipo: 'CAF', nome: 'Café low carb', items: [[488, 150, 'P'], [461, 40, 'P'], [163, 80, 'G']] },
  { code: 'CAF-D', tipo: 'CAF', nome: 'Café com cuscuz', items: [[533, 120, 'C'], [488, 100, 'P'], [225, 150, 'C']] },
  { code: 'LAN-A', tipo: 'LAN', nome: 'Fruta + castanha', items: [[182, 90, 'C'], [589, 15, 'G']] },
  { code: 'LAN-B', tipo: 'LAN', nome: 'Iogurte + fruta', items: [[448, 170, 'X'], [456, 15, 'P'], [239, 100, 'C'], [7, 20, 'C']] },
  { code: 'LAN-C', tipo: 'LAN', nome: 'Sanduíche', items: [[52, 50, 'C'], [461, 30, 'P'], [439, 30, 'P'], [157, 40, 'L']] },
  { code: 'LAN-D', tipo: 'LAN', nome: 'Lanche low carb', items: [[488, 100, 'P'], [557, 20, 'G']] },
  { code: 'PRA-A', tipo: 'PRA', nome: 'Prato brasileiro com frango', items: [[3, 150, 'C'], [561, 100, 'C'], [410, 120, 'P'], [78, 40, 'L'], [157, 60, 'L'], [260, 5, 'G']] },
  { code: 'PRA-B', tipo: 'PRA', nome: 'Batata-doce com patinho', items: [[88, 200, 'C'], [377, 120, 'P'], [100, 80, 'L'], [260, 5, 'G']] },
  { code: 'PRA-C', tipo: 'PRA', nome: 'Prato low carb', items: [[377, 150, 'P'], [100, 100, 'L'], [70, 100, 'L'], [260, 10, 'G']] },
  { code: 'PRA-D', tipo: 'PRA', nome: 'Peixe com arroz integral', items: [[1, 150, 'C'], [567, 100, 'C'], [301, 150, 'P'], [109, 60, 'L'], [260, 5, 'G']] },
  { code: 'PRA-E', tipo: 'PRA', nome: 'Mandioca com frango', items: [[129, 150, 'C'], [410, 130, 'P'], [149, 50, 'L'], [157, 50, 'L'], [260, 5, 'G']] },
  { code: 'CEI-A', tipo: 'CEI', nome: 'Iogurte com aveia', items: [[448, 170, 'X'], [456, 10, 'P'], [7, 15, 'C']] },
  { code: 'CEI-B', tipo: 'CEI', nome: 'Ovos', items: [[488, 100, 'P'], [157, 50, 'L']] },
  { code: 'CEI-C', tipo: 'CEI', nome: 'Fruta + castanha', items: [[214, 150, 'C'], [589, 10, 'G']] },

  // Linha base animal (código com AN). Sem C = serve também para a carnívora estrita.
  { code: 'CAF-AN-A', tipo: 'CAF', nome: 'Ovos, mozarela e fruta', items: [[488, 100, 'P'], [463, 40, 'P'], [226, 120, 'C']] },
  { code: 'CAF-AN-B', tipo: 'CAF', nome: 'Ovos, ricota e iogurte natural', items: [[488, 100, 'P'], [469, 50, 'P'], [448, 170, 'X'], [182, 60, 'C']] },
  { code: 'CAF-AN-D', tipo: 'CAF', nome: 'Ovos fritos e picanha (estrita)', items: [[490, 100, 'P'], [381, 80, 'P']] },
  { code: 'CAF-AN-C', tipo: 'CAF', nome: 'Ovos e carne na manteiga (estrita)', items: [[488, 100, 'P'], [346, 80, 'P'], [262, 5, 'G']] },
  { code: 'LAN-AN-A', tipo: 'LAN', nome: 'Iogurte natural com fruta', items: [[448, 170, 'X'], [456, 15, 'P'], [239, 80, 'C']] },
  { code: 'LAN-AN-B', tipo: 'LAN', nome: 'Ovos cozidos (estrita)', items: [[488, 100, 'P']] },
  { code: 'LAN-AN-C', tipo: 'LAN', nome: 'Queijo e fruta', items: [[463, 30, 'P'], [222, 100, 'C']] },
  { code: 'PRA-AN-A', tipo: 'PRA', nome: 'Contra-filé com batata', items: [[344, 180, 'P'], [91, 120, 'C'], [78, 30, 'L'], [262, 5, 'G']] },
  { code: 'PRA-AN-B', tipo: 'PRA', nome: 'Picanha com mandioca', items: [[381, 180, 'P'], [129, 80, 'C']] },
  { code: 'PRA-AN-C', tipo: 'PRA', nome: 'Sobrecoxa com batata-doce e legumes', items: [[413, 180, 'P'], [88, 100, 'C'], [100, 80, 'L'], [262, 5, 'G']] },
  { code: 'PRA-AN-D', tipo: 'PRA', nome: 'Salmão com batata-doce', items: [[317, 150, 'P'], [88, 120, 'C'], [109, 50, 'L']] },
  { code: 'PRA-AN-I', tipo: 'PRA', nome: 'Costela bovina assada (estrita)', items: [[347, 200, 'P']] },
  { code: 'PRA-AN-J', tipo: 'PRA', nome: 'Cupim assado com ovo (estrita)', items: [[353, 180, 'P'], [490, 50, 'X']] },
  { code: 'PRA-AN-K', tipo: 'PRA', nome: 'Picanha com gordura (estrita)', items: [[381, 220, 'P']] },
  { code: 'PRA-AN-L', tipo: 'PRA', nome: 'Fraldinha com gordura (estrita)', items: [[361, 220, 'P']] },
  { code: 'PRA-AN-M', tipo: 'PRA', nome: 'Sobrecoxa com pele e ovo (estrita)', items: [[411, 200, 'P'], [490, 50, 'X']] },
  { code: 'PRA-AN-E', tipo: 'PRA', nome: 'Carne moída com ovo (estrita)', items: [[326, 150, 'P'], [488, 50, 'X'], [262, 10, 'G']] },
  { code: 'PRA-AN-F', tipo: 'PRA', nome: 'Fígado acebolado com batata (1x/semana)', items: [[356, 120, 'P'], [91, 100, 'C']] },
  { code: 'PRA-AN-G', tipo: 'PRA', nome: 'Contra-filé com ovos (estrita)', items: [[344, 180, 'P'], [488, 50, 'X'], [262, 10, 'G']] },
  { code: 'PRA-AN-H', tipo: 'PRA', nome: 'Sardinha assada (estrita)', items: [[318, 150, 'P'], [488, 50, 'X'], [262, 10, 'G']] },
  { code: 'CEI-AN-A', tipo: 'CEI', nome: 'Ovos (estrita)', items: [[488, 100, 'P']] },
  { code: 'CEI-AN-B', tipo: 'CEI', nome: 'Iogurte natural', items: [[448, 170, 'X'], [456, 10, 'P']] },
];

// Linhas de prescrição. carbMax = teto de carboidrato do dia (g); a
// gordura completa as calorias.
export const LINHAS = {
  padrao: { nome: 'Padrão', carbMax: null },
  base_animal: { nome: 'Base animal (adaptada)', carbMax: 100 },
  carnivora: { nome: 'Carnívora estrita', carbMax: 20 },
};

export const isAnimalModel = m => /(^|-)AN(-|$)/.test(m.code);
export const isStrictModel = m => isAnimalModel(m) && !m.items.some(([, , role]) => role === 'C');

export function modelsForLinha(models, linha) {
  if (linha === 'carnivora') return models.filter(isStrictModel);
  if (linha === 'base_animal') return models.filter(isAnimalModel);
  return models.filter(m => !isAnimalModel(m));
}

export function applyLinha(target, linha, carbMax) {
  const lim = Number(carbMax ?? LINHAS[linha]?.carbMax);
  if (!LINHAS[linha]?.carbMax || !(lim >= 0)) return target;
  const carb_g = Math.min(target.carb_g, lim);
  const fat_g = Math.max(0, Math.round((target.calories - target.protein_g * 4 - carb_g * 4) / 9));
  return { ...target, carb_g, fat_g };
}

// Distribuição de refeições de cada linha: base animal com 3 refeições.
export function slotsForLinha(linha) {
  const s = DEFAULT_SLOTS.map(x => ({ ...x }));
  if (linha === 'padrao') return s;
  const pct = { cafe: 30, almoco: 35, jantar: 35 };
  return s.map(x => (pct[x.key] ? { ...x, pctKcal: pct[x.key], pctProt: pct[x.key], ativo: true } : { ...x, ativo: false }));
}

// Pontos de atenção da base animal sobre o cardápio montado.
// meals = [{ items: [{ id, g, food }] }], latest = exames mais recentes.
export function animalChecks(meals, latest = {}) {
  const items = meals.filter(Boolean).flatMap(m => m.items.filter(i => i.g > 0));
  const has = ids => items.some(i => ids.includes(i.id));
  const fibra = items.reduce((s, i) => s + (Number(i.food?.fibra) || 0) * i.g / 100, 0);
  const out = [];
  out.push({ ok: has([356, 400]), titulo: 'Fígado na semana', texto: has([356, 400]) ? 'Há uma refeição com fígado: oriente 1 vez por semana.' : 'Sem fígado no cardápio: inclua o modelo PRA-AN-F 1 vez por semana (folato e vitamina A).' });
  out.push({ ok: has([448, 461, 463, 469, 456, 318]), titulo: 'Fonte de cálcio', texto: has([448, 461, 463, 469, 456, 318]) ? 'Há laticínio ou sardinha no dia.' : 'Sem laticínio nem sardinha: o cálcio tende a ficar baixo.' });
  out.push({ ok: fibra >= 15, titulo: 'Fibra do dia', texto: `${Math.round(fibra)} g pela TACO (a faixa de maior proteção é 25 a 29 g). ${fibra < 15 ? 'Considere fruta, tubérculo ou legumes.' : ''}`.trim() });
  out.push({ ok: null, titulo: 'Iodo', texto: 'Oriente sal iodado (sal rosa e sal grosso costumam não ter).' });
  const ldl = latest.ldl ? Number(latest.ldl.valor) : null, apob = latest.apob ? Number(latest.apob.valor) : null;
  out.push({ ok: ldl == null ? null : ldl < 190, titulo: 'LDL e ApoB', texto: ldl == null && apob == null ? 'Sem LDL/ApoB registrados: peça o Painel base animal (com ApoB) antes de começar.' : `LDL ${ldl ?? '—'} mg/dL · ApoB ${apob ?? '—'} mg/dL${ldl != null && ldl >= 190 ? ' · faixa grave: avaliação médica antes de seguir.' : ''}` });
  return out;
}

export const DEFAULT_SLOTS = [
  { key: 'cafe', nome: 'Café da manhã', tipo: 'CAF', hora: '07:00', pctKcal: 20, pctProt: 20, ativo: true },
  { key: 'lanche1', nome: 'Lanche da manhã', tipo: 'LAN', hora: '10:00', pctKcal: 10, pctProt: 10, ativo: true },
  { key: 'almoco', nome: 'Almoço', tipo: 'PRA', hora: '12:30', pctKcal: 30, pctProt: 25, ativo: true },
  { key: 'lanche2', nome: 'Lanche da tarde', tipo: 'LAN', hora: '16:00', pctKcal: 10, pctProt: 10, ativo: true },
  { key: 'jantar', nome: 'Jantar', tipo: 'PRA', hora: '20:00', pctKcal: 25, pctProt: 25, ativo: true },
  { key: 'ceia', nome: 'Ceia', tipo: 'CEI', hora: '22:30', pctKcal: 5, pctProt: 10, ativo: true },
];

const MACRO_OF_ROLE = { P: 'prot', C: 'carb', G: 'gord' };
// Todas as carnes e peixes dos modelos e das trocas (inclui a linha base animal).
const MEAT = [410, 377, 301, 439, 344, 346, 381, 326, 370, 413, 398, 432, 317, 318, 356, 347, 353, 361, 342, 411, 430];
const DAIRY = [448, 461, 456, 463, 469];
const ANIMAL = [...MEAT, ...DAIRY, 488, 490, 262, 507];

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const FISH = [301, 317, 318];
const RED_MEAT = [377, 344, 346, 381, 326, 370, 356, 347, 353, 361, 342];
const SYNONYMS = {
  peixe: FISH, peixes: FISH, carne: [...RED_MEAT, 439], porco: [432, 430, 439], frango: [410, 413, 398, 411],
  ovo: [488, 490], ovos: [488, 490], leite: [...DAIRY, 262], lactose: DAIRY, queijo: [461, 463, 469], iogurte: [448], feijao: [561, 567],
  pao: [53, 52], gluten: [53, 52, 7], trigo: [53, 52], presunto: [439], mel: [507], castanha: [589], castanhas: [589], amendoim: [557],
  visceras: [356], figado: [356],
};

// Alimentos que este cliente não pode ou não quer comer, a partir da
// anamnese (restrição por escolha, "não come de jeito nenhum" e, da etapa 2,
// alergias ou intolerâncias).
export function excludedFoods(etapa1, taco, models = MODELS, etapa2 = null) {
  const r = etapa1?.respostas || {};
  const out = new Set();
  const restr = norm(r['Restrição por escolha']);
  if (restr.includes('vegano')) ANIMAL.forEach(id => out.add(id));
  else if (restr.includes('vegetariano')) MEAT.forEach(id => out.add(id));
  if (restr.includes('lactose')) DAIRY.forEach(id => out.add(id));
  if (restr.includes('gluten')) [53, 52, 7].forEach(id => out.add(id));
  const dislikes = norm([r['Alimentos que não come de jeito nenhum'], etapa2?.respostas?.['Alergias ou intolerâncias']].filter(Boolean).join(', '));
  if (dislikes) {
    const words = dislikes.split(/[^a-z]+/).filter(w => w.length >= 3 && !['nao', 'come', 'nem', 'com', 'sem', 'que', 'tipo'].includes(w));
    words.forEach(w => (SYNONYMS[w] || []).forEach(id => out.add(id)));
    const usedIds = new Set(models.flatMap(m => m.items.map(i => i[0])).concat(currentGroups().flatMap(g => g.ids)));
    usedIds.forEach(id => {
      const f = taco.get(id);
      if (!f) return;
      const first = norm(foodName(f)).split(' ')[0];
      if (words.some(w => w.length >= 4 && (first.startsWith(w) || w.startsWith(first)))) out.add(id);
    });
  }
  return out;
}

export function guessGoal(text) {
  const t = norm(text);
  if (/emagre|perder|gordura|secar|definir/.test(t)) return 'emagrecimento';
  if (/massa|hipertrof|ganhar|crescer|volume/.test(t)) return 'ganho_de_massa';
  return 'manutencao';
}

// Metas de cada refeição: calorias e proteína pelas suas %; gordura
// proporcional às calorias; carboidrato completa as calorias da refeição.
export function mealTargets(target, slots) {
  return slots.map(s => {
    if (!s.ativo) return { kcal: 0, prot: 0, carb: 0, gord: 0 };
    const kcal = Math.round(target.calories * s.pctKcal / 100);
    const prot = Math.round(target.protein_g * s.pctProt / 100);
    const gord = Math.round(target.fat_g * s.pctKcal / 100);
    const carb = Math.max(0, Math.round((kcal - prot * 4 - gord * 9) / 4));
    return { kcal, prot, carb, gord };
  });
}

// Escolhe automaticamente um modelo por refeição, evitando alimentos
// excluídos e repetindo o mínimo possível (almoço ≠ jantar). Com `score`
// (menor = melhor), fica o modelo que mais se aproxima da meta da refeição.
export function autoSelectModels(slots, excluded, models = MODELS, score = null) {
  const used = new Set();
  return slots.map((s, i) => {
    const candidates = models.filter(m => m.tipo === s.tipo);
    const clean = candidates.filter(m => !m.items.some(([id]) => excluded.has(id)));
    const pool = clean.length ? clean : candidates;
    const free = pool.filter(m => !used.has(m.code));
    const options = free.length ? free : pool;
    const pick = score && s.ativo ? [...options].sort((a, b) => score(a, i) - score(b, i))[0] : options[0];
    used.add(pick.code);
    return pick.code;
  });
}

function groupOf(id) {
  return currentGroups().find(g => g.ids.includes(id)) || null;
}

function firstAllowed(id, excluded) {
  const g = groupOf(id);
  return g ? g.ids.find(x => x !== id && !excluded.has(x)) : undefined;
}

function round5(x) {
  return Math.max(0, Math.round(x / 5) * 5);
}

// Monta uma refeição: aplica fatores por papel, trocas e ajustes manuais.
// edits = { swaps: {idx: tacoId}, grams: {idx: g} }
// plantCredit: quanto da proteína de carboidratos e verduras (arroz,
// feijão, pão...) conta ao dimensionar a fonte de proteína principal.
// 0,5 = metade, para a refeição não ficar com 30 g de frango e 350 g de arroz.
export function buildMeal(model, mt, taco, excluded, edits = {}, { plantCredit = 0.5 } = {}) {
  const swaps = edits.swaps || {};
  const grams = edits.grams || {};
  const base = model.items.filter(([id]) => taco.has(id)).map(([id, g, role]) => {
    const f = taco.get(id);
    return { id, g, role, f, prot: f.prot * g / 100, carb: f.carb * g / 100, gord: f.gord * g / 100 };
  });
  const S = { P: { prot: 0, carb: 0, gord: 0 }, C: { prot: 0, carb: 0, gord: 0 }, G: { prot: 0, carb: 0, gord: 0 }, L: { prot: 0, carb: 0, gord: 0 }, X: { prot: 0, carb: 0, gord: 0 } };
  base.forEach(b => { ['prot', 'carb', 'gord'].forEach(m => { S[b.role][m] += b[m]; }); });
  const fC = S.C.carb > 0 ? Math.max(0, mt.carb - S.X.carb) / S.C.carb : 1;
  const fP = S.P.prot > 0 ? Math.max(0, (mt.prot - S.X.prot - (S.C.prot * fC + S.L.prot) * plantCredit) / S.P.prot) : 1;
  const fG = S.G.gord > 0 ? Math.max(0, (mt.gord - S.C.gord * fC - S.P.gord * fP - S.L.gord - S.X.gord) / S.G.gord) : 1;
  const factor = { C: fC, P: fP, G: fG, L: 1, X: 1 };

  const items = base.map((b, idx) => {
    let id = swaps[idx] ?? b.id;
    let autoSwapped = false;
    if (swaps[idx] == null && excluded.has(b.id)) {
      const alt = firstAllowed(b.id, excluded);
      if (alt) { id = alt; autoSwapped = true; }
    }
    const f = taco.get(id);
    let suggested;
    if (b.role === 'L' || b.role === 'X') suggested = b.g;
    else if (id === b.id) suggested = round5(b.g * factor[b.role]);
    else {
      const m = MACRO_OF_ROLE[b.role];
      suggested = f[m] > 0 ? round5(b[m] * factor[b.role] / f[m] * 100) : round5(b.g * factor[b.role]);
    }
    const g = grams[idx] != null ? Number(grams[idx]) : suggested;
    return {
      idx, id, role: b.role, food: f, nome: foodName(f), suggested, g, manual: grams[idx] != null, autoSwapped,
      kcal: (f.kcal || 0) * g / 100, prot: f.prot * g / 100, carb: f.carb * g / 100, gord: f.gord * g / 100,
      livre: b.role === 'L',
    };
  });
  const tot = items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, prot: a.prot + i.prot, carb: a.carb + i.carb, gord: a.gord + i.gord }), { kcal: 0, prot: 0, carb: 0, gord: 0 });
  return { items, tot, factors: factor };
}

// Opções de troca para um item, já na quantidade equivalente ao macro do
// papel dele (verduras trocam grama por grama).
export function substitutionOptions(item, taco, excluded) {
  const g = groupOf(item.id);
  if (!g) return [];
  const m = MACRO_OF_ROLE[item.role];
  const amount = m ? item.food[m] * item.g / 100 : null;
  return g.ids.filter(id => id !== item.id && !excluded.has(id)).map(id => {
    const f = taco.get(id);
    const grams = !m || !f[m] ? item.g : round5(amount / f[m] * 100);
    return { id, nome: foodName(f), g: grams };
  }).filter(o => o.g > 0 && o.g <= Math.max(2.5 * item.g, 30));
}

export function statusOf(planned, target, tol) {
  if (!target) return '';
  const d = (planned - target) / target;
  if (Math.abs(d) <= tol) return 'ok';
  return d > 0 ? 'passou' : 'faltou';
}
