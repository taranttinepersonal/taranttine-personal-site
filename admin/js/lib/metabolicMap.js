// Mapa metabólico individual: cruza exames, composição, meta, diário e treino em
// "vias" (eixos) e em conexões entre eles. É leitura organizada do que está
// registrado, para conduzir a consulta: não é diagnóstico. A referência dos exames
// é sempre a do laboratório (statusOf).
import { LAB_BY_CODE, statusOf, refText, computeDerived, latestByCode, labScreening } from '../../../app/js/lib/labs.js';
import { calculateBMR } from '../../../app/js/lib/nutrition.js';
import { fastHours, shiftDay, localISO } from '../../../app/js/lib/diario.js';

const NUM = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const avgOf = (arr) => { const v = arr.filter(n => n != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
// d omitido: até 2 casas abaixo de 10 (0,93 · 5,8) e 1 casa de 10 para cima; sem zeros sobrando
export const f1 = (v, d) => {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const x = Number(v), dec = d != null ? d : (Math.abs(x) < 10 ? 2 : 1);
  return (d != null && !Number.isInteger(x) ? x.toFixed(dec) : String(Math.round(x * 10 ** dec) / 10 ** dec)).replace('.', ',');
};

// ---------- diário ----------
const CARBO = { Nenhum: 0, Pouco: 1, Moderado: 2, Muito: 3 };
const trained = (r) => r.treino && r.treino !== 'Descanso';

export function diaryStats(rows, days, today = localISO()) {
  const from = shiftDay(today, -(days - 1));
  const byDate = Object.fromEntries((rows || []).map(r => [r.data, r.respostas || {}]));
  const list = (rows || []).filter(r => r.data >= from).map(r => ({ r: r.respostas || {}, jejum: fastHours(r.respostas, byDate[shiftDay(r.data, -1)]) }));
  const avg = (k, arr = list) => avgOf(arr.map(x => NUM(x.r[k])));
  const count = (fn) => list.filter(x => fn(x.r, x)).length;
  const tr = list.filter(x => trained(x.r));
  const jl = tr.filter(x => x.jejum != null && x.jejum >= 16), jo = tr.filter(x => !(x.jejum >= 16));
  return {
    n: list.length, days,
    sono_h: avg('sono_h'), sono_q: avg('sono_q'), energia: avg('energia'), fome: avg('fome'), humor: avg('humor'), foco: avg('foco'),
    estresse: avg('estresse'), forca: avg('forca', tr), disposicao: avg('disposicao', tr),
    carbo: avgOf(list.map(x => CARBO[x.r.carbo] ?? null)),
    doces: list.reduce((s, x) => s + (x.r.doce === '1 vez' ? 1 : x.r.doce === '2 ou mais' ? 2 : 0), 0),
    alcool: count(r => r.alcool === 'Sim'),
    treinos: tr.length,
    base80: count(r => ['100%', 'Uns 80%'].includes(r.base_animal)), baseReg: count(r => !!r.base_animal),
    aguaBaixa: count(r => r.agua === 'Menos de 1,5 L'),
    presos: count(r => r.intestino === 'Preso'),
    jejumMedio: avgOf(list.map(x => x.jejum)),
    jejumLongo: list.filter(x => x.jejum != null && x.jejum >= 16).length,
    forcaJejum: avg('forca', jl), nJejum: jl.filter(x => NUM(x.r.forca)).length,
    forcaOutros: avg('forca', jo), nOutros: jo.filter(x => NUM(x.r.forca)).length,
  };
}

// ---------- peso ----------
export function weightSeries({ bio = [], entries = [], diary = [] }) {
  const m = new Map();
  for (const r of diary) { const w = NUM(r.respostas?.peso); if (w) m.set(r.data, w); }
  for (const e of entries) if (e.weight_kg) m.set(String(e.recorded_at).slice(0, 10), Number(e.weight_kg));
  for (const b of bio) if (b.peso) m.set(String(b.recorded_at).slice(0, 10), Number(b.peso));
  return [...m].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// regressão linear dos últimos `days` dias: kg por semana e % do peso por semana
export function weightTrend(points, days = 30, today = localISO()) {
  const from = shiftDay(today, -days);
  const p = points.filter(x => x.date >= from);
  if (p.length < 3) return null;
  const t0 = new Date(p[0].date + 'T12:00:00').getTime();
  const xs = p.map(x => (new Date(x.date + 'T12:00:00').getTime() - t0) / 86400000);
  const span = xs[xs.length - 1];
  if (span < 10) return null;
  const mx = avgOf(xs), my = avgOf(p.map(x => x.value));
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0), sxy = xs.reduce((s, x, i) => s + (x - mx) * (p[i].value - my), 0);
  const perDay = sxx ? sxy / sxx : 0;
  return { kgWeek: perDay * 7, pctWeek: (perDay * 7 / my) * 100, n: p.length, span: Math.round(span) };
}

// ---------- exames ----------
export const CONCERN = {
  glicemia: 'alto', hba1c: 'alto', insulina: 'alto', ct: 'alto', ldl: 'alto', tg: 'alto', apob: 'alto', tgo: 'alto', tgp: 'alto', ggt: 'alto',
  creatinina: 'alto', ureia: 'alto', acido_urico: 'alto', pcr: 'alto', hdl: 'baixo', hemoglobina: 'baixo', ferritina: 'baixo', ferro: 'baixo',
  b12: 'baixo', vitd: 'baixo', tsh: 'ambos', t4l: 'ambos',
};
export const concerning = (code, nivel) => (CONCERN[code] === 'ambos' ? nivel === 'alto' || nivel === 'baixo' : CONCERN[code] === nivel);

export function labSeries(labs, code) {
  return (labs || []).filter(r => r.analito === code).map(r => ({ date: r.data, value: Number(r.valor) })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

function labItem(labs, latest, code) {
  const row = latest[code]; if (!row) return null;
  const st = statusOf(row);
  const serie = labSeries(labs, code);
  const prev = serie.length >= 2 ? serie[serie.length - 2] : null;
  const un = row.unidade || LAB_BY_CODE[code]?.unidade || '';
  return {
    code, label: LAB_BY_CODE[code]?.nome || code, value: Number(row.valor), unit: un, ref: refText(row), data: row.data,
    nivel: st.nivel, texto: st.texto, flag: concerning(code, st.nivel), serie, prev: prev ? Number(prev.value) : null,
  };
}
function derivedItem(d) {
  return { code: d.code, label: d.nome, value: d.valor, unit: d.unidade || '', ref: '', data: null, nivel: 'info', texto: '', flag: false, serie: [], prev: null, nota: d.nota };
}

const VIA_DEFS = [
  { id: 'glicose', titulo: 'Glicose e insulina', labs: ['glicemia', 'hba1c', 'insulina'], derived: ['homa'], ask: ['glicemia', 'hba1c', 'insulina'] },
  { id: 'lipidios', titulo: 'Gordura no sangue', labs: ['ct', 'ldl', 'hdl', 'tg', 'apob'], derived: ['nao_hdl', 'tg_hdl'], ask: ['ldl', 'hdl', 'tg', 'apob'] },
  { id: 'figado_rim', titulo: 'Fígado e rim', labs: ['tgo', 'tgp', 'ggt', 'creatinina', 'ureia', 'acido_urico'], derived: ['tfg'], ask: ['tgp', 'ggt', 'creatinina'] },
  { id: 'composicao', titulo: 'Composição e gasto', labs: [], derived: [], ask: [] },
  { id: 'recuperacao', titulo: 'Sono, estresse e recuperação', labs: ['tsh', 't4l', 'pcr'], derived: [], ask: [] },
  { id: 'treino', titulo: 'Treino e combustível', labs: [], derived: [], ask: [] },
  { id: 'nutrientes', titulo: 'Ferro e vitaminas', labs: ['hemoglobina', 'ferritina', 'ferro', 'b12', 'vitd'], derived: [], ask: ['ferritina', 'vitd', 'b12'] },
];
const ALERT_VIA = [[/glicemia/i, 'glicose'], [/filtra|enzimas/i, 'figado_rim'], [/triglicer/i, 'lipidios'], [/anemia|b12|vitamina d/i, 'nutrientes'], [/tsh/i, 'recuperacao']];

const WHR_LIMIT = (sexo) => (String(sexo || '').toLowerCase().startsWith('f') ? 0.85 : 0.90);

// ---------- montagem do mapa ----------
export function buildMap(X, today = localISO()) {
  const { labs = [], profile = {}, target, bio = [], entries = [], diary = [], checkins = [], trainStats } = X;
  const idade = profile.birth_date ? Math.floor((Date.now() - new Date(profile.birth_date + 'T00:00:00')) / 31557600000) : null;
  const sexo = profile.sexo || null;
  const latest = latestByCode(labs);
  const derived = computeDerived(latest, { idade, sexo });
  const alerts = labScreening(latest, { idade, sexo });
  const d14 = diaryStats(diary, 14, today), d28 = diaryStats(diary, 28, today);
  const wser = weightSeries({ bio, entries, diary });
  const trend = weightTrend(wser, 30, today);

  // composição mais recente
  const bioAsc = [...bio].sort((a, b) => (a.recorded_at < b.recorded_at ? -1 : 1));
  const b = bioAsc[bioAsc.length - 1] || null;
  const e = [...entries].sort((a, c) => (a.recorded_at < c.recorded_at ? 1 : -1)).find(x => x.weight_kg) || null;
  const weight = b?.peso ? Number(b.peso) : e ? Number(e.weight_kg) : (wser[wser.length - 1]?.value ?? null);
  const bf = b?.percentual_gordura ? Number(b.percentual_gordura) : (e?.body_fat_pct ? Number(e.body_fat_pct) : null);
  const compDate = b ? String(b.recorded_at).slice(0, 10) : e ? String(e.recorded_at).slice(0, 10) : null;
  const meas = [...entries].sort((a, c) => (a.recorded_at < c.recorded_at ? 1 : -1)).find(x => x.measurements?.cintura)?.measurements || {};
  const whr = b?.relacao_cintura_quadril ? Number(b.relacao_cintura_quadril) : (NUM(meas.cintura) && NUM(meas.quadril) ? NUM(meas.cintura) / NUM(meas.quadril) : null);
  const calcBmr = weight && bf ? calculateBMR({ weightKg: weight, bodyFatPct: bf }) : null;
  const deviceBmr = b?.taxa_metabolica_basal ? Math.round(Number(b.taxa_metabolica_basal)) : null;
  const lean = weight && bf ? weight * (1 - bf / 100) : null;
  const protKg = target?.protein_g && weight ? target.protein_g / weight : null;

  const ctx = { idade, sexo, latest, derived, alerts, d14, d28, wser, trend, weight, bf, whr, calcBmr, deviceBmr, lean, protKg, target, checkins, labs };

  const sel = (def) => [
    ...def.labs.map(c => labItem(labs, latest, c)).filter(Boolean),
    ...def.derived.map(c => derived.find(d => d.code === c && d.valor != null)).filter(Boolean).map(derivedItem),
  ];
  const vias = VIA_DEFS.map(def => {
    const itens = sel(def);
    const alertas = alerts.filter(a => ALERT_VIA.find(([re]) => re.test(a.titulo))?.[1] === def.id);
    const faltam = def.ask.filter(c => !latest[c]).map(c => LAB_BY_CODE[c].nome);
    return { id: def.id, titulo: def.titulo, itens, alertas, faltam, leituras: [], dataLabel: null };
  });
  const V = Object.fromEntries(vias.map(v => [v.id, v]));
  const L = (id, t) => V[id].leituras.push(t);
  const dn = (d) => (d.n >= 5 ? `${d.n} dias` : null);

  // --- leituras de estilo de vida por via ---
  if (dn(d28)) {
    const carboTxt = d28.carbo == null ? null : d28.carbo < 0.75 ? 'quase nenhum' : d28.carbo < 1.5 ? 'pouco' : d28.carbo < 2.5 ? 'moderado' : 'muito';
    L('glicose', `Diário (${d28.n} dias): carboidrato ${carboTxt || 'sem registro'}, ${d28.doces} doce(s)${d28.jejumMedio != null ? `, jejum noturno médio ${f1(d28.jejumMedio)} h` : ''}.`);
    L('lipidios', `Diário: ${d28.baseReg ? `base animal em ${d28.base80} de ${d28.baseReg} dias registrados, ` : ''}álcool em ${d28.alcool} de ${d28.n} dias.`);
    L('figado_rim', `Diário: álcool em ${d28.alcool} de ${d28.n} dias${d28.aguaBaixa ? `, água baixa em ${d28.aguaBaixa}` : ''}.`);
  }
  if (protKg) L('figado_rim', `Meta de proteína: ${f1(target.protein_g, 0)} g (${f1(protKg)} g/kg do peso${lean ? `, ${f1(target.protein_g / lean)} g/kg de massa magra` : ''}).`);

  // composição
  const comp = [];
  if (weight) comp.push({ code: 'peso', label: 'Peso', value: weight, unit: 'kg', ref: '', data: compDate, nivel: 'info', flag: false, serie: wser.slice(-30), prev: null });
  if (bf) comp.push({ code: 'gordura', label: 'Gordura corporal', value: bf, unit: '%', ref: '', data: compDate, nivel: 'info', flag: false, serie: [], prev: null });
  if (b?.massa_muscular_esqueletica) comp.push({ code: 'mme', label: 'Massa muscular esquelética', value: Number(b.massa_muscular_esqueletica), unit: 'kg', ref: '', data: compDate, nivel: 'info', flag: false, serie: bioAsc.filter(x => x.massa_muscular_esqueletica).map(x => ({ date: String(x.recorded_at).slice(0, 10), value: Number(x.massa_muscular_esqueletica) })), prev: null });
  if (b?.gordura_visceral) comp.push({ code: 'visceral', label: 'Gordura visceral (nível do aparelho)', value: Number(b.gordura_visceral), unit: '', ref: '', data: compDate, nivel: 'info', flag: false, serie: [], prev: null });
  if (whr) comp.push({ code: 'rcq', label: 'Relação cintura/quadril', value: Math.round(whr * 100) / 100, unit: '', ref: `até ${WHR_LIMIT(sexo).toFixed(2).replace('.', ',')} (OMS)`, data: compDate, nivel: whr >= WHR_LIMIT(sexo) ? 'alto' : 'ok', flag: whr >= WHR_LIMIT(sexo), serie: [], prev: null });
  if (calcBmr) comp.push({ code: 'tmb', label: 'Basal calculado (Katch-McArdle)', value: calcBmr, unit: 'kcal', ref: '', data: compDate, nivel: 'info', flag: false, serie: [], prev: null, nota: 'Estimativa: erro de cerca de 10%.' });
  if (deviceBmr) comp.push({ code: 'tmb_ap', label: 'Basal do aparelho', value: deviceBmr, unit: 'kcal', ref: '', data: compDate, nivel: 'info', flag: false, serie: [], prev: null });
  if (target?.calories) comp.push({ code: 'meta', label: 'Meta de energia', value: Number(target.calories), unit: 'kcal', ref: '', data: null, nivel: 'info', flag: false, serie: [], prev: null });
  V.composicao.itens = comp;
  if (trend) L('composicao', `Últimos ${trend.span} dias (${trend.n} registros): ${trend.kgWeek >= 0 ? '+' : '−'}${f1(Math.abs(trend.kgWeek), 2)} kg por semana (${f1(Math.abs(trend.pctWeek), 2)}% do peso).`);
  else if (wser.length) L('composicao', 'Poucos registros de peso nos últimos 30 dias para calcular a tendência.');
  if (!weight) V.composicao.faltam.push('Peso e % de gordura (Avaliação)');

  // recuperação
  const rec = [];
  const addAvg = (code, label, v, unit, flag, scale) => { if (v != null && d14.n >= 5) rec.push({ code, label, value: Math.round(v * 10) / 10, unit, ref: scale || '', data: null, nivel: flag ? 'alto' : 'info', flag, serie: [], prev: null }); };
  addAvg('sono_h', 'Sono (média 14 dias)', d14.sono_h, 'h', d14.sono_h != null && d14.sono_h < 6.5);
  addAvg('sono_q', 'Qualidade do sono', d14.sono_q, '/5', d14.sono_q != null && d14.sono_q < 2.5, '1 a 5');
  addAvg('estresse', 'Carga do dia (estresse)', d14.estresse, '/5', d14.estresse != null && d14.estresse >= 4, '1 a 5');
  addAvg('energia', 'Energia', d14.energia, '/5', d14.energia != null && d14.energia <= 2.5, '1 a 5');
  addAvg('humor', 'Humor', d14.humor, '/5', d14.humor != null && d14.humor <= 2.5, '1 a 5');
  addAvg('fome', 'Fome', d14.fome, '/5', d14.fome != null && d14.fome >= 3.5, '1 a 5');
  V.recuperacao.itens = [...rec, ...V.recuperacao.itens];
  if (d14.n < 5) L('recuperacao', diary.length ? 'O diário tem poucos registros nos últimos 14 dias.' : 'Sem diário: ative o Diário do aluno para ver sono, energia e fome.');

  // treino
  const tr = [];
  if (d28.n >= 5) {
    tr.push({ code: 'treinos', label: 'Treinos por semana (28 dias)', value: Math.round(d28.treinos / (d28.n / 7) * 10) / 10, unit: 'x', ref: '', data: null, nivel: 'info', flag: false, serie: [], prev: null });
    if (d28.forca != null) tr.push({ code: 'forca', label: 'Força percebida', value: Math.round(d28.forca * 10) / 10, unit: '/5', ref: '1 a 5', data: null, nivel: d28.forca <= 2.5 ? 'alto' : 'info', flag: d28.forca <= 2.5, serie: [], prev: null });
    if (d28.disposicao != null) tr.push({ code: 'disp', label: 'Disposição no treino', value: Math.round(d28.disposicao * 10) / 10, unit: '/5', ref: '1 a 5', data: null, nivel: d28.disposicao <= 2.5 ? 'alto' : 'info', flag: d28.disposicao <= 2.5, serie: [], prev: null });
  }
  const loadSer = trainStats?.loadWeeklySeries || [];
  if (loadSer.length) tr.push({ code: 'carga', label: 'Carga total na semana', value: loadSer[loadSer.length - 1].value, unit: 'kg', ref: '', data: loadSer[loadSer.length - 1].date, nivel: 'info', flag: false, serie: loadSer, prev: loadSer.length > 1 ? loadSer[loadSer.length - 2].value : null });
  if (protKg) tr.push({ code: 'prot', label: 'Proteína da meta', value: Math.round(protKg * 100) / 100, unit: 'g/kg', ref: '', data: null, nivel: 'info', flag: false, serie: [], prev: null });
  V.treino.itens = tr;
  if (d28.nJejum >= 3 && d28.nOutros >= 3 && d28.forcaJejum != null && d28.forcaOutros != null) {
    L('treino', `Força percebida: ${f1(d28.forcaJejum)} nos treinos após jejum de 16 h ou mais (${d28.nJejum}) contra ${f1(d28.forcaOutros)} nos demais (${d28.nOutros}).`);
  }
  if (!tr.length) L('treino', 'Sem diário nem registro de cargas recentes para este eixo.');

  // --- status de cada via ---
  for (const v of vias) {
    const flagged = v.itens.filter(i => i.flag);
    const hasData = v.itens.length > 0;
    v.status = v.alertas.some(a => a.nivel === 'encaminhar') ? 'encaminhar' : (v.alertas.length || flagged.length) ? 'atencao' : !hasData ? 'sem' : (['composicao', 'treino'].includes(v.id) ? 'info' : 'ok');
    const key = v.itens.filter(i => !i.nota || i.nivel !== 'info').slice(0, 3);
    v.resumo = key.length ? key.map(i => `${i.label.replace(/ \(.*\)/, '')} ${f1(i.value)}${i.unit ? ' ' + i.unit : ''}`) : [];
    const dates = v.itens.map(i => i.data).filter(Boolean).sort();
    v.dataLabel = dates.length ? dates[dates.length - 1] : null;
  }

  const conexoes = connections(ctx);
  return { vias, conexoes, ctx };
}

// ---------- conexões entre eixos ----------
function connections(c) {
  const out = [];
  const { latest, d14, d28, trend, protKg, target, whr, sexo } = c;
  const hi = (code) => latest[code] && statusOf(latest[code]).nivel === 'alto';
  const lo = (code) => latest[code] && statusOf(latest[code]).nivel === 'baixo';
  const val = (code) => (latest[code] ? `${f1(Number(latest[code].valor))} ${latest[code].unidade || LAB_BY_CODE[code]?.unidade || ''}`.trim() : '');
  const add = (id, nivel, titulo, evid, pergunta, temas = []) => out.push({ id, nivel, titulo, evid, pergunta, temas });

  if (d14.n >= 5 && d14.sono_h != null && d14.sono_h < 6.5 && d14.fome != null && d14.fome >= 3.5) {
    add('sono_fome', 'atencao', 'Sono curto junto com fome alta', [`Sono médio de ${f1(d14.sono_h)} h`, `Fome média ${f1(d14.fome)} de 5`], 'O que muda primeiro: horário de dormir ou estrutura das refeições? Vale resolver o sono antes de cortar mais calorias?', []);
  }
  if (trend && trend.pctWeek <= -1 && (d28.forca != null && d28.forca <= 2.5 || d14.energia != null && d14.energia <= 2.5)) {
    add('deficit', 'atencao', 'Perda rápida com força ou energia em queda', [`${f1(Math.abs(trend.kgWeek), 2)} kg/semana (${f1(Math.abs(trend.pctWeek), 2)}% do peso)`, d28.forca != null ? `Força percebida ${f1(d28.forca)} de 5` : null, d14.energia != null ? `Energia ${f1(d14.energia)} de 5` : null], 'O déficit está maior do que o corpo está sustentando? Reduzir o ritmo ou fazer uma pausa de manutenção?', ['Adaptação metabólica', 'Balanço energético', 'Emagrecimento']);
  }
  if (hi('tg') && (d28.carbo != null && d28.carbo >= 2 || d28.doces >= 4)) {
    add('tg_carbo', 'atencao', 'Triglicerídeos altos com carboidrato e doce frequentes', [`Triglicerídeos ${val('tg')}`, d28.carbo != null ? `Carboidrato médio no diário: ${d28.carbo < 2.5 ? 'moderado' : 'muito'}` : null, `${d28.doces} doce(s) em ${d28.n} dias`], 'Qual refeição concentra o carboidrato e o doce? Repetir o exame depois de ajustar mostra o efeito?', ['Insulina e carboidrato', 'Ultraprocessados']);
  }
  if ((hi('glicemia') || hi('hba1c') || hi('insulina')) && (d14.sono_h != null && d14.sono_h < 6.5 || d14.estresse != null && d14.estresse >= 4)) {
    add('glicose_sono', 'atencao', 'Glicose alterada com sono curto ou dia muito puxado', [hi('glicemia') && `Glicemia ${val('glicemia')}`, hi('hba1c') && `HbA1c ${val('hba1c')}`, hi('insulina') && `Insulina ${val('insulina')}`, d14.sono_h != null && `Sono médio ${f1(d14.sono_h)} h`, d14.estresse != null && `Carga do dia ${f1(d14.estresse)} de 5`], 'O médico está acompanhando? Sono e estresse entram no plano junto com a alimentação?', ['Insulina e carboidrato']);
  }
  if (d28.n >= 5 && d28.alcool >= 4 && (hi('tgp') || hi('tgo') || hi('ggt') || hi('tg'))) {
    add('alcool', 'atencao', 'Álcool frequente com fígado ou triglicerídeos alterados', [`Álcool em ${d28.alcool} de ${d28.n} dias`, ...['tgo', 'tgp', 'ggt', 'tg'].filter(hi).map(k => `${LAB_BY_CODE[k].nome} ${val(k)}`)], 'Quanto e quando ele bebe, de verdade? Combinar uma redução e repetir os exames?');
  }
  const tfg = c.derived.find(d => d.code === 'tfg')?.valor;
  if (protKg && protKg >= 2 && (tfg != null && tfg < 60 || hi('creatinina'))) {
    add('proteina_rim', 'encaminhar', 'Meta de proteína alta com sinal no rim', [`Meta ${f1(protKg)} g/kg`, tfg != null && `TFG ${tfg} mL/min`, hi('creatinina') && `Creatinina ${val('creatinina')}`], 'Proteína só com liberação do nefrologista; rever a meta antes de seguir.', []);
  }
  if (hi('ldl') && !latest.apob) {
    add('ldl_apob', 'info', 'LDL acima da referência e ApoB ainda não medida', [`LDL ${val('ldl')}`, hi('ct') && `Colesterol total ${val('ct')}`, latest.hdl && `HDL ${val('hdl')}`, latest.tg && `Triglicerídeos ${val('tg')}`], 'Pedir ApoB para entender o risco com mais precisão antes de decidir qualquer conduta.', ['LDL e ApoB']);
  }
  if (d28.nJejum >= 3 && d28.nOutros >= 3 && d28.forcaJejum != null && d28.forcaOutros != null && d28.forcaOutros - d28.forcaJejum >= 0.5) {
    add('jejum_forca', 'info', 'Força menor nos treinos depois de jejum longo', [`${f1(d28.forcaJejum)} após jejum de 16 h ou mais (${d28.nJejum} treinos)`, `${f1(d28.forcaOutros)} nos demais (${d28.nOutros} treinos)`], 'Dá para mover o treino para depois da primeira refeição, ou colocar carboidrato e proteína antes?', ['Jejum intermitente', 'Cardio em jejum', 'Carboidrato e treino']);
  }
  if ((lo('ferritina') || lo('hemoglobina') || lo('ferro')) && d14.energia != null && d14.energia <= 2.5) {
    add('ferro_energia', 'atencao', 'Ferro ou hemoglobina baixos com energia baixa', [...['hemoglobina', 'ferritina', 'ferro'].filter(lo).map(k => `${LAB_BY_CODE[k].nome} ${val(k)}`), `Energia média ${f1(d14.energia)} de 5`], 'Encaminhar para o médico confirmar e tratar; atenção a ferro e vitamina C nas refeições.');
  }
  if (whr != null && whr >= WHR_LIMIT(sexo) && (hi('tg') || hi('glicemia') || hi('hba1c') || hi('insulina'))) {
    add('abdome', 'atencao', 'Gordura abdominal com marcador metabólico alterado', [`Relação cintura/quadril ${f1(Math.round(whr * 100) / 100, 2)}`, hi('tg') && `Triglicerídeos ${val('tg')}`, hi('glicemia') && `Glicemia ${val('glicemia')}`, hi('hba1c') && `HbA1c ${val('hba1c')}`, hi('insulina') && `Insulina ${val('insulina')}`], 'A cintura é o melhor indicador de progresso aqui: medir de novo no retorno.', []);
  }
  const basal = c.deviceBmr || c.calcBmr;
  if (target?.calories && basal && Number(target.calories) < basal) {
    add('meta_basal', 'atencao', 'Meta de energia abaixo do basal', [`Meta ${f1(Number(target.calories), 0)} kcal`, `Basal ${f1(basal, 0)} kcal (${c.deviceBmr ? 'aparelho' : 'calculado, erro de cerca de 10%'})`], 'A meta é sustentável? Ver fome, energia e força antes de manter o déficit.', ['Balanço energético', 'Adaptação metabólica']);
  }
  if (d14.n >= 5 && d14.presos >= 4 && d14.aguaBaixa >= 4) {
    add('intestino', 'info', 'Intestino preso com pouca água', [`Intestino preso em ${d14.presos} de ${d14.n} dias`, `Água abaixo de 1,5 L em ${d14.aguaBaixa} dias`], 'Água, fibra e sal estão ajustados para o tipo de dieta dele?', []);
  }
  // Acompanhamento de quem come predominantemente base animal (a partir do diário)
  if (d28.baseReg >= 7 && d28.base80 / d28.baseReg >= 0.7) {
    const painel = ['ldl', 'apob', 'tg', 'hdl', 'creatinina', 'ureia', 'acido_urico', 'ferritina', 'b12', 'vitd', 'hba1c', 'insulina'];
    const faltam = painel.filter(k => !latest[k]).map(k => LAB_BY_CODE[k].nome);
    const alterados = painel.filter(k => latest[k] && (hi(k) || (CONCERN[k] === 'baixo' && lo(k)))).map(k => `${LAB_BY_CODE[k].nome} ${val(k)}`);
    add('base_animal', alterados.length ? 'atencao' : 'info', 'Base animal predominante: painel de acompanhamento',
      [`Base animal em ${d28.base80} de ${d28.baseReg} dias registrados`, alterados.length && `Fora da referência: ${alterados.join('; ')}`, faltam.length && `Ainda sem: ${faltam.join(', ')}`],
      'O painel (LDL com ApoB, função renal e ácido úrico, ferritina, B12, vitamina D, HbA1c e insulina) está completo e recente? Combinar quando repetir.', ['Carnívora', 'LDL e ApoB']);
  }
  out.forEach(o => { o.evid = o.evid.filter(Boolean); });
  const ord = { encaminhar: 0, atencao: 1, info: 2 };
  return out.sort((a, b) => ord[a.nivel] - ord[b.nivel]);
}

// ---------- texto para levar à consulta ----------
const STATUS_TXT = { encaminhar: 'encaminhar', atencao: 'atenção', ok: 'sem alerta', info: 'dados', sem: 'sem dados' };
export const statusLabel = (s) => STATUS_TXT[s] || s;

export function mapNotes(map, dateLabel) {
  const L = [`── Mapa metabólico (${dateLabel}) ──`];
  for (const v of map.vias.filter(v => v.status === 'atencao' || v.status === 'encaminhar')) {
    const why = v.alertas.length ? v.alertas.map(a => `${a.titulo} (${a.motivo})`) : v.itens.filter(i => i.flag).map(i => `${i.label} ${f1(i.value)} ${i.unit}`.trim());
    L.push(`• ${v.titulo} [${statusLabel(v.status)}]: ${why.slice(0, 3).join('; ')}`);
  }
  for (const c of map.conexoes) L.push(`• ${c.titulo}: ${c.evid.join('; ')}\n   ↳ ${c.pergunta}`);
  const faltam = map.vias.flatMap(v => v.faltam);
  if (faltam.length) L.push(`• Exames que faltam: ${[...new Set(faltam)].join(', ')}`);
  if (L.length === 1) L.push('• Sem pontos de atenção com os dados registrados.');
  return L.join('\n');
}
