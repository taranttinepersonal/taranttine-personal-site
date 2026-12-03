const { getGoogleAccessToken, sendToTokens } = require('./_lib/fcm');

// Agendada 1x por dia às 12:00 UTC = 8h em Dourados (netlify.toml). Gera as mensalidades do mês e manda UM
// aviso pro treinador com o que vence hoje e o que está atrasado. Atrasado volta a avisar a cada 7 dias.
const LOCAL_OFFSET_MS = 4 * 3600 * 1000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const brl = (n) => `R$ ${n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

// o que entra no aviso de hoje: pendente, vencido ou vencendo hoje, e não avisado nos últimos 7 dias
function pickDue(charges, today, nowMs) {
  const list = charges.filter(c => c.status === 'pendente' && c.due_date <= today && (!c.notified_at || nowMs - Date.parse(c.notified_at) >= 7 * 86400000 - 3600000));
  return { todayList: list.filter(c => c.due_date === today), lateList: list.filter(c => c.due_date < today), all: list };
}
function buildMessage({ todayList, lateList }, names, exp = { todayList: [], lateList: [] }) {
  const total = (l) => l.reduce((t, c) => t + Number(c.amount), 0);
  const who = (l) => { const n = [...new Set(l.map(c => (names[c.client_id] || '').split(' ')[0]).filter(Boolean))]; return n.slice(0, 3).join(', ') + (n.length > 3 ? ` +${n.length - 3}` : ''); };
  const what = (l) => { const n = [...new Set(l.map(e => e.name).filter(Boolean))]; return n.slice(0, 3).join(', ') + (n.length > 3 ? ` +${n.length - 3}` : ''); };
  const parts = [];
  if (todayList.length) parts.push(`Vence hoje: ${who(todayList)} (${brl(total(todayList))})`);
  if (lateList.length) parts.push(`Atrasado: ${who(lateList)} (${brl(total(lateList))})`);
  if (exp.todayList.length) parts.push(`Pagar hoje: ${what(exp.todayList)} (${brl(total(exp.todayList))})`);
  if (exp.lateList.length) parts.push(`Contas atrasadas: ${what(exp.lateList)} (${brl(total(exp.lateList))})`);
  return { title: '💰 Financeiro', body: parts.join(' · ') };
}
exports.pickDue = pickDue;
exports.buildMessage = buildMessage;

exports.handler = async () => {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
  const nowMs = Date.now();
  const today = iso(nowMs - LOCAL_OFFSET_MS);

  const gen = await fetch(`${SUPABASE_URL}/rest/v1/rpc/fin_generate`, { method: 'POST', headers: H, body: JSON.stringify({ p_month: `${today.slice(0, 7)}-01` }) });
  if (!gen.ok) return { statusCode: 500, body: 'Failed to generate charges' };

  const res = await fetch(`${SUPABASE_URL}/rest/v1/fin_charges?status=eq.pendente&due_date=lte.${today}&select=id,client_id,amount,due_date,status,notified_at&order=due_date`, { headers: H });
  const charges = await res.json();
  if (!Array.isArray(charges)) return { statusCode: 500, body: 'Failed to load charges' };
  const picked = pickDue(charges, today, nowMs);

  // contas a pagar (despesas): se a migração das despesas ainda não rodou, só segue sem elas
  let expPicked = { todayList: [], lateList: [], all: [] };
  const expGen = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exp_generate`, { method: 'POST', headers: H, body: JSON.stringify({ p_month: `${today.slice(0, 7)}-01` }) });
  if (expGen.ok) {
    const er = await fetch(`${SUPABASE_URL}/rest/v1/exp_items?status=eq.pendente&due_date=lte.${today}&select=id,name,amount,due_date,status,notified_at&order=due_date`, { headers: H });
    const expItems = await er.json();
    if (Array.isArray(expItems)) expPicked = pickDue(expItems, today, nowMs);
  }
  if (!picked.all.length && !expPicked.all.length) return { statusCode: 200, body: JSON.stringify({ notified: 0 }) };

  const trainerRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?role=eq.trainer&select=id`, { headers: H });
  const trainers = await trainerRes.json();
  const tokens = [];
  for (const t of Array.isArray(trainers) ? trainers : []) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/push_tokens?client_id=eq.${t.id}&select=fcm_token`, { headers: H });
    const rows = await r.json();
    if (Array.isArray(rows)) tokens.push(...rows.map(x => x.fcm_token));
  }
  if (!tokens.length) return { statusCode: 200, body: JSON.stringify({ notified: 0, reason: 'trainer has no push token' }) };

  const ids = [...new Set(picked.all.map(c => c.client_id))];
  const names = {};
  if (ids.length) {
    const pr = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=in.(${ids.join(',')})&select=id,full_name`, { headers: H });
    for (const p of await pr.json()) names[p.id] = p.full_name;
  }

  let accessToken;
  try { accessToken = await getGoogleAccessToken(); } catch (err) { return { statusCode: 500, body: 'Failed to authenticate with Firebase: ' + err.message }; }
  const { sent, staleTokens } = await sendToTokens(accessToken, process.env.FIREBASE_PROJECT_ID, tokens, buildMessage(picked, names, expPicked), `https://taranttinepersonal.netlify.app/admin/#/${picked.all.length ? 'financeiro' : 'despesas'}`);
  if (staleTokens?.length) await fetch(`${SUPABASE_URL}/rest/v1/push_tokens?fcm_token=in.(${[...new Set(staleTokens)].map(t => `"${t}"`).join(',')})`, { method: 'DELETE', headers: H });
  // só marca como avisado se pelo menos um aparelho recebeu
  if (sent !== 0) {
    const stamp = JSON.stringify({ notified_at: new Date().toISOString() });
    if (picked.all.length) await fetch(`${SUPABASE_URL}/rest/v1/fin_charges?id=in.(${picked.all.map(c => c.id).join(',')})`, { method: 'PATCH', headers: H, body: stamp });
    if (expPicked.all.length) await fetch(`${SUPABASE_URL}/rest/v1/exp_items?id=in.(${expPicked.all.map(c => c.id).join(',')})`, { method: 'PATCH', headers: H, body: stamp });
  }
  return { statusCode: 200, body: JSON.stringify({ notified: picked.all.length, expenses: expPicked.all.length }) };
};
