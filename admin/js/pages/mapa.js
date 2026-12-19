// Mapa metabólico do paciente: cruza exames, composição, meta, diário e treino
// em eixos e conexões, para conduzir a consulta. Tudo dentro do painel.
import { supabase } from '../../../app/js/supabaseClient.js';
import { fetchTarget } from '../../../app/js/lib/nutrition.js';
import { fetchLabs } from '../../../app/js/lib/labs.js';
import { fetchCheckins } from '../../../app/js/lib/checkin.js';
import { fetchDiary, fetchDiaryEnabled } from '../../../app/js/lib/diario.js';
import { fetchEntries } from '../../../app/js/lib/progress.js';
import { computeTrainingStats } from '../../../app/js/lib/loadHistory.js';
import { buildTrendChart } from '../../../app/js/lib/chart.js';
import { loadFontes } from '../lib/radarData.js';
import * as D from '../lib/consultaData.js';
import { EIXO_VIAS, VIA_BY_ID } from '../lib/viasData.js';
import { buildMap, mapNotes, statusLabel, labSeries, weightSeries, f1 } from '../lib/metabolicMap.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const br = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const dm = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };

function spark(points) {
  if (!points || points.length < 2) return '';
  const w = 74, h = 24, p = 3;
  const vs = points.map(x => x.value), min = Math.min(...vs), max = Math.max(...vs), rg = (max - min) || 1;
  const x = (i) => p + (i / (points.length - 1)) * (w - 2 * p), y = (v) => h - p - ((v - min) / rg) * (h - 2 * p);
  const pts = points.map((q, i) => `${x(i).toFixed(1)},${y(q.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return `<svg class="mm-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${x(points.length - 1).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="2.4" fill="currentColor"/></svg>`;
}

export async function renderMapa(main, clientId) {
  main.innerHTML = '<div class="admin-empty">Montando o mapa…</div>';
  let X, map;
  try {
    const [{ data: profile }, target, labs, checkins, diaryOn, diary, entries, bioRes, trainStats, fontes] = await Promise.all([
      supabase.from('profiles').select('full_name, phone, birth_date, sexo').eq('id', clientId).single(),
      fetchTarget(clientId), fetchLabs(clientId), fetchCheckins(clientId, 8), fetchDiaryEnabled(clientId), fetchDiary(clientId, 90), fetchEntries(clientId),
      supabase.from('bioimpedance_assessments').select('*').eq('client_id', clientId).order('recorded_at', { ascending: true }),
      computeTrainingStats(clientId, 12).catch(() => null),
      loadFontes().catch(() => []),
    ]);
    X = { profile: profile || {}, target, labs: labs || [], checkins, diaryOn, diary: diary || [], entries: entries || [], bio: bioRes.data || [], trainStats, fontes };
    map = buildMap(X);
  } catch (e) {
    console.error(e);
    main.innerHTML = '<div class="admin-empty">Erro ao montar o mapa.</div>';
    return;
  }
  const ui = { open: null };
  const toast = (t) => { const el = main.querySelector('#mm-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); };

  // ---------- HTML ----------
  const pill = (s) => `<span class="mm-pill s-${s}">${esc(statusLabel(s))}</span>`;

  function tileHtml(v) {
    return `<button class="mm-tile s-${v.status} ${ui.open === v.id ? 'on' : ''}" data-via="${v.id}" aria-expanded="${ui.open === v.id}">
      <span class="mm-tile-t">${esc(v.titulo)}</span>
      ${pill(v.status)}
      <span class="mm-tile-r">${v.resumo.length ? v.resumo.map(esc).join('<br>') : '<i>sem dados registrados</i>'}</span>
    </button>`;
  }

  function itemRow(i) {
    const d = i.prev != null ? Math.round((i.value - i.prev) * 100) / 100 : null;
    const st = i.nivel === 'alto' || i.nivel === 'baixo' ? (i.flag ? 'atencao' : 'ok') : i.nivel === 'ok' ? 'ok' : 'info';
    return `<div class="mm-item">
      <div class="mm-item-n"><b>${esc(i.label)}</b>${i.data ? `<small>${br(i.data)}</small>` : ''}${i.nota ? `<small>${esc(i.nota)}</small>` : ''}</div>
      <div class="mm-item-v">${esc(f1(i.value))}${i.unit ? ` <small>${esc(i.unit)}</small>` : ''}${d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${esc(f1(Math.abs(d)))}</small>` : ''}</div>
      <div class="mm-item-s">${i.nivel === 'alto' ? `<span class="mm-pill s-${i.flag ? 'atencao' : 'ok'}">acima da referência</span>` : i.nivel === 'baixo' ? `<span class="mm-pill s-${i.flag ? 'atencao' : 'ok'}">abaixo da referência</span>` : i.nivel === 'ok' ? '<span class="mm-pill s-ok">na referência</span>' : ''}${i.ref ? `<small>ref. ${esc(i.ref)}</small>` : ''}</div>
      <div class="mm-item-g s-${st}">${spark(i.serie)}</div>
    </div>`;
  }

  function detailHtml() {
    const v = map.vias.find(x => x.id === ui.open);
    if (!v) return '';
    return `<div class="admin-card mm-detail" id="mm-detail">
      <div class="mm-detail-h"><b>${esc(v.titulo)}</b>${pill(v.status)}${v.dataLabel ? `<small>dado mais recente: ${br(v.dataLabel)}</small>` : ''}</div>
      ${v.alertas.map(a => `<div class="rx-screen-item ${a.nivel}"><b>${a.nivel === 'encaminhar' ? '⛔ Encaminhar' : '⚠️ Atenção'} · ${esc(a.titulo)}</b><span>${esc(a.motivo)} → <b>${esc(a.para)}</b></span></div>`).join('')}
      ${v.itens.length ? `<div class="mm-items">${v.itens.map(itemRow).join('')}</div>` : '<div class="admin-row-sub">Nenhum dado registrado para este eixo ainda.</div>'}
      ${v.leituras.length ? `<div class="mm-reads">${v.leituras.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
      ${(EIXO_VIAS[v.id] || []).length ? `<div class="mm-miss"><b>Entender as vias:</b> ${EIXO_VIAS[v.id].map(id => `<a href="#/vias/${id}">${esc(VIA_BY_ID[id].titulo.replace(/ \(.*\)/, ''))}</a>`).join(' · ')}</div>` : ''}
      ${v.faltam.length ? `<div class="mm-miss"><b>Para completar o eixo:</b> ${v.faltam.map(esc).join(', ')}. <a href="#/cliente/${clientId}/exames">Registrar exames</a></div>` : ''}
    </div>`;
  }

  function evidHtml(temas) {
    if (!temas.length) return `<div class="mm-ev none">Sem estudo na biblioteca sobre este ponto. <a href="#/radar">Buscar no Radar</a></div>`;
    const hits = X.fontes.filter(f => temas.includes(f.tema)).sort((a, b) => (temas.indexOf(a.tema) - temas.indexOf(b.tema)) || ((a.nivel === 'alta' ? -1 : 1) - (b.nivel === 'alta' ? -1 : 1))).slice(0, 2);
    if (!hits.length) return `<div class="mm-ev none">Sem estudo na biblioteca sobre este ponto. <a href="#/radar">Buscar no Radar</a></div>`;
    return '<div class="mm-ev-h">Na biblioteca, tema relacionado (confira se vale para este caso)</div>' + hits.map(f => `<div class="mm-ev"><span class="rd-badge n-${esc(f.nivel)}">${esc(f.nivel)}</span> <small>${esc(f.autores)} ${esc(f.ano || '')}</small><div>${esc(f.frase || f.titulo)}</div></div>`).join('');
  }

  function connHtml() {
    if (!map.conexoes.length) return '<div class="admin-card"><div class="admin-row-sub">Nenhuma conexão entre eixos com os dados registrados até agora. Quanto mais exames e diário, mais cruzamentos aparecem.</div></div>';
    return map.conexoes.map(c => `<div class="admin-card mm-conn n-${c.nivel}">
      <div class="mm-conn-h"><b>${esc(c.titulo)}</b><span class="mm-pill s-${c.nivel}">${c.nivel === 'info' ? 'observação' : statusLabel(c.nivel)}</span></div>
      <ul>${c.evid.map(e => `<li>${esc(e)}</li>`).join('')}</ul>
      <div class="mm-q"><small>Para a consulta</small>${esc(c.pergunta)}</div>
      ${evidHtml(c.temas)}
    </div>`).join('');
  }

  function chartBox(title, series, unit) {
    const ch = buildTrendChart(series);
    if (!ch) return '';
    const last = series.map(s => s.points[s.points.length - 1]?.value);
    return `<div class="admin-card mm-chart"><div class="mm-chart-h"><b>${esc(title)}</b><span>${series.map((s, i) => `<i style="color:${s.color}">${esc(s.label)} ${esc(f1(last[i]))}${unit ? ' ' + unit : ''}</i>`).join(' ')}</span></div>${ch.svg}<div class="mm-chart-d"><small>${dm(ch.firstDate)}</small><small>${dm(ch.lastDate)}</small></div></div>`;
  }
  function trendsHtml() {
    const ser = (key) => X.diary.slice().reverse().map(r => ({ date: r.data, value: Number(r.respostas?.[key]) })).filter(p => p.value > 0);
    const wt = weightSeries({ bio: X.bio, entries: X.entries, diary: X.diary }).filter(p => p.date >= new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10));
    const boxes = [
      chartBox('Peso', [{ label: 'kg', color: '#ecca7e', points: wt }], ''),
      chartBox('Sono', [{ label: 'horas', color: '#7fb6d9', points: ser('sono_h') }], ''),
      chartBox('Energia e fome', [{ label: 'energia', color: '#5ccf9b', points: ser('energia') }, { label: 'fome', color: '#e3a07d', points: ser('fome') }], ''),
      chartBox('Carga semanal de treino', [{ label: 'kg', color: '#ecca7e', points: X.trainStats?.loadWeeklySeries || [] }], ''),
      ...['tg', 'ldl', 'glicemia', 'hba1c'].map(c => labSeries(X.labs, c).length >= 2 ? chartBox({ tg: 'Triglicerídeos', ldl: 'LDL', glicemia: 'Glicemia', hba1c: 'HbA1c' }[c], [{ label: c === 'hba1c' ? '%' : 'mg/dL', color: '#cfa44e', points: labSeries(X.labs, c) }], '') : ''),
    ].filter(Boolean);
    return boxes.length ? `<div class="mm-charts">${boxes.join('')}</div>` : '<div class="admin-card"><div class="admin-row-sub">Ainda não há registros suficientes para desenhar tendências (precisa de pelo menos 2 pontos).</div></div>';
  }

  function counts() {
    const c = { encaminhar: 0, atencao: 0 };
    map.vias.forEach(v => { if (c[v.status] != null) c[v.status]++; });
    map.conexoes.forEach(x => { if (x.nivel === 'encaminhar') c.encaminhar++; });
    return c;
  }

  function page() {
    const c = counts(), name = X.profile.full_name || '';
    const have = [X.labs.length && `${X.labs.length} resultados de exame`, X.diary.length && `${X.diary.length} dias de diário`, X.bio.length + X.entries.length && 'composição corporal', X.target && 'meta nutricional'].filter(Boolean);
    return `
      <div class="admin-header"><div class="admin-title">${esc(name)} · Mapa metabólico</div><a href="#/clientes" class="admin-btn">← Voltar</a></div>
      <div class="admin-card mm-top">
        <div class="mm-sum">
          <span class="mm-sum-n ${!have.length ? '' : c.encaminhar ? 's-encaminhar' : c.atencao || map.conexoes.length ? 's-atencao' : 's-ok'}">${!have.length ? 'Sem dados para montar o mapa' : c.encaminhar ? `${c.encaminhar} para encaminhar` : (c.atencao + map.conexoes.length) ? `${c.atencao} eixo(s) e ${map.conexoes.length} conexão(ões) para olhar` : 'Nada saltando aos olhos'}</span>
          <small>${have.length ? `Com base em ${have.join(', ')}.` : 'Ainda não há dados registrados para este paciente.'}</small>
          ${X.diaryOn ? '' : '<small class="mm-warn">O Diário não está ativado para este aluno: sono, fome, energia e jejum ficam de fora.</small>'}
        </div>
        <div class="cs-links">
          <button class="admin-btn primary" id="mm-send">Levar para a consulta</button>
          <button class="admin-btn" id="mm-copy">Copiar pontos</button>
          <a class="admin-btn" href="#/cliente/${clientId}/exames">Exames</a>
          <a class="admin-btn" href="#/cliente/${clientId}/nutricao">Nutrição</a>
          <a class="admin-btn" href="#/cliente/${clientId}/carnivora">Protocolo carnívora</a>
        </div>
      </div>
      <div class="mm-grid">${map.vias.map(tileHtml).join('')}</div>
      <div id="mm-detail-slot">${detailHtml()}</div>
      <div class="admin-section-title">Conexões entre os eixos</div>
      ${connHtml()}
      <div class="admin-section-title">Tendências</div>
      ${trendsHtml()}
      <div class="admin-row-sub mm-foot">O mapa organiza o que está registrado e levanta hipóteses para conversar: não é diagnóstico. A referência dos exames é sempre a do laboratório; as médias do diário usam os últimos 14 e 28 dias.</div>
      <div class="pc-toast" id="mm-toast"></div>`;
  }

  main.innerHTML = page();

  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (_) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (__) { toast('Não consegui copiar'); } ta.remove(); }
  }
  const today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

  async function sendToConsulta() {
    const text = mapNotes(map, today());
    const marker = `── Mapa metabólico (${today()}) ──`;
    try {
      const list = await D.loadConsultas(clientId);
      let draft = list.find(c => c.status === 'rascunho');
      if (draft && (draft.notas || '').includes(marker)) { toast('Os pontos de hoje já estão nas notas da consulta'); return; }
      if (!draft) draft = await D.createConsulta(clientId);
      draft.notas = draft.notas ? `${draft.notas.trimEnd()}\n\n${text}` : text;
      await D.saveConsulta(draft);
      location.hash = `#/cliente/${clientId}/consulta`;
    } catch (e) {
      console.error(e);
      if (D.isMissingConsultas(e)) toast('Falta rodar a migração 0055 (consultas)');
      else toast('Não consegui enviar para a consulta');
    }
  }

  main.addEventListener('click', (e) => {
    const t = e.target;
    const tile = t.closest('[data-via]');
    if (tile) {
      ui.open = ui.open === tile.dataset.via ? null : tile.dataset.via;
      main.querySelectorAll('.mm-tile').forEach(b => { const on = b.dataset.via === ui.open; b.classList.toggle('on', on); b.setAttribute('aria-expanded', on); });
      main.querySelector('#mm-detail-slot').innerHTML = detailHtml();
      main.querySelector('#mm-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (t.closest('#mm-send')) return sendToConsulta();
    if (t.closest('#mm-copy')) return copy(mapNotes(map, today()), 'Pontos copiados');
  });
}
