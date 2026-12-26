import { supabase } from '../../../app/js/supabaseClient.js';
import { LABS, fetchLabs, latestByCode, statusOf, refText, computeDerived } from '../../../app/js/lib/labs.js';
import { sumSkinfolds, calcBodyFat } from '../../../app/js/lib/skinfold.js';
import { classificar, FORCA_EXERCICIOS, scoreForcaRelativa } from '../../../app/js/lib/trainingLevel.js';
import { MEASUREMENT_FIELDS } from '../../../app/js/lib/progress.js';
import { buildTrendChart, buildRadarChart } from '../../../app/js/lib/chart.js';
import { renderAnnotatedDataUrl, describeMetrics } from '../../../app/js/lib/posture.js';
import { fetchTarget } from '../../../app/js/lib/nutrition.js';
import { fetchDailyHistory, summarizeHistory } from '../../../app/js/lib/nutritionHistory.js';
import { QUESTIONS as CK_QUESTIONS, fetchCheckins } from '../../../app/js/lib/checkin.js';
import { comparability } from '../../../app/js/lib/assessmentPrep.js';
import { buildPlan } from '../../../app/js/lib/functionalTest.js';
import { buildFunctionalReport } from '../../../app/js/lib/functionalReport.js';
import { buildStrengthReport } from '../../../app/js/lib/strengthReport.js';

const BIOIMPEDANCE_FIELDS = [
  { key: 'peso', label: 'Peso', unit: 'kg' },
  { key: 'percentual_gordura', label: '% Gordura', unit: '%' },
  { key: 'massa_muscular_esqueletica', label: 'Massa Muscular Esquelética', unit: 'kg' },
  { key: 'massa_gordura', label: 'Massa de Gordura', unit: 'kg' },
  { key: 'gordura_visceral', label: 'Gordura Visceral', unit: '' },
  { key: 'relacao_cintura_quadril', label: 'Relação Cintura-Quadril', unit: '' },
];

const POSTURAL_CHECKLIST = [
  { key: 'cabeca', label: 'Cabeça' },
  { key: 'ombros', label: 'Ombros' },
  { key: 'escapulas', label: 'Escápulas' },
  { key: 'coluna', label: 'Coluna' },
  { key: 'quadril', label: 'Quadril' },
  { key: 'joelhos', label: 'Joelhos' },
  { key: 'pes', label: 'Pés' },
];

const CHART_COLORS = ['#00b894', '#6c5ce7', '#e17055', '#0984e3', '#fdcb6e', '#d63384'];

function seriesFrom(entries, key) {
  return (entries || [])
    .filter(e => e[key] != null)
    .map(e => ({ date: e.recorded_at, value: Number(e[key]) }))
    .reverse();
}

const POSTURAL_ANGLES = [
  { key: 'lateral_direita', column: 'foto_lateral_direita', label: 'Lateral Direita' },
  { key: 'lateral_esquerda', column: 'foto_lateral_esquerda', label: 'Lateral Esquerda' },
  { key: 'posterior', column: 'foto_posterior', label: 'Posterior' },
  { key: 'anterior', column: 'foto_anterior', label: 'Anterior' },
];

export async function renderReport(main, clientId) {
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;

  const [{ data: profile }, { data: entries }, { data: photos }, { data: postural }, { data: skinfolds }, { data: bioimpedances }, { data: levels }, { data: anamneses }, { data: savedReports }] = await Promise.all([
    supabase.from('profiles').select('full_name, birth_date, sexo').eq('id', clientId).single(),
    supabase.from('progress_entries').select('id, recorded_at, weight_kg, body_fat_pct, measurements')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }),
    supabase.from('progress_photos').select('id, storage_path, recorded_at')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(6),
    supabase.from('postural_assessments').select('recorded_at, notes, general_note, analysis, foto_anterior, foto_posterior, foto_lateral_direita, foto_lateral_esquerda')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(1),
    supabase.from('skinfold_assessments').select('*')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }),
    supabase.from('bioimpedance_assessments').select('*')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }),
    supabase.from('training_level_assessments').select('*')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }),
    supabase.from('anamneses').select('recorded_at, respostas')
      .eq('client_id', clientId).order('recorded_at', { ascending: false }).limit(1),
    supabase.from('assessment_reports').select('id, recorded_at, storage_path, created_at')
      .eq('client_id', clientId).order('created_at', { ascending: false }),
  ]);

  // Nutrição: busca à parte e tolerante a erro, para o relatório de treino
  // continuar saindo para quem não tem consultoria nutricional.
  const [nutriTarget, nutriDaily, nutriCheckins, { data: nutriPlanRow }] = await Promise.all([
    fetchTarget(clientId).catch(() => null),
    fetchDailyHistory(clientId, 30).catch(() => []),
    fetchCheckins(clientId, 8).catch(() => []),
    supabase.from('nutrition_plans').select('plan, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const labRows = await fetchLabs(clientId).catch(() => null) || [];

  // Teste funcional: busca à parte e tolerante (se a migração 0049 não rodou, a seção só não aparece)
  const { data: functionalRows } = await supabase.from('functional_assessments').select('*')
    .eq('client_id', clientId).order('recorded_at', { ascending: false }).order('created_at', { ascending: false }).limit(2);
  const functionalCurrent = functionalRows?.[0] || null;
  let functionalNames = {};
  if (functionalCurrent) {
    const ids = [...new Set(buildPlan(functionalCurrent.results).block.map(e => e.id))];
    if (ids.length) {
      const { data: exRows } = await supabase.from('exercises').select('id, name').in('id', ids);
      functionalNames = Object.fromEntries((exRows || []).map(r => [r.id, r.name]));
    }
  }
  const functionalHtml = buildFunctionalReport({ current: functionalCurrent, previous: functionalRows?.[1] || null, names: functionalNames, esc: escapeHtml, fmtDate: formatDate });

  // Teste de força: mesma tolerância (sem a migração 0060, a seção só não aparece)
  const { data: strengthRows } = await supabase.from('strength_assessments').select('*')
    .eq('client_id', clientId).order('recorded_at', { ascending: false }).order('created_at', { ascending: false });
  const strengthHtml = buildStrengthReport({ history: strengthRows || [], age: calcAge(profile?.birth_date), sexo: profile?.sexo, esc: escapeHtml, fmtDate: formatDate });

  const photosWithUrls = await Promise.all((photos || []).map(async (p) => {
    const { data: signed } = await supabase.storage.from('progress-photos').createSignedUrl(p.storage_path, 3600);
    return { ...p, url: signed?.signedUrl || null };
  }));

  const latest = entries?.[0] || null;
  const previous = entries?.[1] || null;
  const posturalLatest = postural?.[0] || null;
  const age = calcAge(profile?.birth_date);

  const skinfoldCurrent = skinfolds?.[0] ? { ...skinfolds[0], sum: sumSkinfolds(skinfolds[0]) } : null;
  const skinfoldPrevious = skinfolds?.[1] ? { ...skinfolds[1], sum: sumSkinfolds(skinfolds[1]) } : null;
  const skinfoldResultCurrent = skinfoldCurrent ? calcBodyFat({ sexo: skinfoldCurrent.sexo, age, sum: skinfoldCurrent.sum }) : null;
  const skinfoldResultPrevious = skinfoldPrevious ? calcBodyFat({ sexo: skinfoldPrevious.sexo, age, sum: skinfoldPrevious.sum }) : null;

  const bioCurrent = bioimpedances?.[0] || null;
  const bioPrevious = bioimpedances?.[1] || null;

  const levelCurrent = levels?.[0] || null;
  const levelPrevious = levels?.[1] || null;
  const levelClassCurrent = levelCurrent ? classificar(levelCurrent.score_final) : null;
  const levelForcaAxes = levelCurrent?.forca ? FORCA_EXERCICIOS
    .filter(ex => levelCurrent.forca[ex.key])
    .map(ex => {
      const { carga, reps, peso_corporal } = levelCurrent.forca[ex.key];
      const result = scoreForcaRelativa({ exercicio: ex.key, sexo: profile?.sexo, cargaKg: carga, reps, pesoCorporalKg: peso_corporal });
      return result ? { label: ex.label, value: result.score } : null;
    })
    .filter(Boolean) : [];

  const anamneseLatest = anamneses?.[0] || null;

  // séries de evolução (ordem cronológica ascendente) pros gráficos de comparação
  const weightSeries = seriesFrom(entries, 'weight_kg');
  const bodyFatSeries = seriesFrom(entries, 'body_fat_pct');
  const measurementSeries = MEASUREMENT_FIELDS.map((f, i) => ({
    label: f.label,
    color: CHART_COLORS[i % CHART_COLORS.length],
    points: (entries || [])
      .filter(e => e.measurements?.[f.key] != null)
      .map(e => ({ date: e.recorded_at, value: Number(e.measurements[f.key]) }))
      .reverse(),
  }));
  const skinfoldSumSeries = (skinfolds || [])
    .map(s => ({ date: s.recorded_at, value: sumSkinfolds(s) }))
    .reverse();
  const skinfoldFatSeries = (skinfolds || [])
    .map(s => {
      const result = calcBodyFat({ sexo: s.sexo, age, sum: sumSkinfolds(s) });
      return result ? { date: s.recorded_at, value: result.bodyFatPct } : null;
    })
    .filter(Boolean)
    .reverse();
  const bioSeries = BIOIMPEDANCE_FIELDS.map(f => ({
    field: f,
    points: (bioimpedances || [])
      .filter(b => b[f.key] != null)
      .map(b => ({ date: b.recorded_at, value: Number(b[f.key]) }))
      .reverse(),
  }));
  const hasComposition = latest?.weight_kg != null || latest?.body_fat_pct != null
    || weightSeries.length >= 2 || bodyFatSeries.length >= 2;
  const hasMeasurements = MEASUREMENT_FIELDS.some(f => latest?.measurements?.[f.key] != null)
    || measurementSeries.some(s => s.points.length >= 2);
  const levelScoreSeries = (levels || [])
    .filter(l => l.score_final != null)
    .map(l => ({ date: l.recorded_at, value: Number(l.score_final) }))
    .reverse();

  const posturalPhotosWithUrls = posturalLatest ? await Promise.all(
    POSTURAL_ANGLES.map(async (a) => {
      const path = posturalLatest[a.column];
      if (!path) return { ...a, url: null };
      const { data: signed } = await supabase.storage.from('progress-photos').createSignedUrl(path, 3600);
      return { ...a, url: signed?.signedUrl || null };
    }),
  ) : [];

  const posturalPhotoHtml = (p) => `
    <div class="postural-grid-photo">
      ${p.url ? `
        <div class="postural-grid-photo-frame" data-view="${p.key}" ${posturalLatest.analysis?.[p.key] ? `style="aspect-ratio:${posturalLatest.analysis[p.key].w}/${posturalLatest.analysis[p.key].h};"` : ''}>
          <img src="${p.url}" alt="${p.label}">
          ${posturalLatest.analysis?.[p.key] ? '' : '<div class="postural-grid-overlay"></div>'}
        </div>
      ` : `<div class="postural-grid-photo-frame empty"></div>`}
      <div class="postural-grid-photo-label">${p.label}</div>
    </div>
  `;

  // data do cabeçalho: a avaliação mais recente que entra no relatório
  const reportDate = [latest, skinfoldCurrent, bioCurrent, posturalLatest, levelCurrent, functionalCurrent, strengthRows?.[0]]
    .map(x => x?.recorded_at).filter(Boolean).sort().pop() || new Date().toISOString().slice(0, 10);

  main.innerHTML = `
    <div class="admin-header no-print">
      <div class="admin-title">${escapeHtml(profile?.full_name || '')} · Relatório de Avaliação</div>
      <div style="display:flex;gap:8px;">
        <a href="#/clientes" class="admin-btn">← Voltar</a>
        <a href="#/cliente/${clientId}/cargas" class="admin-btn">🏋 Treinos e cargas</a>
        <button class="admin-btn" id="report-print">🖨️ Imprimir</button>
        <button class="admin-btn primary" id="report-save-pdf">💾 Gerar e Salvar PDF</button>
      </div>
    </div>
    <div class="admin-msg no-print" id="report-save-msg"></div>

    <div class="report-doc">
      <div class="report-header">
        <img src="/app/icons/icon-192.png" class="report-logo" alt="Taranttine Personal">
        <div class="report-brand">TARANTTINE PERSONAL</div>
        <div class="report-brand-sub">Relatório de Avaliação Física</div>
      </div>

      <div class="report-client-row">
        <div><span class="report-label">Cliente</span><span class="report-value">${escapeHtml(profile?.full_name || '—')}</span></div>
        <div><span class="report-label">Idade</span><span class="report-value">${age != null ? age + ' anos' : '—'}</span></div>
        <div><span class="report-label">Data</span><span class="report-value">${formatDate(reportDate)}</span></div>
      </div>

      ${anamneseLatest?.respostas?.['Objetivo principal'] ? `
        <p class="report-postural-general" style="margin:-4px 0 16px;">🎯 Objetivo: ${escapeHtml(anamneseLatest.respostas['Objetivo principal'])}</p>
      ` : ''}

      ${hasComposition ? `
      <div class="report-block"><div class="report-section-title">Composição Corporal</div>
      <div class="report-bars">
        ${renderDeltaBar('Peso', latest?.weight_kg, previous?.weight_kg, 'kg')}
        ${renderDeltaBar('% Gordura', latest?.body_fat_pct, previous?.body_fat_pct, '%')}
      </div></div>
      ${renderMultiTrendChart([{ label: 'Peso', color: CHART_COLORS[0], points: weightSeries }], 'kg', 'Evolução — Peso')}
      ${renderMultiTrendChart([{ label: '% Gordura', color: CHART_COLORS[1], points: bodyFatSeries }], '%', 'Evolução — % Gordura')}
      ` : ''}

      ${hasMeasurements ? `
      <div class="report-block"><div class="report-section-title">Medidas</div>
      <div class="report-bars">
        ${MEASUREMENT_FIELDS.map(f => renderDeltaBar(
          f.label, latest?.measurements?.[f.key], previous?.measurements?.[f.key], '',
        )).join('')}
      </div></div>
      ${renderMultiTrendChart(measurementSeries, 'cm', 'Evolução — Medidas')}
      ` : ''}

      ${skinfoldResultCurrent ? `
        <div class="report-block"><div class="report-section-title">Composição Corporal — Dobras Cutâneas (Pollock 7 pontos)</div>
        <div class="report-bars">
          ${renderDeltaBar('Soma das dobras', skinfoldCurrent.sum, skinfoldPrevious?.sum, 'mm')}
          ${renderDeltaBar('% Gordura (dobras)', skinfoldResultCurrent.bodyFatPct, skinfoldResultPrevious?.bodyFatPct, '%')}
        </div>
        ${skinfoldCurrent.general_note ? `<p class="report-postural-general">${escapeHtml(skinfoldCurrent.general_note)}</p>` : ''}</div>
      ${renderMultiTrendChart([{ label: 'Soma das dobras', color: CHART_COLORS[2], points: skinfoldSumSeries }], 'mm', 'Evolução — Soma das Dobras')}
        ${renderMultiTrendChart([{ label: '% Gordura (dobras)', color: CHART_COLORS[3], points: skinfoldFatSeries }], '%', 'Evolução — % Gordura (dobras)')}
      ` : ''}

      ${bioCurrent ? `
        <div class="report-block"><div class="report-section-title">Composição Corporal — Bioimpedância</div>
        <div class="report-bars">
          ${BIOIMPEDANCE_FIELDS.map(f => renderDeltaBar(f.label, bioCurrent[f.key], bioPrevious?.[f.key], f.unit)).join('')}
        </div>
        ${bioCurrent.general_note ? `<p class="report-postural-general">${escapeHtml(bioCurrent.general_note)}</p>` : ''}
        ${bioPrevious ? (() => {
          const c = comparability(bioCurrent.condicoes, bioPrevious.condicoes);
          if (c.ok === null) return '';
          return `<p class="report-postural-general">${c.ok ? '✅ As duas últimas medidas foram feitas com o mesmo preparo: a comparação é confiável.' : `⚠️ Compare com cuidado: ${escapeHtml(c.reasons.join(', '))}.`} A bioimpedância varia 1 a 2 pontos de % de gordura entre medidas; o que vale é a tendência.</p>`;
        })() : ''}</div>
      ${bioSeries.map((s, i) => renderMultiTrendChart(
          [{ label: s.field.label, color: CHART_COLORS[i % CHART_COLORS.length], points: s.points }],
          s.field.unit, `Evolução — ${s.field.label}`,
        )).join('')}
      ` : ''}

      ${renderNutritionSection(nutriPlanRow?.plan, nutriTarget, nutriDaily, nutriCheckins)}
      ${renderLabsSection(labRows, { idade: profile?.birth_date ? calcAge(profile.birth_date) : null, sexo: profile?.sexo })}

      ${photosWithUrls.length ? `
        <div class="report-section-title">Fotos</div>
        <div class="report-photos">
          ${photosWithUrls.map(p => `
            <div class="report-photo">
              ${p.url ? `<img src="${p.url}" alt="Foto">` : ''}
              <div class="report-photo-date">${formatDate(p.recorded_at)}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div class="report-section-title ${posturalLatest?.analysis ? 'print-page-break' : ''}">Avaliação Postural</div>
      ${posturalLatest ? `
        ${posturalPhotosWithUrls.some(p => p.url) ? `
          <div class="postural-grid-photos ${posturalLatest.analysis ? 'tall' : ''}">
            ${[0, 2].map(i => `
              <div class="postural-grid-row">
                ${posturalPhotosWithUrls.slice(i, i + 2).map(posturalPhotoHtml).join('')}
              </div>
            `).join('')}
          </div>
        ` : ''}
        <div class="report-postural">
          ${POSTURAL_CHECKLIST.filter(item => posturalLatest.notes?.[item.key]).map(item => `
            <div class="report-postural-row"><b>${item.label}</b><span>${escapeHtml(posturalLatest.notes[item.key])}</span></div>
          `).join('') || '<p class="report-empty">Sem itens registrados.</p>'}
          ${posturalLatest.general_note ? `<p class="report-postural-general">${escapeHtml(posturalLatest.general_note)}</p>` : ''}
          ${posturalLatest.analysis ? `
            <div class="report-section-title" style="font-size:12px;margin:16px 0 6px;">Medições por visão computacional</div>
            ${POSTURAL_ANGLES.filter(a => posturalLatest.analysis[a.key]).map(a => `
              <div class="report-postural-row"><b>${a.label}</b><span>${describeMetrics(a.key, posturalLatest.analysis[a.key].metrics).map(escapeHtml).join(' · ')}</span></div>
            `).join('')}
            <p class="report-postural-general">Ângulos estimados a partir de fotografia (2D); servem de apoio e foram revisados pelo avaliador.</p>
          ` : ''}
          <div class="report-postural-date">Avaliado em ${formatDate(posturalLatest.recorded_at)}</div>
        </div>
      ` : `<p class="report-empty">Nenhuma avaliação postural registrada ainda.</p>`}

      ${levelCurrent ? `
        <div class="report-block"><div class="report-section-title">Nível de Treinamento</div>
        <div class="report-bars">
          <div class="report-bar-item">
            <div class="report-bar-label">
              <span>Classificação</span>
              <span class="report-bar-value">${levelClassCurrent?.label || '—'}</span>
            </div>
          </div>
          ${renderDeltaBar('Score', levelCurrent.score_final, levelPrevious?.score_final, '')}
        </div></div>
      ${(() => {
          const radar = buildRadarChart(levelForcaAxes);
          return radar ? `
            <div class="report-section-title" style="font-size:12px;margin:14px 0 4px;">Perfil de Força Relativa</div>
            ${radar.svg}
          ` : '';
        })()}
        ${renderMultiTrendChart([{ label: 'Score', color: CHART_COLORS[4], points: levelScoreSeries }], '', 'Evolução — Nível de Treinamento')}
        ${levelCurrent.general_note ? `<p class="report-postural-general">${escapeHtml(levelCurrent.general_note)}</p>` : ''}
      ` : ''}

      ${functionalHtml}

      ${strengthHtml}

      <div class="report-footer">Taranttine Personal · taranttinepersonal.netlify.app</div>
    </div>

    <div class="no-print">
      <div class="admin-section-title">Documentos Salvos</div>
      ${savedReports && savedReports.length ? `
        <div class="admin-card" id="saved-reports-list">
          ${savedReports.map(r => `
            <div class="admin-row" data-report-id="${r.id}">
              <div>
                <div class="admin-row-name">${formatDate(r.recorded_at)}</div>
                <div class="admin-row-sub">Gerado em ${new Date(r.created_at).toLocaleString('pt-BR')}</div>
              </div>
              <div class="admin-row-actions">
                <a href="#" class="admin-btn saved-report-open" data-path="${r.storage_path}">Abrir</a>
              </div>
            </div>
          `).join('')}
        </div>
      ` : `<div class="admin-empty">Nenhum PDF salvo ainda. Gere um acima depois de concluir a avaliação.</div>`}
    </div>
  `;

  const annotationsReady = annotatePosturalPhotos(main, posturalPhotosWithUrls, posturalLatest?.analysis);

  document.getElementById('report-print').addEventListener('click', () => window.print());

  main.querySelectorAll('.saved-report-open').forEach(link => {
    link.addEventListener('click', async (e) => {
      e.preventDefault();
      const { data: signed } = await supabase.storage.from('assessment-reports').createSignedUrl(link.dataset.path, 3600);
      if (signed?.signedUrl) window.open(signed.signedUrl, '_blank');
    });
  });

  document.getElementById('report-save-pdf').addEventListener('click', async () => {
    const btn = document.getElementById('report-save-pdf');
    const msg = document.getElementById('report-save-msg');
    btn.disabled = true;
    msg.classList.remove('error');
    msg.textContent = 'Gerando PDF...';
    try {
      const { jsPDF } = await import('https://esm.sh/jspdf@2.5.2');
      const html2canvas = (await import('https://esm.sh/html2canvas@1.4.1')).default;

      await annotationsReady;
      const el = main.querySelector('.report-doc');
      el.classList.add('pdf-export');
      const restoreImages = await inlineImagesAsDataUrls(el);
      const SCALE = 2;
      let canvas;
      let domBreakpoints;
      try {
        domBreakpoints = collectSafeBreakpoints(el);
        canvas = await html2canvas(el, { scale: SCALE, backgroundColor: '#ffffff', useCORS: true });
      } finally {
        el.classList.remove('pdf-export');
        restoreImages();
      }

      const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const ptPerCanvasPx = imgWidth / canvas.width;
      const pageHeightCanvasPx = pageHeight / ptPerCanvasPx;
      const canvasBreakpoints = domBreakpoints.map(y => y * SCALE);

      let cursor = 0;
      let firstPage = true;
      while (cursor < canvas.height - 1) {
        const idealEnd = cursor + pageHeightCanvasPx;
        let end = null;
        for (const bp of canvasBreakpoints) {
          if (bp > cursor && bp <= idealEnd) end = bp;
        }
        if (end === null) end = Math.min(idealEnd, canvas.height);

        const sliceHeightCanvasPx = end - cursor;
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightCanvasPx;
        sliceCanvas.getContext('2d').drawImage(
          canvas, 0, cursor, canvas.width, sliceHeightCanvasPx, 0, 0, canvas.width, sliceHeightCanvasPx,
        );
        const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.92);

        if (!firstPage) pdf.addPage();
        pdf.addImage(sliceData, 'JPEG', 0, 0, imgWidth, sliceHeightCanvasPx * ptPerCanvasPx);
        firstPage = false;
        cursor = end;
      }

      const blob = pdf.output('blob');
      const dateStr = (latest?.recorded_at) || new Date().toISOString().slice(0, 10);
      const path = `${clientId}/${dateStr}-${Date.now()}.pdf`;

      const { error: uploadError } = await supabase.storage.from('assessment-reports').upload(path, blob, { contentType: 'application/pdf' });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase.from('assessment_reports').insert([{
        client_id: clientId,
        recorded_at: dateStr,
        storage_path: path,
      }]);
      if (insertError) throw insertError;

      msg.textContent = '✅ PDF salvo no histórico do cliente!';
      setTimeout(() => renderReport(main, clientId), 900);
    } catch (err) {
      msg.textContent = 'Erro ao gerar/salvar PDF: ' + err.message;
      msg.classList.add('error');
      btn.disabled = false;
    }
  });
}

// Seção Nutrição e hábitos: plano atual, aderência dos últimos 30 dias e
// resumo dos check-ins. Some sozinha se o aluno não tem nada disso.
function renderNutritionSection(plan, target, daily, checkins) {
  const summary = daily?.length ? summarizeHistory(daily, target) : null;
  const hasLogs = summary && summary.completeDays > 0;
  if (!plan && !hasLogs && !checkins?.length) return '';
  const Q = Object.fromEntries(CK_QUESTIONS.map(q => [q.key, q]));
  const avg = key => {
    const vals = (checkins || []).map(c => Number(c.respostas?.[key])).filter(v => v > 0);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const scaleText = (key) => {
    const v = avg(key);
    return v == null ? '—' : `${Q[key].options[Math.round(v) - 1]} <small>(${v.toFixed(1).replace('.', ',')}/5)</small>`;
  };
  const row = (label, value) => `<div class="report-bar-item"><div class="report-bar-label"><span>${label}</span><span class="report-bar-value">${value}</span></div></div>`;
  const pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : '—');
  const sonoH = avg('sono_h');
  return `
    <div class="report-section-title">Nutrição e Hábitos</div>
    ${plan ? `
      <div class="report-bars">
        ${row('Plano alimentar atual', `entregue em ${formatDate(plan.entregue_em)}`)}
        ${row('Meta do plano', `${Math.round(plan.meta?.kcal || 0).toLocaleString('pt-BR')} kcal · P ${Math.round(plan.meta?.prot || 0)} g · C ${Math.round(plan.meta?.carb || 0)} g · G ${Math.round(plan.meta?.gord || 0)} g`)}
        ${plan.suplementos?.length ? row('Suplementação', escapeHtml(plan.suplementos.map(x => x.nome).join(', '))) : ''}
      </div>` : ''}
    ${hasLogs ? `
      <div class="report-section-title" style="font-size:12px;margin:14px 0 8px;">Aderência · últimos 30 dias</div>
      <div class="report-bars">
        ${row('Dias registrados por completo', `${summary.completeDays} de ${summary.totalDays}`)}
        ${summary.avgCalories != null ? row('Média de calorias', `${summary.avgCalories.toLocaleString('pt-BR')} kcal${target?.calories ? ` <small>(meta ${target.calories.toLocaleString('pt-BR')})</small>` : ''}`) : ''}
        ${summary.daysInRange != null ? row('Dias dentro da meta (±10%)', pct(summary.daysInRange, summary.completeDays)) : ''}
        ${summary.daysProteinHit != null ? row('Dias com a proteína batida', pct(summary.daysProteinHit, summary.completeDays)) : ''}
      </div>
      <p class="report-postural-general">Só entram na média os dias com pelo menos 3 refeições registradas.</p>` : ''}
    ${checkins?.length ? `
      <div class="report-section-title" style="font-size:12px;margin:14px 0 8px;">Check-ins semanais · ${checkins.length} semana(s)</div>
      <div class="report-bars">
        ${row('Seguiu o plano', scaleText('adesao'))}
        ${row('Fome', scaleText('fome'))}
        ${row('Sono', `${sonoH != null ? `${sonoH.toFixed(1).replace('.', ',')} h/noite · ` : ''}${scaleText('sono_q')}`)}
        ${row('Energia nos treinos', scaleText('energia'))}
      </div>` : ''}
  `;
}

function renderLabsSection(rows, ctx) {
  if (!rows.length) return '';
  const latest = latestByCode(rows);
  const derived = computeDerived(latest, ctx).filter(d => d.valor != null && ['homa', 'tfg', 'nao_hdl'].includes(d.code));
  const n = v => String(Number(v)).replace('.', ',');
  const lines = LABS.filter(l => latest[l.code]).map(l => {
    const r = latest[l.code], prev = rows.find(x => x.analito === l.code && x.id !== r.id), st = statusOf(r);
    const color = st.nivel === 'ok' ? '#3fb28a' : st.nivel === 'sem_ref' ? 'var(--report-muted)' : '#e0a040';
    return `<tr><td>${escapeHtml(l.nome)}</td><td>${prev ? `${n(prev.valor)} <small>(${formatDate(prev.data)})</small>` : '—'}</td><td><b>${n(r.valor)}</b> <small>${escapeHtml(r.unidade || l.unidade)} · ${formatDate(r.data)}</small></td><td>${refText(r)}</td><td style="color:${color}">${st.texto}</td></tr>`;
  }).join('');
  return `
    <div class="report-section-title">Exames laboratoriais</div>
    <table class="report-labs"><thead><tr><th>Exame</th><th>Anterior</th><th>Atual</th><th>Referência</th><th>Situação</th></tr></thead><tbody>${lines}</tbody></table>
    ${derived.length ? `<div class="report-bars" style="margin-top:10px;">${derived.map(d => `<div class="report-bar-item"><div class="report-bar-label"><span>${escapeHtml(d.nome)}</span><span class="report-bar-value">${n(d.valor)}${d.unidade ? ` <small>${escapeHtml(d.unidade)}</small>` : ''}</span></div></div>`).join('')}</div>` : ''}
    <p class="report-postural-general">Referência do laboratório de cada exame; glicemia e HbA1c pelas faixas da ADA. Leitura de acompanhamento, não é diagnóstico: valores alterados são avaliados junto com o médico.</p>`;
}

function renderDeltaBar(label, current, previous, unit) {
  if (current == null) return '';
  const hasPrevious = previous != null && previous !== current;
  const delta = hasPrevious ? (current - previous) : null;
  const deltaText = delta != null ? `${delta > 0 ? '+' : ''}${round1(delta)}${unit}` : '';
  const maxVal = Math.max(current, previous || 0) || 1;

  return `
    <div class="report-bar-item">
      <div class="report-bar-label">
        <span>${label}</span>
        <span class="report-bar-value">${round1(current)}${unit}${deltaText ? ` <small>(${deltaText})</small>` : ''}</span>
      </div>
      ${hasPrevious ? `
        <div class="report-bar-track">
          <div class="report-bar-fill prev" style="width:${(previous / maxVal) * 100}%"></div>
        </div>
      ` : ''}
      <div class="report-bar-track">
        <div class="report-bar-fill current" style="width:${(current / maxVal) * 100}%"></div>
      </div>
    </div>
  `;
}

// Gráfico de evolução genérico — recebe uma ou mais séries {label, color, points:
// [{date, value}]} já em ordem cronológica ascendente. Séries com menos de 2
// pontos são ignoradas; se nenhuma sobrar, não renderiza nada (sem histórico
// suficiente ainda pra comparar).
function renderMultiTrendChart(seriesList, unit, title) {
  const chart = buildTrendChart(seriesList);
  if (!chart) return '';

  const legend = chart.legend ? `
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;">
      ${chart.legend.map(s => `
        <span style="font-size:10px;color:var(--report-muted);display:inline-flex;align-items:center;gap:4px;">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};"></span>${escapeHtml(s.label)}
        </span>
      `).join('')}
    </div>
  ` : '';

  return `
    <div class="report-section-title" style="font-size:12px;margin:14px 0 8px;">${title}</div>
    <div class="report-chart">
      ${chart.svg}
      <div class="report-chart-dates">
        <span>${formatDate(chart.firstDate)}</span>
        <span>${formatDate(chart.lastDate)}</span>
      </div>
      ${legend}
    </div>
  `;
}

// html2canvas costuma renderizar imagens de outra origem (fotos assinadas do
// Supabase Storage) como um quadro preto/vazio mesmo com useCORS — baixamos e
// convertemos pra data URL antes de capturar, o que elimina o problema de vez.
async function inlineImagesAsDataUrls(root) {
  const imgs = Array.from(root.querySelectorAll('img'));
  const originals = imgs.map(img => img.src);
  await Promise.all(imgs.map(async (img) => {
    if (!img.src) return;
    try {
      const res = await fetch(img.src);
      const blob = await res.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      img.src = dataUrl;
      await img.decode().catch(() => {});
    } catch {
      // se a imagem não puder ser baixada, mantém o src original
    }
  }));
  return () => {
    imgs.forEach((img, i) => { img.src = originals[i]; });
  };
}

// Pontos seguros pra cortar página no PDF: topo de cada bloco/foto dentro do
// relatório, pra quebra de página nunca cair no meio de uma foto ou linha.
function collectSafeBreakpoints(root) {
  const rootTop = root.getBoundingClientRect().top;
  const selector = [
    '.report-header', '.report-client-row', '.report-section-title',
    '.report-bar-item', '.report-photo', '.postural-grid-photo', '.report-block', '.ft-r-summary', '.ft-r-row', '.ft-r-alert', '.ft-r-prio', '.ft-r-table tr', '.ft-r-foot',
    '.report-chart', '.report-postural-row', '.report-postural-general',
    '.report-postural-date', '.report-footer',
  ].join(', ');
  const ys = new Set([0, root.scrollHeight]);
  root.querySelectorAll(selector).forEach((node) => {
    ys.add(node.getBoundingClientRect().top - rootTop);
  });
  // título de seção nunca fica sozinho no fim da página: tira os pontos de
  // corte logo abaixo dele (o título vai junto com o primeiro bloco)
  root.querySelectorAll('.report-section-title').forEach((title) => {
    const r = title.getBoundingClientRect();
    const top = r.top - rootTop;
    const bottom = r.bottom - rootTop + 30;
    Array.from(ys).forEach((y) => { if (y > top && y <= bottom) ys.delete(y); });
  });
  return Array.from(ys).sort((a, b) => a - b);
}

// Troca as fotos posturais pelas versões anotadas (grade + planos + ângulos),
// desenhadas a partir da análise salva — a foto original nunca é alterada.
async function annotatePosturalPhotos(root, photos, analysis) {
  if (!analysis) return;
  await Promise.all(photos.map(async (p) => {
    const viewAnalysis = analysis[p.key];
    if (!p.url || !viewAnalysis) return;
    try {
      const blob = await (await fetch(p.url)).blob();
      const dataUrl = await renderAnnotatedDataUrl(blob, p.key, viewAnalysis);
      const img = root.querySelector(`.postural-grid-photo-frame[data-view="${p.key}"] img`);
      if (img) img.src = dataUrl;
    } catch (err) {
      console.error('annotate postural photo failed', p.key, err);
    }
  }));
}

function calcAge(birthDate) {
  if (!birthDate) return null;
  const today = new Date();
  const birth = new Date(birthDate + 'T00:00:00');
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function round1(n) {
  return Math.round(Number(n) * 10) / 10;
}

function formatDate(isoDate) {
  if (!isoDate) return '';
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('pt-BR');
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
