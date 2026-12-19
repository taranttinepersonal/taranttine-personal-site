// Protocolo de acompanhamento da carnívora / base animal: linha do tempo, painel
// de exames, regras de segurança e mensagem ao paciente. Mesma espinha do protocolo
// pessoal (semanas 0, 4, 12 e 24). Lógica pura: a página só desenha e salva.
import { supabase } from '../../../app/js/supabaseClient.js';
import { LAB_BY_CODE, statusOf, latestByCode, computeDerived, labScreening, egfrCkdEpi2021 } from '../../../app/js/lib/labs.js';
import { addDays, fromIso, toIso, fmtDay } from '../../../app/js/lib/agenda.js';
import { concerning, diaryStats, f1 } from './metabolicMap.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingProtocolo = (e) => !!e && (['42P01', 'PGRST205'].includes(e.code) || /protocolo_carnivora/.test(e.message || ''));
export const todayIso = () => toIso(new Date());

export async function loadProtocolo(clientId) {
  return must(await supabase.from('protocolo_carnivora').select('*').eq('client_id', clientId).maybeSingle());
}
export async function saveProtocolo(clientId, row) {
  return must(await supabase.from('protocolo_carnivora').upsert({ client_id: clientId, inicio: row.inicio || null, linha: row.linha || 'adaptada', dados: row.dados || {}, updated_at: new Date().toISOString() }).select('client_id'));
}
export async function deleteProtocolo(clientId) { must(await supabase.from('protocolo_carnivora').delete().eq('client_id', clientId).select('client_id')); }

// ---------- semana ----------
export function weekOf(inicio, today = todayIso()) {
  if (!inicio) return null;
  return Math.floor((fromIso(today) - fromIso(inicio)) / (7 * 86400000));
}

// ---------- painel de exames ----------
export const PAINEL = [
  ['ldl', 'O LDL costuma subir na carnívora, em parte das pessoas.'],
  ['apob', 'Conta as partículas que levam colesterol: a melhor medida desse risco.'],
  ['ct', 'Colesterol total, para o cálculo do não-HDL.'],
  ['hdl', 'Costuma subir; entra na razão com os triglicerídeos.'],
  ['tg', 'Costumam melhorar.'],
  ['glicemia', 'Controle da glicose.'],
  ['hba1c', 'Média da glicose nos últimos meses.'],
  ['insulina', 'Com a glicemia, dá o HOMA-IR.'],
  ['creatinina', 'Com proteína alta, a TFG é calculada a partir dela. Quem usa creatina tem creatinina mais alta sem problema renal.'],
  ['ureia', 'Um pouco alta é esperada com proteína alta.'],
  ['acido_urico', 'Carne e frutos do mar têm purinas: acompanhar por risco de gota.'],
  ['tgo', 'Fígado. TGO alta logo depois de treino pesado pode vir do músculo.'],
  ['tgp', 'Fígado.'],
  ['ggt', 'Fígado e álcool.'],
  ['hemoglobina', 'Anemia ou excesso de ferro.'],
  ['ferritina', 'Muita carne vermelha pode elevar a ferritina; também pode estar baixa.'],
  ['ferro', 'Junto com a ferritina.'],
  ['b12', 'Costuma ir bem; é o controle do outro lado.'],
  ['vitd', 'Depende de sol e peixe gordo: um dos nutrientes críticos.'],
  ['tsh', 'Tireoide; ligada ao iodo, que pode faltar sem sal iodado e frutos do mar.'],
  ['t4l', 'Junto com o TSH.'],
  ['pcr', 'Inflamação geral.'],
];
export const PAINEL_CODES = PAINEL.map(p => p[0]);
export const PAINEL_WHY = Object.fromEntries(PAINEL);

export function compareLabs(labs, inicio, { idade, sexo } = {}) {
  const limite = inicio ? addDays(inicio, 14) : null;
  const rows = PAINEL_CODES.map(code => {
    const serie = (labs || []).filter(r => r.analito === code).sort((a, b) => (a.data < b.data ? -1 : 1));
    if (!serie.length) return { code, nome: LAB_BY_CODE[code].nome, base: null, atual: null };
    const base = limite ? [...serie].reverse().find(r => r.data <= limite) || null : null;
    const last = serie[serie.length - 1];
    return { code, nome: LAB_BY_CODE[code].nome, base, atual: base && last.id === base.id ? null : last, semBase: !base };
  });
  // TFG, calculada a partir da creatinina
  const cr = rows.find(r => r.code === 'creatinina');
  const tfgOf = (r) => (r ? egfrCkdEpi2021(Number(r.valor), idade, sexo) : null);
  return { rows, tfg: { base: tfgOf(cr?.base), atual: tfgOf(cr?.atual) } };
}

export function labFlag(row) { // row = linha de lab_results
  if (!row) return false;
  return concerning(row.analito, statusOf(row).nivel);
}

// ---------- triagem antes de começar ----------
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MED = [
  [/insulina/, 'encaminhar', 'Usa insulina', 'Risco de hipoglicemia e de cetoacidose se o ajuste não for feito com o médico: só com liberação e acompanhamento dele.'],
  [/gliflozina|forxiga|jardiance|invokana/, 'encaminhar', 'Usa inibidor de SGLT2 (gliflozina)', 'Combinado com pouco carboidrato há risco de cetoacidose, mesmo com glicemia normal: só com o médico.'],
  [/glibenclamida|glimepirida|gliclazida|sulfonilureia|amaryl/, 'encaminhar', 'Usa sulfonilureia', 'Com pouco carboidrato aumenta o risco de hipoglicemia: ajuste da dose com o médico antes de começar.'],
  [/losartana|valsartana|olmesartana|candesartana|telmisartana|enalapril|captopril|ramipril|anlodipino|atenolol|metoprolol|propranolol|carvedilol|hidroclorotiazida|clortalidona|indapamida|furosemida|espironolactona/, 'atencao', 'Usa remédio para pressão', 'A perda de água e sal nas primeiras semanas pode derrubar a pressão: acompanhar com o médico, sem ajustar sozinho.'],
  [/litio/, 'encaminhar', 'Usa lítio', 'O nível de lítio depende do sódio: mudança de sal e de água pede acompanhamento médico.'],
  [/estatina|sinvastatina|atorvastatina|rosuvastatina|ezetimiba/, 'info', 'Usa remédio para colesterol', 'O painel de lipídios precisa ser lido com isso em mente; não mudar nem parar sem o médico.'],
];
const DOE = [
  [/gravid|gestan|amament|lactan/, 'encaminhar', 'Gestação ou amamentação', 'Não iniciar sem a orientação da equipe de saúde da gestação.'],
  [/renal|\brim\b|rins|nefro|dialise/, 'encaminhar', 'Doença renal', 'Proteína alta só com liberação do nefrologista.'],
  [/figado|hepat|cirrose|esteatose/, 'atencao', 'Doença no fígado', 'Gordura alta e proteína alta pedem avaliação do médico antes.'],
  [/pancreat/, 'encaminhar', 'Pancreatite', 'Dieta muito rica em gordura só com liberação médica.'],
  [/vesicula|colecist|calculo biliar|pedra na vesicula/, 'atencao', 'Vesícula (cálculo ou retirada)', 'A tolerância à gordura alta pode ser ruim: começar com cautela e orientação do médico.'],
  [/gota|acido urico/, 'atencao', 'Gota ou ácido úrico alto', 'Carnes e frutos do mar têm purinas: médico antes de seguir.'],
  [/diabetes tipo 1|dm1|\bdm 1\b/, 'encaminhar', 'Diabetes tipo 1', 'Só com o endocrinologista.'],
  [/diabet/, 'atencao', 'Diabetes', 'Mudança brusca de carboidrato pode exigir ajuste de remédio: médico ciente antes de começar.'],
  [/colesterol familiar|hipercolesterolemia/, 'encaminhar', 'Hipercolesterolemia', 'Dieta rica em gordura saturada só com acompanhamento do médico.'],
  [/anemia falciforme|hemocromatose/, 'encaminhar', 'Doença do ferro ou do sangue', 'Muita carne vermelha pede avaliação do médico antes.'],
];
export function eligibility({ hints = {}, sexo = null, idade = null }) {
  const out = [];
  const med = norm(hints.medicamentos), doe = norm([hints.doencas, hints.cirurgias].join(' '));
  for (const [re, nivel, titulo, motivo] of MED) if (re.test(med)) out.push({ nivel, titulo, motivo, origem: 'medicamentos' });
  for (const [re, nivel, titulo, motivo] of DOE) if (re.test(doe) || re.test(med)) out.push({ nivel, titulo, motivo, origem: 'anamnese' });
  if (idade != null && idade < 18) out.push({ nivel: 'encaminhar', titulo: 'Menor de 18 anos', motivo: 'Dieta restritiva em fase de crescimento só com pediatra ou médico.', origem: 'cadastro' });
  return out;
}
export const TRIAGEM_MANUAL = [
  ['gestacao', 'Gestação e amamentação descartadas (conversado com a paciente)'],
  ['historico', 'Sem histórico de transtorno alimentar, ou conduzido com a equipe de saúde'],
  ['medico', 'Médico ciente, quando há remédio de uso contínuo ou doença'],
  ['termo', 'Termo de ciência assinado: o protocolo é um teste acompanhado, com evidência limitada'],
];

// ---------- linha do tempo ----------
// auto: id do critério que se confirma sozinho pelos dados já registrados
export const STEPS = [
  { id: 'w0', week: 0, titulo: 'Semana 0', sub: 'linha de base', itens: [
    ['triagem', 'Triagem concluída e liberação médica, quando necessária'],
    ['regras', 'Combinar o padrão fixo até a semana 12 e a regra do doce, e anotar abaixo'],
    ['exames0', 'Painel base animal (com ApoB) lançado na ficha de exames', 'exames'],
    ['bio0', 'Bioimpedância seguindo as condições do protocolo de avaliação', 'bio'],
    ['medidas0', 'Cintura, quadril e fotos (frente, lado e costas), com a mesma luz e horário'],
    ['cargas0', 'Cargas de referência: agachamento, supino, remada e terra (melhor série de 5 a 8 repetições)'],
    ['pa0', 'Pressão arterial, se o paciente tiver aparelho'],
    ['diario0', 'Diário ligado e os 7 primeiros dias registrados', 'diario'],
    ['sal0', 'Orientar sal, água e caldo para as primeiras semanas'],
  ] },
  { id: 'w2', week: 2, titulo: 'Semana 2', sub: 'adaptação', itens: [
    ['adapt2', 'Rever intestino, câimbras, sono e energia nos registros; ajustar sal e água'],
    ['mantem2', 'Confirmar que o padrão combinado está sendo mantido, sem mudar o programa de treino'],
  ] },
  { id: 'w4', week: 4, titulo: 'Semana 4', sub: 'primeira leitura', itens: [
    ['medidas4', 'Cintura, quadril e fotos'],
    ['cargas4', 'Cargas de referência'],
    ['rever4', 'Rever diário e check-ins: intestino, câimbra, energia no treino'],
  ] },
  { id: 'w12', week: 12, titulo: 'Semana 12', sub: 'primeira comparação', itens: [
    ['exames12', 'Repetir o painel, no mesmo laboratório e com o mesmo preparo', 'exames'],
    ['bio12', 'Bioimpedância, cintura, fotos e cargas', 'bio'],
    ['comparar12', 'Comparar com a semana 0 e registrar a decisão parcial'],
  ] },
  { id: 'w24', week: 24, titulo: 'Semana 24', sub: 'decisão', itens: [
    ['exames24', 'Repetir tudo da semana 12', 'exames'],
    ['relatorio24', 'Gerar o relatório de evolução em PDF'],
    ['decidir24', 'Decidir: manter, ajustar ou sair'],
  ] },
];

const dist = (a, b) => Math.abs((fromIso(a) - fromIso(b)) / 86400000);
// critérios automáticos: algum dado na janela [centro - antes, centro + depois]
export function autoDone(kind, step, c) {
  if (!c.inicio) return null;
  const center = addDays(c.inicio, step.week * 7);
  const from = addDays(center, step.week === 0 ? -60 : -21), to = addDays(center, step.week === 0 ? 14 : 21);
  const inWin = (d) => d >= from && d <= to;
  if (kind === 'exames') {
    const dates = {};
    (c.labs || []).filter(r => PAINEL_CODES.includes(r.analito) && inWin(r.data)).forEach(r => { (dates[r.data] ||= new Set()).add(r.analito); });
    const hit = Object.entries(dates).filter(([, s]) => s.size >= 6).map(([d]) => d).sort();
    return hit.length ? hit[hit.length - 1] : null;
  }
  if (kind === 'bio') {
    const hit = (c.bio || []).map(b => String(b.recorded_at).slice(0, 10)).filter(inWin).sort();
    return hit.length ? hit[hit.length - 1] : null;
  }
  if (kind === 'diario') {
    const hit = (c.diary || []).map(r => r.data).filter(d => d >= c.inicio && d <= addDays(c.inicio, 7)).sort();
    return hit.length >= 5 ? hit[hit.length - 1] : null;
  }
  return null;
}

export function stepState(step, c, today = todayIso()) {
  const items = step.itens.map(([id, texto, auto]) => {
    const manual = c.checks?.[id] || null, a = auto ? autoDone(auto, step, c) : null;
    return { id, texto, auto: !!auto, done: manual || a || null, byAuto: !manual && !!a };
  });
  const done = items.filter(i => i.done).length;
  const due = c.inicio ? addDays(c.inicio, step.week * 7) : null;
  let status = 'sem';
  if (done === items.length) status = 'feito';
  else if (due) status = today < addDays(due, -7) ? 'depois' : today <= addDays(due, 14) ? 'agora' : 'atrasado';
  return { ...step, items, done, total: items.length, due, status };
}

// ---------- regras de segurança ----------
export function safetyRules({ labs, idade, sexo, hints = {}, d14, semana }) {
  const latest = latestByCode(labs || []);
  const out = [];
  const add = (nivel, titulo, motivo, acao) => out.push({ nivel, titulo, motivo, acao });
  const ldl = latest.ldl && Number(latest.ldl.valor);
  if (ldl != null && ldl >= 190) add('encaminhar', 'LDL a partir de 190 mg/dL', `LDL ${f1(ldl)} mg/dL`, 'Faixa que as diretrizes tratam como hipercolesterolemia grave: avaliação médica independente do resto.');
  labScreening(latest, { idade, sexo }).forEach(a => add(a.nivel, a.titulo, a.motivo, a.para));
  if (latest.acido_urico && statusOf(latest.acido_urico).nivel === 'alto') add('atencao', 'Ácido úrico acima da referência', `${f1(Number(latest.acido_urico.valor))} mg/dL`, 'Médico antes de seguir, sobretudo com dor de gota.');
  if (/gota/.test(norm(hints.doencas))) add('atencao', 'Gota registrada na anamnese', 'Carnes e frutos do mar têm purinas', 'Médico ciente e ácido úrico acompanhado.');
  if (latest.ferritina && statusOf(latest.ferritina).nivel === 'alto') add('atencao', 'Ferritina acima da referência', `${f1(Number(latest.ferritina.valor))} ng/mL`, 'Muita carne vermelha pode elevar; confirmar com o médico e repetir.');
  if (!latest.apob) add('info', 'ApoB ainda não medida', 'Faz parte do painel base animal', 'Pedir junto com o perfil lipídico.');
  if (d14 && d14.n >= 5) {
    if (d14.presos >= 7) add('atencao', 'Intestino preso na maior parte dos dias', `${d14.presos} de ${d14.n} dias`, 'Ajustar (água, sal, gordura, alguma fonte de fibra) e reavaliar em uma semana.');
    if (semana != null && semana >= 4 && d14.energia != null && d14.energia <= 2.5) add('atencao', 'Energia baixa depois de 4 semanas', `Energia média ${f1(d14.energia)} de 5`, 'Sintoma que não passou na adaptação: rever o plano e, se persistir, o médico.');
  }
  const ord = { encaminhar: 0, atencao: 1, info: 2 };
  const seen = new Set();
  return out.filter(o => !seen.has(o.titulo) && seen.add(o.titulo)).sort((a, b) => ord[a.nivel] - ord[b.nivel]);
}

// ---------- mensagem ao paciente ----------
const dm = (iso) => { const d = fromIso(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
export function patientMessage({ nome, inicio, linha, states, regraDoce }) {
  const first = String(nome || '').trim().split(/\s+/)[0];
  const L = [`Olá${first ? ', ' + first : ''}! Segue o combinado do seu acompanhamento ✅`];
  L.push(`\n📌 *Linha:* ${linha === 'estrita' ? 'carnívora estrita' : 'base animal adaptada'}${inicio ? `\n📅 *Semana 0:* ${dm(inicio)}` : ''}`);
  if (regraDoce?.trim()) L.push(`🍬 *Regra do doce:* ${regraDoce.trim()}`);
  L.push('\n✅ *Primeiras semanas*\n✅ Sal à vontade na comida, água ao longo do dia e caldo de carne se vier dor de cabeça ou cansaço\n✅ Proteína do dia em primeiro lugar nas refeições\n✅ Anotar no diário todos os dias na primeira semana\n✅ Não mudar o padrão combinado até a semana 12, para os exames mostrarem o que causou o quê');
  const next = (states || []).filter(s => s.status === 'agora' || s.status === 'depois').slice(0, 2);
  if (next.length) L.push('\n📅 *Próximos marcos*\n' + next.map(s => `✅ ${s.titulo} (${s.sub}) — ${dm(s.due)}`).join('\n'));
  L.push('\n🩺 *Exames:* mesmo laboratório e mesmo preparo nas semanas 0, 12 e 24 (jejum de 8 a 12 h, sem treino pesado na véspera).');
  L.push('\n⚠️ *Me avise antes de seguir se:* palpitação, tontura ao levantar, câimbra forte, intestino preso por mais de uma semana, gengiva sangrando ou qualquer sintoma que não passe. E nunca mude ou pare um remédio sem o seu médico.');
  return L.join('\n');
}

export function summaryNotes({ semana, inicio, linha, states, rules, pend, dateLabel }) {
  const L = [`── Protocolo carnívora (${dateLabel}) ──`];
  L.push(`• ${inicio ? `Semana ${semana} (início ${dm(inicio)})` : 'Ainda não iniciado'} · linha ${linha === 'estrita' ? 'estrita' : 'adaptada'}`);
  if (pend.length) L.push(`• Pendências antes de começar: ${pend.join('; ')}`);
  const ag = states.filter(s => s.status === 'agora' || s.status === 'atrasado');
  if (ag.length) L.push(`• Marcos agora: ${ag.map(s => `${s.titulo} (${s.done}/${s.total}${s.status === 'atrasado' ? ', atrasado' : ''})`).join('; ')}`);
  for (const r of rules.filter(r => r.nivel !== 'info')) L.push(`• ${r.nivel === 'encaminhar' ? 'ENCAMINHAR' : 'Atenção'}: ${r.titulo} (${r.motivo})`);
  return L.join('\n');
}
export { fmtDay };
