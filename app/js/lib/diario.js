import { supabase } from '../supabaseClient.js';

// Diário do dia a dia: alimentação (base animal adaptada), treino, trabalho e
// bem-estar. Tipos: choice (uma opção), multi (várias), scale (1 a 5),
// time (hh:mm), number, text.
export const DIARY = [
  ['🥩 Alimentação', [
    { key: 'base_animal', label: 'Quanto do dia foi base animal?', type: 'choice', options: ['100%', 'Uns 80%', 'Uns 50%', 'Menos'] },
    { key: 'refeicoes', label: 'Refeições', type: 'choice', options: ['1', '2', '3', '4+'] },
    { key: 'primeira', label: 'Primeira refeição', type: 'time' },
    { key: 'ultima', label: 'Última refeição', type: 'time' },
    { key: 'proteinas', label: 'O que entrou', type: 'multi', options: ['Carne com gordura', 'Carne magra', 'Frango', 'Peixe', 'Ovos', 'Queijo/iogurte', 'Whey', 'Fígado/vísceras'] },
    { key: 'carbo', label: 'Carboidrato', type: 'choice', options: ['Nenhum', 'Pouco', 'Moderado', 'Muito'] },
    { key: 'doce', label: 'Doce', type: 'choice', options: ['Não', '1 vez', '2 ou mais'] },
    { key: 'agua', label: 'Água', type: 'choice', options: ['Menos de 1,5 L', '1,5 a 2,5 L', 'Mais de 2,5 L'] },
    { key: 'alcool', label: 'Álcool', type: 'choice', options: ['Não', 'Sim'] },
  ]],
  ['🏋 Treino', [
    { key: 'treino', label: 'Treino do dia', type: 'choice', options: ['Descanso', 'Força', 'Padel/esporte', 'Cardio', 'Força + outro'] },
    { key: 'em_jejum', label: 'Treinou em jejum?', type: 'choice', options: ['Não', 'Sim'] },
    { key: 'forca', label: 'Força', type: 'scale', options: ['Muito fraco', 'Fraco', 'Normal', 'Forte', 'Muito forte'] },
    { key: 'disposicao', label: 'Disposição no treino', type: 'scale', options: ['Muito baixa', 'Baixa', 'Normal', 'Boa', 'Ótima'] },
    { key: 'treino_nota', label: 'Destaque do treino (carga, recorde, dor)', type: 'text' },
  ]],
  ['💼 Trabalho', [
    { key: 'trabalho_h', label: 'Horas de trabalho', type: 'number', placeholder: 'ex.: 9' },
    { key: 'estresse', label: 'Carga do dia', type: 'scale', options: ['Leve', 'Tranquila', 'Normal', 'Puxada', 'Muito puxada'] },
  ]],
  ['🧠 Bem-estar', [
    { key: 'sono_h', label: 'Horas de sono (noite anterior)', type: 'number', placeholder: 'ex.: 7' },
    { key: 'sono_q', label: 'Qualidade do sono', type: 'scale', options: ['Péssima', 'Ruim', 'Ok', 'Boa', 'Ótima'] },
    { key: 'energia', label: 'Energia no dia', type: 'scale', options: ['Muito baixa', 'Baixa', 'Normal', 'Boa', 'Ótima'] },
    { key: 'fome', label: 'Fome', type: 'scale', options: ['Nenhuma', 'Pouca', 'Normal', 'Muita', 'Demais'] },
    { key: 'humor', label: 'Humor', type: 'scale', options: ['Muito ruim', 'Ruim', 'Ok', 'Bom', 'Ótimo'] },
    { key: 'foco', label: 'Foco', type: 'scale', options: ['Muito baixo', 'Baixo', 'Normal', 'Bom', 'Ótimo'] },
    { key: 'intestino', label: 'Intestino', type: 'choice', options: ['Normal', 'Preso', 'Solto', 'Não foi'] },
    { key: 'peso', label: 'Peso ao acordar (opcional)', type: 'number', placeholder: 'kg' },
    { key: 'notas', label: 'Anotações do dia', type: 'text' },
  ]],
];
export const FIELDS = Object.fromEntries(DIARY.flatMap(([, fs]) => fs.map(f => [f.key, f])));

export function localISO(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function shiftDay(iso, n) {
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d);
}
const mins = t => (/^\d{1,2}:\d{2}$/.test(t || '') ? Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]) : null);

// Jejum noturno: da última refeição de ontem até a primeira de hoje, em horas.
export function fastHours(today, yesterday) {
  const a = mins(yesterday?.ultima), b = mins(today?.primeira);
  if (a == null || b == null) return null;
  return Math.round(((24 * 60 - a + b) / 60) * 10) / 10;
}
export function windowHours(r) {
  const a = mins(r?.primeira), b = mins(r?.ultima);
  return a == null || b == null || b < a ? null : Math.round(((b - a) / 60) * 10) / 10;
}

export async function fetchDiaryEnabled(clientId) {
  const { data, error } = await supabase.from('profiles').select('diario').eq('id', clientId).maybeSingle();
  return !error && !!data?.diario;
}
export async function fetchDiary(clientId, days = 60) {
  const { data, error } = await supabase.from('daily_logs').select('data, respostas')
    .eq('client_id', clientId).gte('data', shiftDay(localISO(), -days)).order('data', { ascending: false });
  if (error) { console.error('fetchDiary failed', error); return null; }
  return data || [];
}
export async function saveDiary(clientId, data, respostas) {
  const { error } = await supabase.from('daily_logs').upsert({ client_id: clientId, data, respostas, updated_at: new Date().toISOString() }, { onConflict: 'client_id,data' });
  if (error) throw error;
}

// Resumo de um período (linhas da mais nova para a mais antiga).
export function summarize(rows, days) {
  const from = shiftDay(localISO(), -(days - 1));
  const byDate = Object.fromEntries(rows.map(r => [r.data, r.respostas || {}]));
  const list = rows.filter(r => r.data >= from).map(r => ({ data: r.data, r: r.respostas || {}, jejum: fastHours(r.respostas, byDate[shiftDay(r.data, -1)]) }));
  const avg = k => { const v = list.map(x => Number(x.r[k])).filter(n => n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const fasts = list.map(x => x.jejum).filter(n => n != null);
  const longFast = list.filter(x => x.jejum != null && x.jejum >= 16);
  const forceOf = arr => { const v = arr.map(x => Number(x.r.forca)).filter(n => n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return {
    dias: list.length,
    baseAnimal80: list.filter(x => ['100%', 'Uns 80%'].includes(x.r.base_animal)).length,
    doces: list.reduce((s, x) => s + (x.r.doce === '1 vez' ? 1 : x.r.doce === '2 ou mais' ? 2 : 0), 0),
    treinos: list.filter(x => x.r.treino && x.r.treino !== 'Descanso').length,
    jejumMedio: fasts.length ? fasts.reduce((a, b) => a + b, 0) / fasts.length : null,
    diasJejumLongo: longFast.length,
    forcaJejumLongo: forceOf(longFast.filter(x => x.r.treino && x.r.treino !== 'Descanso')),
    forcaOutros: forceOf(list.filter(x => !(x.jejum >= 16) && x.r.treino && x.r.treino !== 'Descanso')),
    energia: avg('energia'), sono_h: avg('sono_h'), sono_q: avg('sono_q'), fome: avg('fome'), humor: avg('humor'),
  };
}
