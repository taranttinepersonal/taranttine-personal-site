// Recuperação: leitura e gravação (usado pelo app do aluno e pelo painel).
import { supabase } from '../supabaseClient.js';

export const RECOVERY_CONSENT_VERSION = '2026-12';
const BUCKET = 'wearable-prints';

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

// Foto do relógio menor antes de subir; se o navegador não conseguir abrir, vai o arquivo original.
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    return blob ? { blob, ext: 'jpg', type: 'image/jpeg' } : { blob: file, ext: 'img', type: file.type };
  } catch {
    return { blob: file, ext: (file.name.split('.').pop() || 'img').toLowerCase(), type: file.type };
  }
}

// Um registro por dia e por tipo: enviar de novo completa ou corrige os campos preenchidos.
export async function saveRecoveryLog(clientId, payload, file) {
  const row = { ...payload, client_id: clientId, source: 'manual' };
  let oldPrint = null;
  if (file) {
    const { data } = await supabase.from('recovery_logs').select('print_path')
      .eq('client_id', clientId).eq('kind', payload.kind).eq('recorded_on', payload.recorded_on).maybeSingle();
    oldPrint = data?.print_path || null;
    const { blob, ext, type } = await shrink(file);
    row.print_path = `${clientId}/${payload.recorded_on}-${payload.kind}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(row.print_path, blob, { contentType: type });
    if (upErr) throw upErr;
  }
  const { error } = await supabase.from('recovery_logs').upsert(row, { onConflict: 'client_id,kind,recorded_on' });
  if (error) throw error;
  if (oldPrint) await supabase.storage.from(BUCKET).remove([oldPrint]);
}

export async function deleteRecoveryLog(log) {
  const { error } = await supabase.from('recovery_logs').delete().eq('id', log.id);
  if (error) throw error;
  if (log.print_path) await supabase.storage.from(BUCKET).remove([log.print_path]);
}

export async function printUrl(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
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
