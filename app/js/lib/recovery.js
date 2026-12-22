// Recuperação: leitura e gravação (usado pelo app do aluno e pelo painel).
import { supabase } from '../supabaseClient.js';

export const RECOVERY_CONSENT_VERSION = '2026-12';

// A migração 0058 ainda não rodou.
export function isMissingRecovery(error) {
  return !!error && (['42P01', 'PGRST205'].includes(error.code) || /recovery_/.test(error.message || ''));
}

export async function fetchRecoveryLogs(clientId, { since } = {}) {
  let q = supabase.from('recovery_logs').select('*').eq('client_id', clientId);
  if (since) q = q.gte('recorded_on', since);
  const { data, error } = await q.order('recorded_on', { ascending: false }).limit(1000);
  if (error) throw error;
  return data || [];
}

// Um registro por dia e por tipo: enviar de novo completa ou corrige os campos preenchidos.
export async function saveRecoveryLog(clientId, payload) {
  const { error } = await supabase.from('recovery_logs')
    .upsert({ ...payload, client_id: clientId, source: 'manual' }, { onConflict: 'client_id,kind,recorded_on' });
  if (error) throw error;
}

export async function deleteRecoveryLog(log) {
  const { error } = await supabase.from('recovery_logs').delete().eq('id', log.id);
  if (error) throw error;
}

export async function fetchRecoveryConsent(clientId) {
  const { data, error } = await supabase.from('recovery_consents').select('versao, accepted_at').eq('client_id', clientId).maybeSingle();
  if (error) throw error;
  return data && data.versao === RECOVERY_CONSENT_VERSION ? data : null;
}

export async function acceptRecoveryConsent(clientId) {
  const { error } = await supabase.from('recovery_consents').upsert({
    client_id: clientId, versao: RECOVERY_CONSENT_VERSION, accepted_at: new Date().toISOString(),
    user_agent: navigator.userAgent.slice(0, 200),
  }, { onConflict: 'client_id' });
  if (error) throw error;
}
