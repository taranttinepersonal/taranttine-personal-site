// Radar científico: biblioteca de evidências (fontes) + feed de estudos novos do PubMed.
import { supabase } from '../../../app/js/supabaseClient.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingRadar = (e) => !!e && (['42P01', 'PGRST205'].includes(e.code) || /fontes|radar_/.test(e.message || ''));

async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// ---------- fontes ----------
export const loadFontes = () => all(() => supabase.from('fontes').select('*').order('tema').order('ano', { ascending: false }));
export async function saveFonte(row) {
  const payload = { ...row, updated_at: new Date().toISOString() };
  return must(await supabase.from('fontes').upsert(payload).select('*').single());
}
export async function deleteFonte(id) { must(await supabase.from('fontes').delete().eq('id', id).select('id')); }

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function fonteId(f, existingIds) {
  const first = slug(String(f.autores || 'estudo').split(/[,;]| e | et /)[0]).slice(0, 24) || 'estudo';
  const base = [first, f.ano || '', slug(f.tema).slice(0, 20)].filter(Boolean).join('-');
  let id = base, n = 2;
  while (existingIds.has(id)) id = `${base}-${n++}`;
  return id;
}

// ---------- buscas e itens do radar ----------
export const loadQueries = () => all(() => supabase.from('radar_queries').select('*').order('created_at').order('id'));
export async function saveQuery(row) { return must(await supabase.from('radar_queries').upsert(row).select('*').single()); }
export async function deleteQuery(id) { must(await supabase.from('radar_queries').delete().eq('id', id).select('id')); }
export const loadItems = () => all(() => supabase.from('radar_items').select('*').order('first_seen', { ascending: false }).order('pmid', { ascending: false }));
export async function setItemStatus(pmid, status) { must(await supabase.from('radar_items').update({ status }).eq('pmid', pmid).select('pmid')); }

// ---------- PubMed (E-utilities responde direto no navegador) ----------
const EU = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const STRONG = '(randomized controlled trial[pt] OR meta-analysis[pt] OR systematic review[pt])';

export const PT_LABEL = {
  'Meta-Analysis': 'Metanálise',
  'Systematic Review': 'Revisão sistemática',
  'Randomized Controlled Trial': 'Ensaio randomizado',
  'Review': 'Revisão',
  'Clinical Trial': 'Ensaio clínico',
  'Observational Study': 'Observacional',
  'Practice Guideline': 'Diretriz',
  'Guideline': 'Diretriz',
  'Comparative Study': 'Comparativo',
  'Case Reports': 'Relato de caso',
};
export function tipoFromPubtypes(pts = []) {
  if (pts.includes('Meta-Analysis')) return 'Metanálise';
  if (pts.includes('Systematic Review')) return 'Revisão sistemática';
  if (pts.includes('Randomized Controlled Trial')) return 'Ensaio randomizado';
  if (pts.includes('Practice Guideline') || pts.includes('Guideline')) return 'Diretriz / consenso';
  if (pts.includes('Review')) return 'Revisão narrativa';
  if (pts.includes('Observational Study')) return 'Coorte / observacional';
  return '';
}
// Palpite inicial do nível; quem confirma é você depois de ler o estudo.
export function nivelFromPubtypes(pts = []) {
  if (pts.includes('Meta-Analysis') || pts.includes('Systematic Review')) return 'alta';
  if (pts.includes('Randomized Controlled Trial') || pts.includes('Practice Guideline')) return 'moderada';
  return 'baixa';
}

export async function searchPubmed(query, { strongOnly = true, days = 120, max = 40 } = {}) {
  const term = strongOnly ? `(${query}) AND ${STRONG}` : `(${query})`;
  const sUrl = `${EU}/esearch.fcgi?db=pubmed&retmode=json&retmax=${max}&sort=date&datetype=pdat&reldate=${days}&term=${encodeURIComponent(term)}`;
  const s = await fetch(sUrl).then(r => { if (!r.ok) throw new Error('PubMed indisponível (' + r.status + ')'); return r.json(); });
  const ids = s?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const m = await fetch(`${EU}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`).then(r => r.json());
  return ids.map(id => m.result?.[id]).filter(Boolean).map(r => ({
    pmid: String(r.uid),
    title: String(r.title || '').replace(/\.$/, ''),
    authors: (r.authors || []).slice(0, 4).map(a => a.name).join(', ') + ((r.authors || []).length > 4 ? ' et al.' : ''),
    journal: r.source || '',
    pubdate: r.pubdate || '',
    pubtypes: r.pubtype || [],
    doi: ((r.articleids || []).find(a => a.idtype === 'doi') || {}).value || '',
  }));
}

// Roda as buscas ativas e guarda só o que ainda não estava no radar. Devolve quantos itens são novos.
export async function runRadar(queries, { days = 120, onStep } = {}) {
  const known = new Set((await all(() => supabase.from('radar_items').select('pmid'))).map(r => r.pmid));
  let added = 0;
  const errors = [];
  for (const q of queries.filter(x => x.ativo)) {
    onStep?.(q.tema);
    try {
      const found = await searchPubmed(q.query, { strongOnly: q.strong_only, days });
      const fresh = found.filter(f => !known.has(f.pmid));
      if (fresh.length) {
        must(await supabase.from('radar_items').upsert(fresh.map(f => ({ ...f, query_id: q.id, tema: q.tema, status: 'novo' })), { onConflict: 'pmid', ignoreDuplicates: true }).select('pmid'));
        fresh.forEach(f => known.add(f.pmid));
        added += fresh.length;
      }
      await supabase.from('radar_queries').update({ last_run: new Date().toISOString() }).eq('id', q.id);
    } catch (e) { console.error(e); errors.push(`${q.tema}: ${e.message || e}`); }
    await new Promise(r => setTimeout(r, 400)); // respeita o limite de 3 consultas por segundo do PubMed
  }
  return { added, errors };
}
