import { supabase } from '../supabaseClient.js';
import { fetchCycle, planStillVisible } from './cycle.js';

// A caixa "Mostrar a dieta" do painel (diet_plans.is_visible) vale para tudo: cardápio, texto e PDF.
// Marcada: o cardápio (aba Cardápio) tem prioridade; sem ele, o plano em texto/PDF.
// Quem só precisa saber se existe dieta (botão do menu) usa o retorno como booleano.
export async function fetchVisibleDiet(clientId) {
  const [np, cycle, box] = await Promise.all([
    fetchLatestPlan(clientId),
    fetchCycle(clientId),
    supabase.from('diet_plans').select('title, content_text, content_url').eq('client_id', clientId).eq('is_visible', true).maybeSingle(),
  ]);
  // Encerrou o acompanhamento há mais de 30 dias: o plano sai do app.
  if (!planStillVisible(cycle)) return null;
  if (box.error) {
    console.error('fetchVisibleDiet failed', box.error);
    return null;
  }
  if (!box.data) return null;   // desmarcada (a regra do banco nem entrega o registro ao aluno) ou nunca liberada
  if (np) return { kind: 'plan', plan: np.plan, created_at: np.created_at };
  const d = box.data;
  return d.title || d.content_text || d.content_url ? { kind: 'legacy', ...d } : null;
}

// Último cardápio enviado, sem olhar a caixa (o painel usa na prévia).
export async function fetchLatestPlan(clientId) {
  const { data, error } = await supabase.from('nutrition_plans').select('plan, created_at')
    .eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return !error && data?.plan ? data : null;
}

// Enviar um cardápio libera a dieta para o aluno. Para esconder, ele desmarca na aba "Dieta no app".
export async function showDietToClient(clientId) {
  const { error } = await supabase.from('diet_plans')
    .upsert({ client_id: clientId, is_visible: true, updated_at: new Date().toISOString() }, { onConflict: 'client_id' });
  if (error) console.error('showDietToClient failed', error);
  return !error;
}

export async function getDietFileUrl(path) {
  const { data, error } = await supabase.storage.from('diet-plan-files').createSignedUrl(path, 300);
  if (error) {
    console.error('getDietFileUrl failed', error);
    return null;
  }
  return data.signedUrl;
}
