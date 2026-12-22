import { supabase } from '../../../app/js/supabaseClient.js';
import {
  getPhases, weekInfo, phaseRange, phaseRepsLabel, parseRirFloor, suggestNext, deloadRecommended, notWorkingStreak, PROGRESSION,
} from '../../../app/js/lib/progression.js';
import { blockInfo, defaultBlockWeeks } from '../../../app/js/lib/rotation.js';
import { techniqueFromMethod } from '../../../app/js/lib/techniques.js';
import { orderRows, isStretch } from '../../../app/js/lib/ordering.js';
import { fetchRecoveryLogs } from '../../../app/js/lib/recovery.js';

function todayIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

const PAGE = 1000; // limite padrão de linhas por consulta do PostgREST

// As migrações 0037/0038 ainda não rodaram: coluna ou tabela inexistente.
export function isMissingColumn(error) {
  return !!error && (['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code)
    || /reps_done|rir_done|week_no|estimated|feeling|modalidade|periodization|weekly_signals|block_weeks|cycle_no|previous_program_id|technique|substitute_exercise_id|extra_on|extra_day_id/.test(error.message || ''));
}

async function fetchAllLogs(clientId, workoutExerciseIds) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('load_history')
      .select('workout_exercise_id, load_value, logged_on, reps_done, rir_done, week_no, estimated, feeling, technique, substitute_exercise_id')
      .eq('client_id', clientId)
      .in('workout_exercise_id', workoutExerciseIds)
      .order('logged_on', { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

// Ficha ativa do cliente + fase da semana + sinais + histórico + sugestão por exercício.
export async function loadPresencialClient(clientId) {
  const { data: profile, error: pErr } = await supabase
    .from('profiles').select('id, full_name, sexo, modalidade').eq('id', clientId).single();
  if (pErr) throw pErr;

  const { data: program, error: gErr } = await supabase
    .from('workout_programs')
    .select('id, title, current_week, total_weeks, periodization, last_adjusted_at, created_at, block_weeks, cycle_no, previous_program_id')
    .eq('client_id', clientId).eq('is_active', true).maybeSingle();
  if (gErr) throw gErr;

  const { data: levels } = await supabase
    .from('training_level_assessments').select('nivel_final, recorded_at')
    .eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(1);
  const level = levels?.[0] || null;
  const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  const recovery = await fetchRecoveryLogs(clientId, { since }).catch(() => []); // antes da migração 0058: vazio

  if (!program) return { profile, program: null, days: [], level, recovery, logs: [], phases: getPhases(null), info: null, signals: [] };

  const { data: signals, error: sErr } = await supabase
    .from('weekly_signals')
    .select('week_no, evoluiu, seguiu_plano, recuperacao, deload_aplicado, note')
    .eq('program_id', program.id).order('week_no', { ascending: false });
  if (sErr) throw sErr;

  const { data: days, error: dErr } = await supabase
    .from('workout_days').select('id, label, title, sort_order').eq('program_id', program.id).order('sort_order');
  if (dErr) throw dErr;
  const dayIds = days.map(d => d.id);

  const WE_COLS = 'id, workout_day_id, exercise_id, sets, reps, rest_seconds, method, display_group, section_id, sort_order, extra_on, extra_day_id, exercises(name, muscle_groups(name))';
  const { data: wes, error: wErr } = dayIds.length ? await supabase
    .from('workout_exercises').select(WE_COLS).in('workout_day_id', dayIds).order('sort_order') : { data: [], error: null };
  if (wErr) throw wErr;
  // seções do dia (a ordem do treino é seção por seção, depois sort_order dentro da seção)
  const { data: secRows, error: secErr } = dayIds.length ? await supabase
    .from('workout_sections').select('id, workout_day_id, title, sort_order').in('workout_day_id', dayIds) : { data: [], error: null };
  if (secErr) throw secErr;
  const secById = Object.fromEntries((secRows || []).map(x => [x.id, x]));
  // exercícios adicionados "só hoje" (ficam no programa-arquivo, ligados a um dia da ficha)
  const { data: extraRows, error: xErr } = dayIds.length ? await supabase
    .from('workout_exercises').select(WE_COLS).in('extra_day_id', dayIds) : { data: [], error: null };
  if (xErr) throw xErr;

  const allRows = [...wes, ...extraRows];
  const logs = allRows.length ? await fetchAllLogs(clientId, allRows.map(w => w.id)) : [];
  // nome do exercício feito no lugar do prescrito (troca de aparelho só naquele dia)
  const subIds = [...new Set(logs.map(l => l.substitute_exercise_id).filter(Boolean))];
  if (subIds.length) {
    const { data: subs } = await supabase.from('exercises').select('id, name').in('id', subIds);
    const nameBy = Object.fromEntries((subs || []).map(x => [x.id, x.name]));
    for (const l of logs) if (l.substitute_exercise_id) l.substitute_name = nameBy[l.substitute_exercise_id] || 'outro exercício';
  }
  const logsByEx = {};
  for (const l of logs) (logsByEx[l.workout_exercise_id] ||= []).push(l); // já vem do mais novo pro mais antigo

  const phases = getPhases(program);
  const info = weekInfo(program.current_week, phases);
  const currentSignal = signals.find(s => s.week_no === program.current_week) || null;
  const deloadApplied = !!currentSignal?.deload_aplicado;
  const deloadWeeks = new Set(signals.filter(s => s.deload_aplicado).map(s => s.week_no));
  const deloadFactor = phases.find(p => p.isDeload)?.loadFactor ?? PROGRESSION.fallbackDeloadFactor;
  const repsDelta = info?.phase.repsDelta ?? 0;
  const rirFloor = parseRirFloor(info?.phase.rir);

  const buildEx = (w) => {
    const history = logsByEx[w.id] || [];
    const range = phaseRange(w.reps, repsDelta);
    // não servem de base pra progredir: semana de deload aplicado e dia em que o exercício foi trocado por outro
    const base = history.filter(l => (l.week_no == null || !deloadWeeks.has(l.week_no)) && !l.substitute_exercise_id);
    return {
      id: w.id,
      sectionId: w.section_id, sectionTitle: secById[w.section_id]?.title || '', sortOrder: w.sort_order,
      exerciseId: w.exercise_id,
      name: w.exercises?.name || 'Exercício',
      muscle: w.exercises?.muscle_groups?.name || '',
      sets: w.sets, reps: w.reps, rest: w.rest_seconds, method: w.method, group: w.display_group,
      defaultTechnique: techniqueFromMethod(w.method),
      range, repsLabel: phaseRepsLabel(w.reps, repsDelta), baseReps: w.reps,
      history,
      last: history[0] || null,
      notWorking: notWorkingStreak(history),
      suggestion: suggestNext({ history: base, repsRange: range, rirFloor, phase: info?.phase || null, deloadApplied, deloadFactor }),
    };
  };
  // Alongamentos não aparecem no painel (continuam na ficha do aluno): nem na lista, nem no volume, nem na progressão.
  const daysOut = days.map(d => {
    const mine = wes.filter(w => w.workout_day_id === d.id);
    const rows = orderRows(mine.map(w => ({ id: w.id, section_id: w.section_id, sort_order: w.sort_order, hidden: isStretch(w.method, w.exercises?.name) })),
      (secRows || []).filter(x => x.workout_day_id === d.id));
    const byId = Object.fromEntries(mine.map(w => [w.id, w]));
    return { ...d, rows, hiddenStretch: rows.filter(r => r.hidden).length, exercises: rows.filter(r => !r.hidden).map(r => buildEx(byId[r.id])) };
  });
  const extras = extraRows.map(w => ({ ...buildEx(w), dayId: w.extra_day_id, extraOn: w.extra_on }));

  // bloco de rotação: começa na última vez que a ficha foi ajustada (ou na criação); 4 sem. (iniciante/adaptação) ou 6
  const levelKey = level?.nivel_final || null;
  const blockWeeks = program.block_weeks || defaultBlockWeeks(levelKey, info?.phase?.key);
  const blockStart = String(program.last_adjusted_at || program.created_at || '').slice(0, 10) || null;
  const block = blockInfo({ start: blockStart, blockWeeks, today: todayIso() });

  return {
    profile, program, days: daysOut, extras, sectionTitles: Object.fromEntries((secRows || []).map(x => [x.id, x.title])), level, recovery, logs,
    phases, info, signals, currentSignal, deloadApplied, deloadWeeks,
    deloadSuggested: deloadRecommended(signals),
    block: block && { ...block, custom: !!program.block_weeks },
    cycleNo: program.cycle_no || 1,
  };
}

// Visão geral: um cartão por cliente presencial.
export async function loadPresencialOverview() {
  const { data: clients, error } = await supabase
    .from('profiles').select('id, full_name, phone, active, modalidade')
    .eq('role', 'client').order('full_name');
  if (error) throw error;

  const presenciais = clients.filter(c => c.modalidade === 'presencial');
  const others = clients.filter(c => c.modalidade !== 'presencial' && c.active);
  const cards = await Promise.all(presenciais.map(async (c) => {
    try { return { client: c, data: await loadPresencialClient(c.id) }; }
    catch (e) { console.error('presencial overview', c.id, e); return { client: c, data: null, failed: e }; }
  }));
  // se a migração falta, todos falham do mesmo jeito: sobe o erro pra tela avisar
  const missing = cards.find(c => c.failed && isMissingColumn(c.failed));
  if (missing) throw missing.failed;
  return { cards, others };
}

// Todas as linhas de uma consulta (o PostgREST corta em 1.000).
async function todas(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}
// Consulta "coluna em (ids)" em lotes, para a URL não estourar.
async function porIds(ids, query) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 150) rows.push(...await todas(() => query(ids.slice(i, i + 150))));
  return rows;
}

// Histórico de carga do aluno inteiro: ficha atual, fichas anteriores e exercícios que já saíram.
// Com a migração 0057 o registro guarda o próprio exercício e treino, e sobrevive à exclusão na ficha.
export async function loadCargaHistory(clientId) {
  const logs = await todas(() => supabase.from('load_history').select('*').eq('client_id', clientId).order('logged_on').order('id'));
  if (!logs.length) return [];
  const programs = await todas(() => supabase.from('workout_programs').select('id').eq('client_id', clientId).order('id'));
  const days = await porIds(programs.map(p => p.id), (ids) => supabase.from('workout_days').select('id, program_id, label, title').in('program_id', ids).order('id'));
  const rows = await porIds(days.map(d => d.id), (ids) => supabase.from('workout_exercises').select('id, workout_day_id, exercise_id, extra_day_id').in('workout_day_id', ids).order('id'));
  const signals = await porIds(programs.map(p => p.id), (ids) => supabase.from('weekly_signals').select('program_id, week_no, deload_aplicado').in('program_id', ids).order('program_id').order('week_no'));
  const dayById = Object.fromEntries(days.map(d => [d.id, d]));
  const rowById = Object.fromEntries(rows.map(r => [r.id, r]));
  const deload = new Set(signals.filter(x => x.deload_aplicado).map(x => `${x.program_id}|${x.week_no}`));

  const itens = logs.map(l => {
    const row = rowById[l.workout_exercise_id];
    let day = dayById[row?.extra_day_id || row?.workout_day_id];
    const programId = day?.program_id;
    const exerciseId = l.substitute_exercise_id || l.exercise_id || row?.exercise_id;
    // exercício arquivado numa troca: usa o treino onde o mesmo exercício ainda aparece, se houver
    if (day?.label === 'ARQ') day = dayById[rows.find(r => r.exercise_id === exerciseId && dayById[r.workout_day_id]?.label !== 'ARQ')?.workout_day_id];
    return {
      exerciseId, date: l.logged_on, load: l.load_value, estimated: !!l.estimated,
      dayLabel: l.day_label || day?.label || '', dayTitle: l.day_title || (l.day_label ? '' : day?.title) || '',
      deload: l.week_no != null && deload.has(`${programId}|${l.week_no}`),
    };
  }).filter(x => x.exerciseId);

  const exs = await porIds([...new Set(itens.map(x => x.exerciseId))], (ids) => supabase.from('exercises').select('id, name, muscle_groups(name)').in('id', ids).order('id'));
  const exById = Object.fromEntries(exs.map(e => [e.id, e]));
  return itens.map(x => ({ ...x, name: exById[x.exerciseId]?.name || 'Exercício', muscle: exById[x.exerciseId]?.muscle_groups?.name || '' }));
}

// Dados extras do relatório de evolução (contato, composição corporal). Falha de uma
// tabela não derruba o relatório: a seção correspondente só não aparece.
export async function loadEvolutionExtras(clientId) {
  const [prof, progress, skin, cargas, recovery] = await Promise.all([
    supabase.from('profiles').select('phone, birth_date').eq('id', clientId).single(),
    supabase.from('progress_entries').select('recorded_at, weight_kg, body_fat_pct, measurements').eq('client_id', clientId).order('recorded_at'),
    supabase.from('skinfold_assessments').select('*').eq('client_id', clientId).order('recorded_at'),
    loadCargaHistory(clientId),
    fetchRecoveryLogs(clientId).catch(() => []),
  ]);
  return {
    phone: prof.data?.phone || '',
    birthDate: prof.data?.birth_date || null,
    progress: progress.data || [],
    skinfolds: skin.data || [],
    cargas,
    recovery,
  };
}
