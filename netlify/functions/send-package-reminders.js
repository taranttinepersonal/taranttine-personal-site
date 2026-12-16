const { getGoogleAccessToken, sendToTokens } = require('./_lib/fcm');
const { classify, buildMessage } = require('./_lib/packageCycle');

// Agendada 1x por dia às 12:05 UTC = 8h05 em Dourados (netlify.toml). Manda UM aviso pro treinador com os pacotes de aulas
// que têm a última aula hoje, que estão nas últimas 2 aulas ou que terminaram sem renovação. A conta é a de app/js/lib/packageCycle.js.
const LOCAL_OFFSET_MS = 4 * 3600 * 1000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

exports.handler = async () => {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
  const today = iso(Date.now() - LOCAL_OFFSET_MS);

  // o PostgREST devolve até 1000 linhas por vez: busca em páginas
  async function getAll(path) {
    const out = [];
    for (let off = 0; ; off += 1000) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}&limit=1000&offset=${off}`, { headers: H });
      const rows = await r.json();
      if (!Array.isArray(rows)) return null;
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }

  const packs = await getAll('fin_packages?cycle=eq.true&closed=eq.false&select=*&order=purchased_on,id');
  if (!packs) return { statusCode: 200, body: JSON.stringify({ notified: 0, reason: 'packages not available (migration 0052?)' }) };
  if (!packs.length) return { statusCode: 200, body: JSON.stringify({ notified: 0 }) };
  const ids = [...new Set(packs.map(p => p.client_id))];
  const since = packs.map(p => p.purchased_on).sort()[0];
  const [slots, events] = await Promise.all([
    getAll(`agenda_slots?client_id=in.(${ids.join(',')})&kind=eq.treino&select=*&order=id`),
    getAll(`agenda_events?client_id=in.(${ids.join(',')})&kind=in.(treino,reposicao)&on_date=gte.${since}&select=id,client_id,kind,status,generates_credit,makeup_for,note,on_date,start_time&order=on_date,id`),
  ]);
  if (!slots || !events) return { statusCode: 500, body: 'Failed to load agenda' };

  const groups = classify(packs, events, slots, today);
  if (!groups.hoje.length && !groups.acabando.length && !groups.vencido.length) return { statusCode: 200, body: JSON.stringify({ notified: 0 }) };

  const names = {};
  const pr = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=in.(${ids.join(',')})&select=id,full_name`, { headers: H });
  const profs = await pr.json();
  if (Array.isArray(profs)) for (const p of profs) names[p.id] = p.full_name;
  const message = buildMessage(groups, names);

  const trainers = await (await fetch(`${SUPABASE_URL}/rest/v1/profiles?role=eq.trainer&select=id`, { headers: H })).json();
  const tokens = [];
  for (const t of Array.isArray(trainers) ? trainers : []) {
    const rows = await (await fetch(`${SUPABASE_URL}/rest/v1/push_tokens?client_id=eq.${t.id}&select=fcm_token`, { headers: H })).json();
    if (Array.isArray(rows)) tokens.push(...rows.map(x => x.fcm_token));
  }
  if (!tokens.length) return { statusCode: 200, body: JSON.stringify({ notified: 0, reason: 'trainer has no push token' }) };

  let accessToken;
  try { accessToken = await getGoogleAccessToken(); } catch (err) { return { statusCode: 500, body: 'Failed to authenticate with Firebase: ' + err.message }; }
  const { sent, staleTokens } = await sendToTokens(accessToken, process.env.FIREBASE_PROJECT_ID, tokens, message, 'https://taranttinepersonal.netlify.app/admin/#/pacotes');
  if (staleTokens?.length) await fetch(`${SUPABASE_URL}/rest/v1/push_tokens?fcm_token=in.(${[...new Set(staleTokens)].map(t => `"${t}"`).join(',')})`, { method: 'DELETE', headers: H });
  return { statusCode: 200, body: JSON.stringify({ notified: sent, hoje: groups.hoje.length, acabando: groups.acabando.length, vencido: groups.vencido.length }) };
};
