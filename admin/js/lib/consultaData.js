// Consultório de bolso: leitura e gravação das consultas + montagem do resumo para o paciente.
import { supabase } from '../../../app/js/supabaseClient.js';
import { fromIso, DOW_LONG, toIso } from '../../../app/js/lib/agenda.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingConsultas = (e) => !!e && (['42P01', 'PGRST205'].includes(e.code) || /consultas/.test(e.message || ''));
export const todayIso = () => toIso(new Date());

export const loadConsultas = async (clientId) => must(await supabase.from('consultas').select('*').eq('client_id', clientId).order('data', { ascending: false }).order('created_at', { ascending: false }));
export async function createConsulta(clientId) { return must(await supabase.from('consultas').insert({ client_id: clientId, data: todayIso() }).select('*').single()); }
export async function saveConsulta(c) {
  const { id, client_id, created_at, ...rest } = c;
  return must(await supabase.from('consultas').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id).select('id'));
}
export async function deleteConsulta(id) { must(await supabase.from('consultas').delete().eq('id', id).select('id')); }

// próximos retornos marcados (todas as consultas concluídas com retorno de hoje em diante)
export async function loadUpcomingReturns() {
  return must(await supabase.from('consultas').select('client_id, retorno, data').eq('status', 'concluida').gte('retorno', todayIso()).order('retorno'));
}

// ---------- texto ----------
const pad = (n) => String(n).padStart(2, '0');
const dm = (iso) => { const d = fromIso(iso); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
// 1 casa decimal só quando precisa (80 → "80", 69.2 → "69,2")
export const brNum = (v, d = 1) => { const x = Number(v); return (Number.isInteger(x) ? String(x) : x.toFixed(d)).replace('.', ','); };
export const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const num = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
export { num };

export function returnLabel(iso) { const d = fromIso(iso); return `${DOW_LONG[d.getDay()].toLowerCase()}, ${dm(iso)}`; }

// variação das medidas contra a consulta anterior concluída
export function medidasDiff(cur, prev) {
  const out = [];
  const defs = [['peso', 'Peso', 'kg'], ['cintura', 'Cintura', 'cm'], ['quadril', 'Quadril', 'cm'], ['gordura', 'Gordura', '%']];
  for (const [k, label, un] of defs) {
    const a = num(cur?.[k]); if (a == null) continue;
    const b = num(prev?.[k]);
    out.push({ k, label, un, value: a, prev: b, delta: b == null ? null : Math.round((a - b) * 10) / 10 });
  }
  return out;
}

export function consultaMessage(c, { nome, prev, app } = {}) {
  const L = [];
  L.push(`Olá, ${firstName(nome) || 'tudo bem'}! Segue o resumo da nossa consulta de ${dm(c.data)} ✅`);
  if (c.objetivo?.trim()) L.push(`\n🎯 *Objetivo*\n${c.objetivo.trim()}`);
  const md = medidasDiff(c.medidas, prev?.medidas);
  if (md.length) {
    L.push('\n📊 *Medidas de hoje*\n' + md.map(m => `• ${m.label}: ${brNum(m.value)} ${m.un}${m.delta != null && m.delta !== 0 ? ` (${m.delta > 0 ? '+' : '−'}${brNum(Math.abs(m.delta))})` : ''}`).join('\n'));
  }
  const acoes = (c.acoes || []).filter(a => a.texto?.trim());
  if (acoes.length) L.push('\n✅ *Nossos combinados*\n' + acoes.map((a, i) => `✅ ${i + 1}. ${a.texto.trim()}`).join('\n'));
  if (c.orientacoes?.trim()) L.push(`\n📌 *Orientações*\n${c.orientacoes.trim()}`);
  const cit = (c.citacoes || []).filter(x => x.frase?.trim());
  if (cit.length) L.push('\n📚 *Por que isso funciona*\n' + cit.map(x => `• ${x.frase.trim()}${x.ref ? ` (${x.ref})` : ''}`).join('\n'));
  if (c.retorno) L.push(`\n📅 *Nosso retorno:* ${returnLabel(c.retorno)}`);
  if (app) L.push('\n📲 Sua avaliação, seus exames e o cardápio completo estão no app: https://taranttinepersonal.netlify.app/app/');
  L.push('\nQualquer dúvida, me chame por aqui. 💪');
  return L.join('\n');
}
