// Aba "Vídeo": análise de movimento animada, pronta para o Stories (9:16).
import { PRESETS, presetById, analyze, fmtNum } from '../lib/motionAnalysis.js';
import { trackVideo, getDelegate } from '../lib/poseEngine.js';
import { createRenderer, OUTRO_SECONDS } from '../lib/storyRender.js';
import { createPlayer, exportStory, pickRecorderMime } from '../lib/storyPlayer.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderVideoAnalysis(container) {
  const S = {
    file: null, url: null, video: null,
    frames: null, analysis: null, renderer: null, player: null,
    abort: null, busy: false, outUrl: null,
  };

  container.innerHTML = `
    <div class="admin-header"><div class="admin-title">Análise em vídeo</div></div>
    <p class="va-lead">Jogue o vídeo do aluno e a ferramenta devolve um vídeo animado com o esqueleto, os ângulos, as repetições e o resumo da série, no formato do Stories.
      O vídeo é analisado aqui no seu aparelho e não é enviado para nenhum servidor.</p>

    <div class="admin-card va-card" id="va-step-load">
      <label class="va-drop" id="va-drop" for="va-file">
        <input type="file" id="va-file" accept="video/*" hidden>
        <b id="va-drop-title">Escolher vídeo</b>
        <span id="va-drop-sub">ou arraste o arquivo para cá. Melhor com o corpo inteiro no quadro, câmera parada e de lado ou de frente.</span>
      </label>
    </div>

    <div class="admin-card va-card" id="va-step-opts" hidden>
      <div class="admin-form va-form">
        <label for="va-preset">Exercício</label>
        <select id="va-preset">${PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <label for="va-title">Título no vídeo</label>
        <input id="va-title" type="text" maxlength="34" placeholder="Ex.: Stiff com halter">
        <label for="va-student">Nome do aluno (opcional)</label>
        <input id="va-student" type="text" maxlength="30" placeholder="Deixe vazio para não mostrar">
        <div class="va-two">
          <div>
            <label for="va-trail">Rastro</label>
            <select id="va-trail">
              <option value="auto">Automático</option>
              <option value="wrist">Punhos (barra / halter)</option>
              <option value="hip">Quadril</option>
              <option value="ankle">Tornozelos</option>
              <option value="shoulder">Ombros</option>
              <option value="none">Sem rastro</option>
            </select>
          </div>
          <div>
            <label for="va-speed">Velocidade</label>
            <select id="va-speed">
              <option value="1">Normal</option>
              <option value="0.5">Câmera lenta (0,5×)</option>
            </select>
          </div>
        </div>
        <label class="va-check"><input type="checkbox" id="va-audio"> Manter o áudio original do vídeo</label>
      </div>
      <div class="va-actions">
        <button class="admin-btn primary" id="va-analyze">Analisar movimento</button>
        <button class="admin-btn" id="va-other">Trocar vídeo</button>
      </div>
      <div class="va-progress" id="va-progress" hidden>
        <div class="va-bar"><i id="va-bar-fill"></i></div>
        <div class="va-progress-row"><span id="va-progress-text">Preparando…</span><button class="admin-btn" id="va-cancel">Cancelar</button></div>
      </div>
      <div class="va-error" id="va-error" hidden></div>
    </div>

    <div class="admin-card va-card" id="va-step-result" hidden>
      <div class="va-stage">
        <canvas id="va-canvas" width="1080" height="1920"></canvas>
      </div>
      <div class="va-controls">
        <button class="admin-btn" id="va-play">▶ Tocar</button>
        <input type="range" id="va-scrub" min="0" max="1000" value="0" step="1" aria-label="Posição do vídeo">
      </div>
      <div class="va-summary" id="va-summary"></div>
      <div class="va-warn" id="va-warn" hidden></div>
      <div class="va-actions">
        <button class="admin-btn primary" id="va-export">Gerar vídeo do Stories</button>
      </div>
      <div class="va-progress" id="va-exp-progress" hidden>
        <div class="va-bar"><i id="va-exp-fill"></i></div>
        <div class="va-progress-row"><span id="va-exp-text">Gravando…</span></div>
      </div>
      <div class="va-out" id="va-out" hidden></div>
    </div>

    <video id="va-video" playsinline muted preload="auto" style="position:fixed;left:0;top:0;width:120px;height:auto;opacity:0.01;z-index:-1;pointer-events:none"></video>
  `;

  const $ = (id) => container.querySelector('#' + id);
  const video = $('va-video');
  S.video = video;

  // ---------- carregar vídeo ----------
  const drop = $('va-drop');
  $('va-file').addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) loadFile(f); });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (f) loadFile(f); });

  async function loadFile(file) {
    resetResult();
    if (!file.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) { showError('Esse arquivo não parece ser um vídeo.'); return; }
    if (S.url) URL.revokeObjectURL(S.url);
    S.file = file; S.url = URL.createObjectURL(file);
    video.src = S.url;
    try {
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error('O navegador não conseguiu abrir esse vídeo. Tente um MP4 ou MOV gravado pelo celular.'));
      });
      if (!isFinite(video.duration)) {
        // WebM gravado por navegador pode vir sem duração: força o cálculo indo ao fim.
        video.currentTime = 1e7;
        await new Promise(r => video.addEventListener('seeked', r, { once: true }));
        video.currentTime = 0;
        await new Promise(r => video.addEventListener('seeked', r, { once: true }));
      }
      if (!isFinite(video.duration) || video.duration < 1) throw new Error('Vídeo muito curto ou ilegível.');
    } catch (e) { showError(e.message); return; }
    $('va-drop-title').textContent = file.name;
    const mb = (file.size / 1048576).toFixed(1).replace('.', ',');
    $('va-drop-sub').textContent = `${fmtNum(video.duration, 1)} s · ${video.videoWidth}×${video.videoHeight} · ${mb} MB`;
    $('va-step-opts').hidden = false;
    hideError();
    if (video.duration > 90) showError('Vídeo longo: a análise vai demorar. O ideal é uma série de até 60 segundos.', true);
  }

  $('va-other').addEventListener('click', () => { if (S.busy) return; $('va-file').value = ''; $('va-file').click(); });

  function showError(msg, soft = false) {
    const el = $('va-error'); el.hidden = false; el.textContent = msg; el.classList.toggle('soft', !!soft);
  }
  function hideError() { $('va-error').hidden = true; }

  function resetResult() {
    if (S.player) S.player.pause();
    S.frames = null; S.analysis = null; S.renderer = null; S.player = null;
    $('va-step-result').hidden = true;
    $('va-out').hidden = true; $('va-out').innerHTML = '';
    if (S.outUrl) { URL.revokeObjectURL(S.outUrl); S.outUrl = null; }
  }

  // ---------- análise ----------
  $('va-analyze').addEventListener('click', runAnalysis);
  $('va-cancel').addEventListener('click', () => S.abort?.abort());

  async function runAnalysis() {
    if (S.busy) return;
    S.busy = true; hideError(); resetResult();
    const btn = $('va-analyze'); btn.disabled = true;
    $('va-progress').hidden = false;
    S.abort = new AbortController();
    try {
      // iPhone: tocar e pausar o vídeo no toque do botão libera a leitura dos quadros.
      try { video.muted = true; await video.play(); video.pause(); video.currentTime = 0; } catch (_) {}
      const frames = await trackVideo(video, {
        signal: S.abort.signal,
        onStatus: (m) => { $('va-progress-text').textContent = m; },
        onProgress: (f) => {
          $('va-bar-fill').style.width = `${Math.round(f * 100)}%`;
          $('va-progress-text').textContent = `Acompanhando o corpo… ${Math.round(f * 100)}%`;
        },
      });
      S.frames = frames;
      S.meta = frames.meta || {};
      $('va-progress').hidden = true;
      await buildAnalysis(true);
    } catch (e) {
      $('va-progress').hidden = true;
      if (e.name === 'AbortError') showError('Análise cancelada.', true);
      else { console.error(e); showError('Não consegui analisar: ' + (e.message || e)); }
    } finally {
      S.busy = false; btn.disabled = false;
    }
  }

  function currentOptions() {
    const preset = presetById($('va-preset').value);
    let title = $('va-title').value.trim();
    if (!title) title = preset.id === 'auto' || preset.id === 'mobilidade' ? '' : preset.name.split(' / ')[0];
    return {
      presetId: preset.id,
      trail: $('va-trail').value,
      title, student: $('va-student').value.trim(),
      speed: parseFloat($('va-speed').value) || 1,
      audio: $('va-audio').checked,
    };
  }

  async function buildAnalysis(first) {
    const o = currentOptions();
    const a = analyze(S.frames, { presetId: o.presetId, trailChoice: o.trail });
    if (!a.ok) {
      const m = S.meta || {};
      showError(`${a.reason} (motor ${m.delegate || '?'}: corpo em ${m.detected ?? 0} de ${S.frames.length} quadros; imagem ${m.size || '?'}, brilho ${(m.bright || []).join('/') || '?'}${m.errors ? `, ${m.errors} erros: ${m.lastError || ''}` : ''})`);
      $('va-step-result').hidden = true; return;
    }
    S.analysis = a;
    if (S.player) S.player.pause();
    try { await Promise.all([document.fonts.load('800 80px "Barlow Condensed"'), document.fonts.load('500 20px "Inter"'), document.fonts.load('700 20px "Inter"')]); } catch (_) {}
    const canvas = $('va-canvas');
    S.renderer = createRenderer({ canvas, video, analysis: a, options: { title: o.title, student: o.student, trail: o.trail } });
    S.player = createPlayer({
      video, renderer: S.renderer, analysis: a,
      onTick: ({ phase, t, u }) => {
        const scrub = $('va-scrub');
        if (document.activeElement === scrub) return;
        const dur = a.times[a.n - 1] - a.times[0];
        scrub.value = phase === 'outro' ? 1000 : Math.round(((t - a.times[0]) / Math.max(0.01, dur)) * 1000 * 0.92);
      },
      onEnd: () => { $('va-play').textContent = '▶ Tocar'; },
    });
    S.player.setSpeed(o.speed);
    $('va-step-result').hidden = false;
    $('va-play').textContent = '▶ Tocar';
    renderSummary(a);
    const dur = a.times[a.n - 1] - a.times[0];
    await S.player.seekMain(first ? a.times[0] + Math.min(dur * 0.35, 3) : video.currentTime);
    if (first) $('va-step-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderSummary(a) {
    const s = a.stats;
    const bits = [];
    bits.push(`<b>${s.reps}</b> ${s.reps === 1 ? 'repetição' : 'repetições'}`);
    if (s.avgTotal != null) bits.push(`<b>${fmtNum(s.avgTotal, 1)} s</b> por repetição`);
    bits.push(`amplitude <b>${Math.round(s.rom)}°</b> (${a.primary.label})`);
    if (s.consistency != null) bits.push(`consistência <b>${s.consistency}%</b>`);
    if (s.symmetry != null) bits.push(`simetria <b>${s.symmetry}%</b>`);
    $('va-summary').innerHTML = `<div class="va-chips">${bits.map(b => `<span>${b}</span>`).join('')}</div>
      <div class="va-meta">Articulações em destaque: ${a.display.map(d => d.label).join(', ')}. Rastro: ${a.trail ? a.trail.label : 'sem rastro'}. Motor: ${getDelegate() || '—'}.</div>`;
    const w = $('va-warn');
    w.hidden = !a.warnings.length;
    w.innerHTML = a.warnings.map(x => `<div>⚠ ${esc(x)}</div>`).join('');
  }

  // Mudou uma opção depois de analisar: reaplica sem refazer a detecção.
  ['va-preset', 'va-title', 'va-student', 'va-trail', 'va-speed'].forEach(id => {
    $(id).addEventListener('change', () => { if (S.frames && !S.busy) buildAnalysis(false); });
  });
  $('va-preset').addEventListener('change', () => {
    const p = presetById($('va-preset').value);
    $('va-title').placeholder = p.id === 'auto' || p.id === 'mobilidade' ? 'Ex.: Stiff com halter' : p.name.split(' / ')[0];
  });

  // ---------- player ----------
  $('va-play').addEventListener('click', async () => {
    if (!S.player || S.busy) return;
    if (S.player.playing) { S.player.pause(); $('va-play').textContent = '▶ Tocar'; return; }
    $('va-play').textContent = '⏸ Pausar';
    await S.player.play();
  });
  $('va-scrub').addEventListener('input', async (e) => {
    if (!S.player || !S.analysis) return;
    S.player.pause(); $('va-play').textContent = '▶ Tocar';
    const a = S.analysis, v = parseInt(e.target.value, 10) / 1000;
    if (v > 0.92) { S.player.seekOutro(OUTRO_SECONDS * ((v - 0.92) / 0.08)); return; }
    const t = a.times[0] + (v / 0.92) * (a.times[a.n - 1] - a.times[0]);
    await S.player.seekMain(Math.min(a.times[a.n - 1], t));
  });

  // ---------- exportar ----------
  $('va-export').addEventListener('click', async () => {
    if (!S.player || S.busy) return;
    if (!pickRecorderMime()) { showError('Este navegador não consegue gravar vídeo. Use o Chrome ou o Safari atualizado.'); return; }
    S.busy = true; hideError();
    const btn = $('va-export'); btn.disabled = true;
    const o = currentOptions();
    $('va-exp-progress').hidden = false; $('va-out').hidden = true;
    $('va-exp-text').textContent = 'Gravando o vídeo em tempo real. Mantenha esta aba aberta e visível.';
    $('va-play').textContent = '▶ Tocar';
    try {
      const res = await exportStory({
        canvas: $('va-canvas'), video, player: S.player, withAudio: o.audio, speed: o.speed,
        onProgress: (f) => { $('va-exp-fill').style.width = `${Math.round(f * 100)}%`; },
      });
      $('va-exp-progress').hidden = true;
      showOutput(res, o);
    } catch (e) {
      console.error(e);
      $('va-exp-progress').hidden = true;
      showError('Não consegui gerar o vídeo: ' + (e.message || e));
    } finally {
      S.busy = false; btn.disabled = false;
      video.muted = true;
    }
  });

  function showOutput(res, o) {
    if (S.outUrl) URL.revokeObjectURL(S.outUrl);
    S.outUrl = URL.createObjectURL(res.blob);
    const slug = (o.title || 'movimento').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const name = `analise-${slug || 'movimento'}-${new Date().toISOString().slice(0, 10)}.${res.ext}`;
    const mb = (res.blob.size / 1048576).toFixed(1).replace('.', ',');
    const out = $('va-out');
    out.hidden = false;
    out.innerHTML = `
      <video src="${S.outUrl}" controls playsinline></video>
      <div class="va-out-info">
        <div><b>Pronto.</b> ${esc(name)} · ${mb} MB</div>
        ${res.ext === 'webm' ? '<div class="va-warn-inline">Este navegador gerou WebM. O Instagram prefere MP4: abra no Safari ou no Chrome mais novo, ou converta antes de postar.</div>' : ''}
        <div class="va-actions">
          <a class="admin-btn primary" href="${S.outUrl}" download="${esc(name)}">Baixar vídeo</a>
          <button class="admin-btn" id="va-share">Compartilhar</button>
        </div>
      </div>`;
    const shareBtn = out.querySelector('#va-share');
    const file = new File([res.blob], name, { type: res.mime });
    if (!(navigator.canShare && navigator.canShare({ files: [file] }))) shareBtn.hidden = true;
    shareBtn.addEventListener('click', async () => { try { await navigator.share({ files: [file], title: o.title || 'Análise de movimento' }); } catch (_) {} });
    out.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Limpeza ao sair da aba.
  window.addEventListener('hashchange', () => { S.player?.pause(); }, { once: true });
}
