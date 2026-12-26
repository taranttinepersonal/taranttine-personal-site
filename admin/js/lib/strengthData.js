// Leitura e gravação do teste de força (contas em app/js/lib/strength.js).
import { supabase } from '../../../app/js/supabaseClient.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingStrength = (e) => !!e && (['42P01', 'PGRST205'].includes(e.code) || /strength_assessments/.test(e.message || ''));

export async function loadHistory(clientId) {
  return must(await supabase.from('strength_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: false }).order('created_at', { ascending: false }));
}
export async function saveAssessment({ clientId, recordedAt, weightKg, results, note }) {
  return must(await supabase.from('strength_assessments').insert({ client_id: clientId, recorded_at: recordedAt, weight_kg: weightKg || null, results, general_note: note || null }).select('*').single());
}
export async function deleteAssessment(id) {
  must(await supabase.from('strength_assessments').delete().eq('id', id).select('id'));
}
