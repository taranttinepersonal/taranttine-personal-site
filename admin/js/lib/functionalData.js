// Leitura e gravação do teste funcional e da inclusão dos corretivos na ficha (regras puras em app/js/lib/functionalTest.js).
import { supabase } from '../../../app/js/supabaseClient.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
export const isMissingFunctional = (e) => !!e && (['42P01', 'PGRST205'].includes(e.code) || /functional_assessments/.test(e.message || ''));
export const CORRECTIVE_TITLE = 'Corretivos';
const METHOD = { mob: 'Mobilidade', cor: 'Corretivo', soltar: 'Soltar', alongar: 'Alongar', ativar: 'Ativar', integrar: 'Integrar' };
// o nome do grupo começa com "Mobilidade" para não entrar no volume semanal
const GROUP = { mob: 'Mobilidade corretiva', cor: 'Mobilidade e corretivos', soltar: 'Mobilidade · 1 soltar', alongar: 'Mobilidade · 2 alongar', ativar: 'Mobilidade · 3 ativar', integrar: 'Mobilidade · 4 integrar' };

export async function loadHistory(clientId) {
  return must(await supabase.from('functional_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: false }).order('created_at', { ascending: false }));
}
export async function saveAssessment({ clientId, recordedAt, results, total, note }) {
  return must(await supabase.from('functional_assessments').insert({ client_id: clientId, recorded_at: recordedAt, results, total, general_note: note || null }).select('*').single());
}
export async function deleteAssessment(id) {
  must(await supabase.from('functional_assessments').delete().eq('id', id).select('id'));
}
export async function loadExerciseNames(ids) {
  if (!ids.length) return {};
  const rows = must(await supabase.from('exercises').select('id, name').in('id', ids));
  return Object.fromEntries(rows.map(r => [r.id, r.name]));
}

// Coloca o bloco de corretivos no começo de cada dia da ficha ativa (seção "Corretivos"). Se já existir uma seção
// com esse nome, ela é substituída (não duplica). Mobilidade e corretivos não entram na conta de volume semanal.
export async function addToProgram(clientId, block) {
  const prog = must(await supabase.from('workout_programs').select('id, title').eq('client_id', clientId).eq('is_active', true))[0];
  if (!prog) return { program: null, days: 0, replaced: 0 };
  const days = must(await supabase.from('workout_days').select('id, label').eq('program_id', prog.id).order('sort_order'));
  let replaced = 0;
  for (const day of days) {
    const old = must(await supabase.from('workout_sections').select('id').eq('workout_day_id', day.id).eq('title', CORRECTIVE_TITLE));
    for (const s of old) {
      must(await supabase.from('workout_exercises').delete().eq('section_id', s.id).select('id'));
      must(await supabase.from('workout_sections').delete().eq('id', s.id).select('id'));
      replaced++;
    }
    const sec = must(await supabase.from('workout_sections').insert({ workout_day_id: day.id, title: CORRECTIVE_TITLE, icon: '🛠', sort_order: 0 }).select('id').single());
    const rows = block.map((e, i) => ({
      section_id: sec.id, workout_day_id: day.id, exercise_id: e.id, sets: e.sets, reps: e.reps,
      rest_seconds: e.kind === 'soltar' || e.kind === 'alongar' ? 0 : 30,
      method: METHOD[e.kind], display_group: GROUP[e.kind],
      tip: [e.tip, e.note].filter(Boolean).join(' ') || null, sort_order: i + 1,
    }));
    must(await supabase.from('workout_exercises').insert(rows).select('id'));
  }
  return { program: prog, days: days.length, replaced };
}
