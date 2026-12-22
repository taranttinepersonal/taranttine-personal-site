// Seção "Teste Funcional" do relatório de avaliação (HTML string, sem Supabase: dá para testar sozinha).
// Estrutura inspirada em boas fichas de teste: ilustração do movimento correto, nota numa barra de 4 faixas,
// leitura em uma frase e o que fazer com o resultado. Textos e desenhos são próprios.
import * as FT from './functionalTest.js';
import { figureSvg } from './functionalFigures.js';
import { compLabels, compKeys, causes, PHASE_LABEL } from './compensations.js';

// 0 dor · 1 não completa · 2 compensa · 3 correto (cores fixas: iguais na tela e no PDF)
export const SCORE_COLORS = { 0: '#d64545', 1: '#e8883a', 2: '#e3b53c', 3: '#3fa67a' };
const arrow = (d) => (d > 0 ? '↑' : d < 0 ? '↓' : '=');

export function scoreBar(score) {
  return `<div class="ft-r-bar" role="img" aria-label="Nota ${score ?? 'não avaliada'} de 3">${[0, 1, 2, 3].map(n => `<div class="ft-r-seg" style="background:${SCORE_COLORS[n]};opacity:${score === n ? 1 : 0.22}"><span>${n}</span></div>`).join('')}</div>`;
}

function readingFor(test, r, score) {
  if (score == null) return 'Não avaliado.';
  if (score === 0) return 'Dor durante o teste. Não treinar este padrão até a avaliação clínica.';
  return test.crit[score];
}

const rows = (list) => Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));

function testCard(t, cur, prev, esc) {
  const r = cur.results[t.key] || {}, score = cur.summary.scores[t.key];
  const a = FT.asymmetry(t, r);
  const before = prev ? prev.summary.scores[t.key] : null;
  const evo = before != null && score != null && before !== score ? `<span class="ft-r-evo ${score > before ? 'up' : 'down'}">antes ${before} ${arrow(score - before)}</span>` : '';
  const side = t.bilateral && r.l && r.r && !r.pain
    ? `<div class="ft-r-side">Esquerdo <b>${r.l}</b> · Direito <b>${r.r}</b>${a ? ` · <span class="ft-r-warn">lado ${a.weak} mais fraco</span>` : ''}</div>` : '';
  return `<div class="ft-r-card">
    ${figureSvg(t.key)}
    <div class="ft-r-head"><span class="ft-r-name">${esc(t.label)}</span>${score != null ? `<span class="ft-r-score" style="background:${SCORE_COLORS[score]}">${score}</span>` : ''}</div>
    ${scoreBar(score)}
    ${side}
    <div class="ft-r-note">${esc(readingFor(t, r, score))}</div>
    ${evo}
  </div>`;
}

// current/previous: linhas de functional_assessments (results, recorded_at, total, general_note)
export function buildFunctionalReport({ current, previous = null, names = {}, esc, fmtDate }) {
  if (!current) return '';
  const cur = { ...current, summary: FT.summarize(current.results) };
  const prev = previous ? { ...previous, summary: FT.summarize(previous.results) } : null;
  const plan = FT.buildPlan(current.results), s = cur.summary, band = FT.BANDS[s.band];
  const cmp = prev ? FT.compare(prev.summary, s) : null;
  const evoLine = cmp && cmp.totalDelta != null
    ? `Desde ${fmtDate(prev.recorded_at)}: ${prev.summary.total} → ${s.total} ${arrow(cmp.totalDelta)} ${cmp.totalDelta > 0 ? '(melhorou)' : cmp.totalDelta < 0 ? '(piorou)' : '(igual)'}`
    : (prev ? `Avaliação anterior: ${fmtDate(prev.recorded_at)}` : '');
  const nm = (id) => esc(names[id] || id);
  const ctx = current.results?._contexto;

  const priorities = plan.priorities.length
    ? `<ol class="ft-r-prio">${plan.priorities.map(p => `<li><b>${esc(p.label)}</b> · nota ${p.score}${p.asym ? ` · lado ${p.asym.weak} mais fraco` : ''}</li>`).join('')}</ol>` : '';
  const block = plan.block.length ? `
    <div class="report-block"><div class="report-section-title ft-r-sub">${plan.steps ? 'Bloco corretivo em 4 passos (cerca de 10 min no começo do treino)' : 'Bloco corretivo (5-8 min no começo do treino)'}</div>
    <table class="ft-r-table"><tbody>${plan.block.map(e => `<tr><td><span class="ft-r-tag ${e.kind}">${PHASE_LABEL[e.kind] || (e.kind === 'mob' ? 'mobilidade' : 'corretivo')}</span></td><td><b>${nm(e.id)}</b>${e.tip || e.note ? `<div class="ft-r-tip">${esc([e.tip, e.note].filter(Boolean).join(' '))}</div>` : ''}</td><td class="ft-r-sr">${e.sets}×${esc(e.reps)}</td></tr>`).join('')}</tbody></table>
    <p class="ft-r-hint">${plan.steps ? 'Faça na ordem: soltar, alongar, ativar e integrar.' : 'Primeiro mobilidade, depois estabilidade.'} Reavalie depois de um bloco de 4 a 6 semanas.</p></div>`
    : (s.complete && !s.pains.length && !plan.steps ? '<p class="ft-r-hint">Todos os padrões com nota 3: mantenha o treino e reavalie quando precisar.</p>' : '');

  const testsHtml = `
    <div class="ft-r-summary">
      <div class="ft-r-total"><b>${s.total ?? '—'}</b><small>/ ${FT.MAX_TOTAL}</small></div>
      <div class="ft-r-summary-text">
        <div class="ft-r-band ${band.cls}">${esc(band.label)}</div>
        ${!s.complete ? `<div class="ft-r-hint">${s.done} de ${FT.TESTS.length} testes feitos.</div>` : ''}
        ${evoLine ? `<div class="ft-r-hint">${esc(evoLine)}</div>` : ''}
        ${ctx ? `<div class="ft-r-hint">Contexto: ${esc(ctx)}</div>` : ''}
      </div>
    </div>
    <div class="ft-r-legend"><span style="background:${SCORE_COLORS[0]}"></span>0 dor <span style="background:${SCORE_COLORS[1]}"></span>1 não completa <span style="background:${SCORE_COLORS[2]}"></span>2 com compensação <span style="background:${SCORE_COLORS[3]}"></span>3 correto</div>
    <div class="ft-r-grid">${rows(FT.TESTS.map(t => testCard(t, cur, prev, esc))).map(r => `<div class="ft-r-row">${r.join('')}</div>`).join('')}</div>`;
  const labels = compLabels(current.results), now = compKeys(current.results), before = previous ? compKeys(previous.results) : new Map();
  const gone = [...before].filter(([k]) => !now.has(k)).map(([, l]) => l);
  const comps = labels.agach.length || labels.uni.length || gone.length ? `<div class="report-block"><div class="report-section-title ft-r-sub">O que apareceu no agachamento</div>
    ${labels.agach.length ? `<p class="ft-r-hint">${esc(labels.agach.join(' · '))}</p>` : ''}
    ${labels.uni.length ? `<p class="ft-r-hint">Numa perna só: ${esc(labels.uni.join(' · '))}</p>` : ''}
    ${gone.length ? `<p class="ft-r-hint">Melhorou desde ${fmtDate(previous.recorded_at)}, não apareceu mais: ${esc(gone.join(' · '))}</p>` : ''}
    ${causes(current.results).map(t => `<p class="ft-r-hint">${esc(t)}</p>`).join('')}</div>` : '';

  return `
    <div class="report-section-title print-page-break">Teste Funcional · ${fmtDate(current.recorded_at)}</div>
    ${s.done ? testsHtml : ''}
    ${plan.alerts.map(a => `<div class="ft-r-alert ${a.type}">${a.type === 'dor' ? '⚠️' : '↔'} ${esc(a.text)}</div>`).join('')}
    ${comps}
    ${plan.priorities.length ? `<div class="report-block"><div class="report-section-title ft-r-sub">O que corrigir primeiro</div>${priorities}</div>` : ''}
    ${block}
    ${current.general_note ? `<p class="report-postural-general">${esc(current.general_note)}</p>` : ''}
    <p class="ft-r-foot">Triagem de movimento em 7 padrões (nota 0 a 3, vale o pior lado). Indica o que treinar; sozinha não prevê lesão e não é diagnóstico. Base: Cook et al., 2006; Moran et al., 2017.</p>`;
}
