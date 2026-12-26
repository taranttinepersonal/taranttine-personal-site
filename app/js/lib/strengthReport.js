// Seção "Teste de Força" do relatório de avaliação (HTML string, sem Supabase).
import * as ST from './strength.js';

const { fmt } = ST;

// history: linhas de strength_assessments, da mais nova para a mais antiga; o relatório mostra a primeira
export function buildStrengthReport({ history, age, sexo, esc, fmtDate }) {
  const cur = history?.[0]; if (!cur) return '';
  const s = ST.summarize(cur.results, Number(cur.weight_kg) || null); if (!s.done) return '';
  const tests = cur.results.tests;
  const card = (t) => {
    if (t.pain) return `<div class="st-r-card report-block"><div class="ft-r-head"><span class="ft-r-name">${esc(t.info.label)}</span></div><div class="ft-r-note">Houve dor durante o teste. O valor não foi usado.</div></div>`;
    const prev = ST.previousOf(history, t.key, cur.recorded_at, cur.id), cmp = prev ? ST.compareTest(t.key, tests[t.key], prev.result) : null;
    const top = Math.max(...Object.values(t.sides).map(x => x.best || 0));
    const bars = Object.entries(t.sides).filter(([, x]) => x.best).map(([sd, x]) => {
      const c = cmp?.sides[sd];
      return `<div class="st-r-line"><span>${ST.SIDE_LABEL[sd]}</span><div class="st-r-track"><div style="width:${(x.best / top * 100).toFixed(1)}%;background:${ST.COLORS[sd]}"></div></div><b>${fmt(x.best)} kgf</b><small>${x.perKg ? `${fmt(x.perKg, 2)}× o peso` : ''}${c ? ` ${c.pct > 0 ? '+' : ''}${fmt(c.pct, 0)}%` : ''}</small></div>`;
    }).join('');
    const notes = [];
    if (t.asym) notes.push(t.asym.pct < 1 ? 'Lados iguais.' : `Lado ${t.asym.weak} ${fmt(t.asym.pct)}% mais fraco (${t.level.label}).`);
    if (cmp) notes.push(`Comparado com ${fmtDate(prev.date)}${cmp.sameSetup ? '' : ', com montagem diferente'}.`);
    const curve = ST.curveSvg(tests[t.key].curve, { h: 110 });
    return `<div class="st-r-card report-block"><div class="ft-r-head"><span class="ft-r-name">${esc(t.info.label)}</span></div>${bars}${notes.length ? `<div class="ft-r-note">${esc(notes.join(' '))}</div>` : ''}${curve ? `<div class="st-r-curve">${curve}</div><div class="ft-r-note">Força ao longo do tempo na melhor tentativa.</div>` : ''}</div>`;
  };
  const compared = s.list.some(t => !t.pain && ST.previousOf(history, t.key, cur.recorded_at, cur.id));
  const grip = ST.gripAlert({ results: cur.results, age, sexo });
  return `
    <div class="report-section-title">Teste de Força · ${fmtDate(cur.recorded_at)}</div>
    ${s.list.map(card).join('')}
    ${s.ratios ? `<p class="report-postural-general">Posterior de coxa em relação ao quadríceps: ${['l', 'r'].filter(x => s.ratios[x]).map(x => `${ST.SIDE_LABEL[x].toLowerCase()} ${fmt(s.ratios[x], 0)}%`).join(' · ')}.</p>` : ''}
    ${grip ? `<div class="ft-r-alert">${esc(grip)}</div>` : ''}
    ${cur.results.contexto ? `<p class="report-postural-general">Contexto: ${esc(cur.results.contexto)}</p>` : ''}
    ${cur.general_note ? `<p class="report-postural-general">${esc(cur.general_note)}</p>` : ''}
    <p class="ft-r-foot">Força máxima com o membro parado, melhor de até ${ST.MAX_ATTEMPTS} tentativas.${compared ? ` Mudança menor que ${ST.CHANGE_LIMIT}% pode ser só variação da medida.` : ''} Serve para acompanhar a sua evolução: não prevê lesão e não é diagnóstico.</p>`;
}
