// Contas da Recuperação (sem banco): campos, sinal de alerta e médias por mês.

export const KINDS = { manha: '🌅 De manhã', treino: '🏋 Pós-treino' };

export const FIELDS = {
  manha: [
    { key: 'sleep_hours', label: 'Sono', type: 'hm', min: 0, max: 16 },
    { key: 'sleep_score', label: 'Nota do sono', hint: '0 a 100', min: 0, max: 100 },
    { key: 'hrv', label: 'VFC (HRV)', hint: 'ms', min: 0, max: 300 },
    { key: 'body_battery', label: 'Body Battery', hint: '0 a 100', min: 0, max: 100 },
    { key: 'resting_hr', label: 'FC de repouso', hint: 'bpm', min: 25, max: 150 },
  ],
  treino: [
    { key: 'duration_min', label: 'Duração', hint: 'minutos', min: 1, max: 600 },
    { key: 'avg_hr', label: 'FC média', hint: 'bpm', min: 40, max: 230 },
    { key: 'max_hr', label: 'FC máxima', hint: 'bpm', min: 40, max: 240 },
    { key: 'rpe', label: 'Esforço', hint: '0 a 10', min: 0, max: 10 },
  ],
};

// Link do treino: o aluno cola a mensagem inteira do "compartilhar" e aqui sai só o endereço.
// Só sites de relógio e de treino, porque o treinador vai tocar nesse link.
const LINK_HOSTS = ['garmin.com', 'strava.com', 'strava.app.link', 'polar.com', 'coros.com', 'suunto.com'];
export function activityLink(text) {
  for (const found of String(text || '').match(/https:\/\/[^\s<>"']+/gi) || []) {
    try {
      const url = new URL(found.replace(/[).,;!]+$/, ''));
      if (!url.username && LINK_HOSTS.some(h => url.hostname === h || url.hostname.endsWith(`.${h}`))) return url.href;
    } catch { /* endereço quebrado: tenta o próximo */ }
  }
  return null;
}

export function todayIso() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const has = (v) => v !== null && v !== undefined && v !== '';
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const values = (logs, key) => logs.filter(l => has(l[key])).map(l => Number(l[key]));

export function hm(hours) {
  if (!has(hours)) return '';
  const min = Math.round(Number(hours) * 60);
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}
export function fmtValue(key, v) {
  if (!has(v)) return '—';
  if (key === 'sleep_hours') return hm(v);
  return String(Math.round(Number(v) * 10) / 10).replace('.', ',');
}
// Escala de Borg de 0 a 10 (CR-10, na versão usada para o treino inteiro).
export const BORG = ['Repouso', 'Muito, muito leve', 'Leve', 'Moderado', 'Um pouco pesado', 'Pesado', 'Pesado +', 'Muito pesado', 'Muito pesado +', 'Quase máximo', 'Máximo'];
export function logSummary(log) {
  return FIELDS[log.kind].filter(f => has(log[f.key]))
    .map(f => `${f.label} ${fmtValue(f.key, log[f.key])}${f.key === 'duration_min' ? ' min' : ''}${f.key === 'rpe' && BORG[log.rpe] ? ` (${BORG[log.rpe].toLowerCase()})` : ''}`).join(' · ');
}

// Sinal para olhar: as 3 últimas manhãs (até 7 dias atrás) contra as 4 semanas anteriores.
// Devolve null quando ainda não há dados suficientes, [] quando está tudo no normal.
export const SIGNAL_RULE = 'Compara as 3 últimas manhãs com as 4 semanas anteriores: sono 1h ou mais abaixo, VFC 10% ou mais abaixo, ou FC de repouso 5 bpm ou mais acima. É um aviso para olhar, não um diagnóstico.';
export function recoverySignal(logs, today = todayIso()) {
  const mornings = logs.filter(l => l.kind === 'manha').sort((a, b) => b.recorded_on.localeCompare(a.recorded_on));
  const recent = mornings.filter(l => { const d = dayDiff(l.recorded_on, today); return d >= 0 && d <= 6; }).slice(0, 3);
  if (recent.length < 3) return null;
  const start = recent[recent.length - 1].recorded_on;
  const base = mornings.filter(l => l.recorded_on < start && dayDiff(l.recorded_on, start) <= 28);
  if (base.length < 5) return null;

  const alerts = [];
  let compared = 0;
  const pair = (key) => {
    const r = values(recent, key), b = values(base, key);
    if (r.length < 2 || b.length < 5) return null;
    compared++;
    return [mean(r), mean(b)];
  };
  const sleep = pair('sleep_hours');
  if (sleep && sleep[1] - sleep[0] >= 1) alerts.push(`sono ${hm(sleep[1] - sleep[0])} abaixo do normal (${hm(sleep[0])} contra ${hm(sleep[1])})`);
  const hrv = pair('hrv');
  if (hrv && hrv[0] <= hrv[1] * 0.9) alerts.push(`VFC ${Math.round((1 - hrv[0] / hrv[1]) * 100)}% abaixo (${Math.round(hrv[0])} contra ${Math.round(hrv[1])})`);
  const rhr = pair('resting_hr');
  if (rhr && rhr[0] - rhr[1] >= 5) alerts.push(`FC de repouso ${Math.round(rhr[0] - rhr[1])} bpm acima (${Math.round(rhr[0])} contra ${Math.round(rhr[1])})`);
  return compared ? alerts : null;
}

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ROWS = [
  ['manha', 'sleep_hours', 'Sono por noite'], ['manha', 'sleep_score', 'Nota do sono'], ['manha', 'hrv', 'VFC (ms)'],
  ['manha', 'body_battery', 'Body Battery'], ['manha', 'resting_hr', 'FC de repouso'],
  ['treino', 'duration_min', 'Duração do treino (min)'], ['treino', 'avg_hr', 'FC média no treino'], ['treino', 'rpe', 'Esforço, Borg (0 a 10)'],
];
// Média de cada item por mês (últimos 6). null quando não há nenhum registro.
export function recoveryMonthly(logs) {
  if (!logs.length) return null;
  const months = [...new Set(logs.map(l => l.recorded_on.slice(0, 7)))].sort().slice(-6);
  const rows = ROWS.map(([kind, key, label]) => {
    const cells = months.map(m => {
      const v = values(logs.filter(l => l.kind === kind && l.recorded_on.startsWith(m)), key);
      return v.length ? fmtValue(key, key === 'sleep_hours' ? mean(v) : Math.round(mean(v) * (key === 'rpe' ? 10 : 1)) / (key === 'rpe' ? 10 : 1)) : null;
    });
    return { label, cells };
  }).filter(r => r.cells.some(Boolean));
  if (!rows.length) return null;
  const count = (kind, m) => logs.filter(l => l.kind === kind && l.recorded_on.startsWith(m)).length;
  return {
    months: months.map(m => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`),
    rows,
    manhas: months.map(m => count('manha', m)),
    treinos: months.map(m => count('treino', m)),
  };
}
