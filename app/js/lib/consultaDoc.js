// Documento completo da consulta (avaliação, rotina, exames, meta, cardápio,
// lista de compras e combinados) em A4. Recebe a fotografia `doc` montada no
// painel e o `plan` do cardápio; não lê o banco, então o painel e o app do
// aluno geram o mesmo arquivo.

import {
  DOC_CSS, DOC_FONTS, HOWTO_HTML, coverHtml, summaryHtml, mealsHtml, supplementsHtml, goalLabel, esc, n0, fmtBR,
} from './planDoc.js';
import { SUB_GROUPS } from './prescription.js';

const br = (v, d = 1) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return '—';
  return (Number.isInteger(x) ? String(x) : x.toFixed(d)).replace('.', ',');
};

const AVAL_ROWS = [
  ['peso', 'Peso', 'kg'], ['gordura', 'Gordura corporal', '%'], ['massaGorda', 'Massa gorda', 'kg'], ['massaMagra', 'Massa magra', 'kg'],
  ['musculo', 'Massa muscular esquelética', 'kg'], ['visceral', 'Gordura visceral', 'nível'], ['cintura', 'Cintura', 'cm'], ['quadril', 'Quadril', 'cm'],
];

// Alimentos que se compram por unidade: [gramas por unidade, singular, plural]
const UNITS = {
  488: [50, 'ovo', 'ovos'], 490: [50, 'ovo', 'ovos'], 53: [50, 'pão', 'pães'], 52: [25, 'fatia', 'fatias'],
  182: [90, 'unidade', 'unidades'], 222: [130, 'unidade', 'unidades'], 214: [150, 'unidade', 'unidades'],
  226: [300, 'unidade', 'unidades'], 448: [170, 'pote', 'potes'],
};

// Soma da semana (7 dias do cardápio principal), agrupada como as trocas.
export function shoppingList(plan, days = 7) {
  const sum = new Map(), free = new Set();
  plan.refeicoes.forEach(r => r.itens.forEach(i => {
    if (i.livre) { free.add(i.nome); return; }
    const cur = sum.get(i.id) || { id: i.id, nome: i.nome, g: 0 };
    cur.g += Number(i.g) || 0;
    sum.set(i.id, cur);
  }));
  const groups = new Map();
  [...sum.values()].forEach(x => {
    const total = x.g * days;
    if (!total) return;
    const u = UNITS[x.id];
    let qtd;
    if (u) { const n = Math.ceil(total / u[0]); qtd = `${n} ${n > 1 ? u[2] : u[1]}`; }
    else qtd = total >= 1000 ? `${br(Math.ceil(total / 100) / 10)} kg` : `${n0(Math.ceil(total / 10) * 10)} g`;
    const nome = x.id === 448 ? 'Proteínas do café e lanche' : SUB_GROUPS.find(g => g.ids.includes(x.id))?.nome || 'Outros';
    if (!groups.has(nome)) groups.set(nome, []);
    groups.get(nome).push({ nome: x.nome, qtd });
  });
  const order = (n) => { const i = SUB_GROUPS.findIndex(g => g.nome === n); return i < 0 ? 99 : i; };
  return { grupos: [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([nome, itens]) => ({ nome, itens })), livres: [...free] };
}

const section = (n, title, sub, body, { newPage = false } = {}) => `
<section class="sec ${newPage ? 'np' : ''}"><div class="sh"><span class="sn">${n}</span><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div></div>${body}</section>`;

function avaliacaoHtml(av) {
  const cols = av.datas;
  const rows = AVAL_ROWS.filter(([k]) => cols.some(c => c[k] != null));
  const last = cols[cols.length - 1];
  const delta = (k) => {
    const vals = cols.filter(c => c[k] != null);
    if (vals.length < 2) return '—';
    const d = Math.round((vals[vals.length - 1][k] - vals[0][k]) * 10) / 10;
    return d === 0 ? '0' : `${d > 0 ? '+' : '−'}${br(Math.abs(d))}`;
  };
  const many = cols.length > 1;
  const comp = last.massaMagra != null && last.massaGorda != null ? (() => {
    const t = last.massaMagra + last.massaGorda;
    const m = Math.round(last.massaMagra / t * 100);
    return `<div class="comp"><div class="compbar"><i style="width:${m}%"></i></div><div class="compleg"><span><b>${br(last.massaMagra)} kg</b> massa magra · ${m}%</span><span><b>${br(last.massaGorda)} kg</b> massa gorda · ${100 - m}%</span></div></div>`;
  })() : '';
  return `${comp}<div class="box"><table class="dt"><thead><tr><th>Medida</th>${cols.map(c => `<th class="r">${fmtBR(c.data)}</th>`).join('')}${many ? '<th class="r">Variação</th>' : ''}</tr></thead>
<tbody>${rows.map(([k, label, un]) => `<tr><td>${label} <small>(${un})</small></td>${cols.map((c, i) => `<td class="r ${i === cols.length - 1 ? 'now' : ''}">${c[k] == null ? '—' : br(c[k])}</td>`).join('')}${many ? `<td class="r">${delta(k)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
<p class="foot">${esc([...new Set(cols.flatMap(c => c.fontes || []))].join(' · '))}${many ? '. Variação: da primeira à última coluna.' : '. Na próxima avaliação este quadro passa a mostrar a evolução.'}</p>`;
}

function rotinaHtml(rotina) {
  return `<div class="facts">${rotina.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
}

function examesHtml(ex) {
  const temAnterior = ex.grupos.some(g => g.itens.some(i => i.anterior));
  const fora = ex.grupos.flatMap(g => g.itens).filter(i => i.nivel === 'alto' || i.nivel === 'baixo');
  return `<div class="box"><table class="dt"><thead><tr><th>Exame</th><th class="r">Resultado</th>${temAnterior ? '<th class="r">Anterior</th>' : ''}<th>Referência</th><th>Situação</th></tr></thead>
<tbody>${ex.grupos.map(g => `<tr class="grp"><td colspan="${temAnterior ? 5 : 4}">${esc(g.nome)}</td></tr>${g.itens.map(i => `<tr><td>${esc(i.nome)}<small class="sub">${fmtBR(i.data)}</small></td><td class="r now">${br(i.valor, 2)} <small>${esc(i.unidade)}</small></td>${temAnterior ? `<td class="r">${i.anterior ? br(i.anterior.valor, 2) : '—'}</td>` : ''}<td>${esc(i.ref)}</td><td><span class="pill ${esc(i.nivel)}">${esc(i.texto)}</span></td></tr>`).join('')}`).join('')}</tbody></table></div>
${ex.derivados.length ? `<div class="derived">${ex.derivados.map(d => `<div><span>${esc(d.nome)}</span><b>${br(d.valor, 1)} <small>${esc(d.unidade || '')}</small></b><em>${esc(d.nota)}</em></div>`).join('')}</div>` : ''}
<div class="howto">${fora.length ? `<b>${fora.length === 1 ? '1 resultado está' : `${fora.length} resultados estão`} fora da referência.</b> Mostre este documento ao seu médico. ` : ''}Os exames entram aqui como contexto para o plano alimentar: este relatório não é diagnóstico nem substitui a consulta médica.</div>`;
}

function metaHtml(doc, plan) {
  const c = plan.calculo;
  if (!c) return summaryHtml(plan);
  return `${summaryHtml(plan)}
<div class="why"><div><span>Gasto basal estimado</span><b>${n0(c.basal)} kcal</b><em>Fórmula de Katch-McArdle, pela sua massa magra. É uma estimativa: vale a faixa de ${n0(c.basal * 0.9)} a ${n0(c.basal * 1.1)} kcal.</em></div>
<div><span>Atividade e objetivo</span><b>${esc(c.atividade)}</b><em>Objetivo: ${esc(goalLabel(c.objetivo))}. A meta será ajustada pela sua resposta nas próximas semanas, não pela fórmula.</em></div>
<div><span>Proteína</span><b>${br(c.protKg)} g por kg</b><em>${n0(plan.meta.prot)} g por dia, divididos entre as refeições, para preservar e construir músculo.</em></div></div>`;
}

function comprasHtml(plan) {
  const l = shoppingList(plan);
  if (!l.grupos.length) return '';
  return `<div class="shop">${l.grupos.map(g => `<div><h5>${esc(g.nome)}</h5><ul>${g.itens.map(i => `<li><span class="ck"></span>${esc(i.nome)}<b>${esc(i.qtd)}</b></li>`).join('')}</ul></div>`).join('')}
${l.livres.length ? `<div><h5>À vontade</h5><ul>${l.livres.map(n => `<li><span class="ck"></span>${esc(n)}</li>`).join('')}</ul></div>` : ''}</div>
<p class="foot">Pesos do alimento já pronto. No mercado, a carne crua pesa cerca de um quarto a mais; arroz e feijão crus rendem mais que o dobro depois de cozidos.</p>`;
}

const EXTRA_CSS = `
.meal{margin-bottom:8px}.meal .mh{padding:5px 14px}.meal th{padding:4px 14px 2px}.meal td{padding:3px 14px;font-size:9.5pt}.meal td.m{width:200px;white-space:nowrap}
.meal .subs{padding:5px 14px 6px}.meal .subs ul{font-size:8.5pt;gap:1px}.meal .st{margin-bottom:1px}
.howto{margin:6px 0 10px;padding:8px 14px}
.sec{margin-top:20px}.sec.np{break-before:page;margin-top:0}
.sh{display:flex;align-items:center;gap:12px;border-bottom:2px solid var(--gold);padding-bottom:7px;margin-bottom:12px;break-after:avoid}
.sn{flex:0 0 30px;height:30px;border-radius:50%;background:var(--chumbo);color:var(--gold2);display:flex;align-items:center;justify-content:center;font-family:'Barlow Condensed';font-weight:800;font-size:13pt}
.sh h2{font-family:'Barlow Condensed';font-weight:800;text-transform:uppercase;letter-spacing:.05em;font-size:17pt;line-height:1}.sh p{font-size:9pt;color:var(--muted)}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
.tiles div{border:1px solid var(--line);border-top:3px solid var(--gold);border-radius:6px;padding:10px 12px}
.tiles span{display:block;font-size:8pt;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}
.tiles b{font-family:'Barlow Condensed';font-weight:800;font-size:22pt;line-height:1.15}.tiles b small{font-size:11pt;color:var(--muted)}
.lead{border:1px solid var(--line);border-radius:6px;padding:12px 14px;font-size:10pt;display:grid;gap:8px}
.lead span{display:block;font-family:'Barlow Condensed';font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);font-size:8.5pt}
.toc{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px;font-size:9pt;color:var(--muted)}.toc b{color:var(--ink);font-family:'Barlow Condensed';font-size:11pt;margin-right:4px}
.box{border:1px solid var(--line);border-radius:6px;overflow:hidden}
.dt th.r,.dt td.r{text-align:right;font-variant-numeric:tabular-nums}.dt td{font-size:9.5pt;padding:5px 12px}.dt th{padding:7px 12px 5px}
.dt td.now{font-weight:700}.dt small{color:var(--muted);font-weight:400}.dt small.sub{display:block;font-size:7.5pt}
.dt tr{break-inside:avoid}
.grp td{background:var(--soft);font-family:'Barlow Condensed';font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);font-size:8.5pt;break-after:avoid}
.pill{display:inline-block;font-size:8pt;font-weight:600;padding:1px 8px;border-radius:99px;border:1px solid currentColor;white-space:nowrap}
.pill.ok{color:#1f7a58}.pill.alto,.pill.baixo{color:#a35f00}.pill.sem_ref{color:var(--muted)}
.comp{margin-bottom:10px}.compbar{height:14px;border-radius:9px;background:#e4dfd4;overflow:hidden}.compbar i{display:block;height:100%;background:var(--chumbo)}
.compleg{display:flex;justify-content:space-between;font-size:9pt;color:var(--muted);margin-top:4px}.compleg b{color:var(--ink)}
.foot{font-size:8.5pt;color:var(--muted);margin-top:6px}
.facts{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.facts div{padding:7px 12px;border-bottom:1px solid #f0ede7;break-inside:avoid}.facts span{display:block;font-size:8pt;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}.facts b{font-weight:600;font-size:9.5pt;white-space:pre-line}
.derived{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.derived div{border:1px solid var(--line);border-radius:6px;padding:8px 12px;break-inside:avoid}
.derived span,.why span{display:block;font-size:8pt;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}.derived b,.why b{font-family:'Barlow Condensed';font-size:15pt}.derived em,.why em{display:block;font-style:normal;font-size:8.5pt;color:var(--muted)}
.why{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:8px}.why div{border:1px solid var(--line);border-radius:6px;padding:10px 12px}
.shop{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start}.shop>div{break-inside:avoid;border:1px solid var(--line);border-radius:6px;padding:9px 12px}
.shop h5{font-family:'Barlow Condensed';font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);font-size:9pt;margin-bottom:4px}
.shop ul{list-style:none}.shop li{display:flex;gap:8px;align-items:center;font-size:9.5pt;padding:2px 0}.shop li b{margin-left:auto;white-space:nowrap}
.ck{flex:0 0 10px;height:10px;border:1px solid #a9a49a;border-radius:2px}
.commit{counter-reset:c;list-style:none;display:grid;gap:6px;padding:0!important}.commit li{counter-increment:c;display:flex;gap:10px;font-size:10pt}
.commit li::before{content:counter(c);flex:0 0 20px;height:20px;border-radius:50%;border:1.5px solid var(--gold);color:var(--gold);display:flex;align-items:center;justify-content:center;font-family:'Barlow Condensed';font-weight:800}
@media screen and (max-width:620px){.tiles{grid-template-columns:1fr 1fr}.facts,.derived,.why,.shop{grid-template-columns:1fr}.box{overflow-x:auto}.dt td,.dt th{padding-left:6px;padding-right:6px;font-size:8.5pt}}
`;

export function consultaDocHtml(doc, plan, logoUrl) {
  const last = doc.avaliacao?.datas?.[doc.avaliacao.datas.length - 1] || {};
  const peso = last.peso ?? plan.cliente.peso;
  const gordura = last.gordura ?? plan.calculo?.gordura;
  const detalhe = `${doc.paciente.idade ? ` · ${doc.paciente.idade} anos` : ''}${plan.cliente.objetivo ? ` · objetivo: ${esc(goalLabel(plan.cliente.objetivo))}` : ''}`;
  const combinados = doc.combinados || [], orient = [...(plan.orientacoes || []), ...(doc.orientacoes || [])];

  const parts = [];
  if (doc.avaliacao?.datas?.length) parts.push(['Avaliação corporal', 'Onde você está hoje', avaliacaoHtml(doc.avaliacao)]);
  if (doc.rotina?.length) parts.push(['Sua rotina', 'O que o plano levou em conta', rotinaHtml(doc.rotina)]);
  if (doc.exames?.grupos?.length) parts.push(['Seus exames', 'Resultados mais recentes de cada exame', examesHtml(doc.exames)]);
  parts.push(['Sua meta e o porquê', 'Como os números foram definidos', metaHtml(doc, plan)]);
  parts.push(['Seu cardápio', 'Um dia modelo, com as trocas já calculadas', `${HOWTO_HTML}${mealsHtml(plan.refeicoes)}`, true]);
  if (plan.refeicoes_b?.length) parts.push(['Cardápio 2', 'Mesmas metas, outros pratos: alterne como preferir', mealsHtml(plan.refeicoes_b), true]);
  if (doc.compras !== false) { const c = comprasHtml(plan); if (c) parts.push(['Lista de compras', 'Uma semana do cardápio 1', c, true]); }
  const proximos = [
    combinados.length ? `<div class="orient" style="margin-top:0"><h4>Nossos combinados</h4><ul class="commit">${combinados.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '',
    supplementsHtml(plan.suplementos),
    orient.length ? `<div class="orient"><h4>Orientações</h4><ul>${orient.map(o => `<li>${esc(o)}</li>`).join('')}</ul></div>` : '',
    doc.evidencias?.length ? `<div class="orient"><h4>Por que isso funciona</h4><ul>${doc.evidencias.map(e => `<li>${esc(e.frase)}${e.ref ? ` <span style="color:var(--muted)">(${esc(e.ref)})</span>` : ''}</li>`).join('')}</ul></div>` : '',
  ].join('');
  if (proximos) parts.push(['Próximos passos', 'O que fazer até o retorno', proximos]);

  const retorno = doc.retorno || plan.retorno;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plano nutricional · ${esc(doc.paciente.nome)} · ${fmtBR(doc.data)}</title>
${DOC_FONTS}
<style>${DOC_CSS}${EXTRA_CSS}</style></head><body>
${coverHtml({ logoUrl, titulo: 'Plano nutricional', nome: doc.paciente.nome, detalhe, data: doc.data, nota: retorno ? `Retorno: ${fmtBR(retorno)}` : 'Válido até o retorno' })}
<div class="tiles">
<div><span>Meta do dia</span><b>${n0(plan.meta.kcal)} <small>kcal</small></b></div>
<div><span>Proteína</span><b>${n0(plan.meta.prot)} <small>g</small></b></div>
<div><span>Peso</span><b>${peso ? br(peso) : '—'} <small>kg</small></b></div>
<div><span>Gordura corporal</span><b>${gordura ? br(gordura) : '—'} <small>%</small></b></div></div>
${doc.objetivo || doc.motivo ? `<div class="lead">${doc.motivo ? `<div><span>O que te trouxe</span>${esc(doc.motivo)}</div>` : ''}${doc.objetivo ? `<div><span>Objetivo que combinamos</span>${esc(doc.objetivo)}</div>` : ''}</div>` : ''}
<div class="toc">${parts.map((p, i) => `<span><b>${i + 1}</b>${esc(p[0])}</span>`).join('')}</div>
${parts.map(([t, s, body, newPage], i) => section(i + 1, t, s, body, { newPage })).join('')}
<div class="sign"><div class="next">${retorno ? `Próximo retorno<br><b>${fmtBR(retorno)}</b>` : ''}</div><div class="line"><b>Taranttine Junior</b>${esc(plan.profissional || 'Personal Trainer · Nutrição')}</div></div>
</body></html>`;
}
