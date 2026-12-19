// Toca a análise no canvas (pré-visualização) e grava o canvas em vídeo (exportação).
import { OUTRO_SECONDS } from './storyRender.js';

export function createPlayer({ video, renderer, analysis, onTick, onEnd }) {
  const A = analysis;
  const tStart = A.times[0];
  const tEnd = A.times[A.n - 1];
  let phase = 'main'; // 'main' | 'outro'
  let u = 0;
  let outroStart = 0;
  let raf = 0;
  let playing = false;
  let speed = 1;
  let endCb = onEnd;

  function drawNow() {
    if (phase === 'main') renderer.draw(video.currentTime, null);
    else renderer.draw(tEnd, u);
  }

  async function seekMain(t) {
    phase = 'main';
    await new Promise((resolve) => {
      let done = false;
      const fin = () => { if (done) return; done = true; video.removeEventListener('seeked', fin); clearTimeout(tm); resolve(); };
      const tm = setTimeout(fin, 1500);
      video.addEventListener('seeked', fin);
      video.currentTime = Math.max(tStart, Math.min(tEnd, t));
    });
    drawNow();
    onTick?.({ phase, t: video.currentTime, u: 0 });
  }

  function seekOutro(uu) {
    phase = 'outro'; u = uu;
    video.pause();
    drawNow();
    onTick?.({ phase, t: tEnd, u });
  }

  function loop() {
    if (!playing) return;
    if (phase === 'main') {
      const t = video.currentTime;
      renderer.draw(t, null);
      onTick?.({ phase, t, u: 0 });
      if (video.ended || t >= tEnd - 0.02) {
        video.pause();
        phase = 'outro'; u = 0; outroStart = performance.now();
      }
    } else {
      u = (performance.now() - outroStart) / 1000;
      renderer.draw(tEnd, Math.min(u, OUTRO_SECONDS));
      onTick?.({ phase, t: tEnd, u });
      if (u >= OUTRO_SECONDS) {
        playing = false;
        endCb?.();
        return;
      }
    }
    raf = requestAnimationFrame(loop);
  }

  return {
    get phase() { return phase; },
    get playing() { return playing; },
    setSpeed(s) { speed = s; },
    setOnEnd(fn) { endCb = fn; },
    getOnEnd() { return endCb; },
    seekMain,
    seekOutro,
    draw: drawNow,
    async play() {
      if (playing) return;
      if (phase === 'outro' && u >= OUTRO_SECONDS - 0.01) { await seekMain(tStart); }
      if (phase === 'outro') {
        outroStart = performance.now() - u * 1000;
      } else {
        if (video.currentTime >= tEnd - 0.05) await seekMain(tStart);
        video.playbackRate = speed;
        try { await video.play(); } catch (e) { console.warn('play bloqueado', e); return; }
      }
      playing = true;
      raf = requestAnimationFrame(loop);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
      video.pause();
    },
    totalSeconds() { return (tEnd - tStart) / speed + OUTRO_SECONDS; },
  };
}

// ---------- exportação ----------

export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const options = [
    'video/mp4;codecs=avc1.640028',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  return options.find(m => MediaRecorder.isTypeSupported(m)) || null;
}

/**
 * Toca do início ao fim (inclusive o resumo) gravando o canvas.
 * Precisa tocar em tempo real, então a aba precisa ficar aberta.
 */
export async function exportStory({ canvas, video, player, withAudio = false, speed = 1, onProgress }) {
  const mime = pickRecorderMime();
  if (!mime) throw new Error('Este navegador não grava vídeo. Use o Chrome ou o Safari atualizado.');

  const stream = canvas.captureStream(30);
  let audioCtx = null;
  if (withAudio) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaElementSource(video);
      const dest = audioCtx.createMediaStreamDestination();
      src.connect(dest);
      video.muted = false;
      dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
      await audioCtx.resume();
    } catch (e) { console.warn('Sem áudio na exportação', e); }
  }

  const chunks = [];
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9_000_000, audioBitsPerSecond: 128_000 });
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((resolve, reject) => { rec.onstop = resolve; rec.onerror = (e) => reject(e.error || new Error('Falha ao gravar')); });

  player.pause();
  player.setSpeed(speed);
  await player.seekMain(0);
  const total = player.totalSeconds();
  const t0 = performance.now();

  const ended = new Promise((resolve) => {
    const prev = player.getOnEnd();
    player.setOnEnd(() => { player.setOnEnd(prev); prev?.(); resolve(); });
  });
  rec.start(250);
  await player.play();
  const tick = setInterval(() => onProgress?.(Math.min(1, (performance.now() - t0) / 1000 / total)), 250);
  await ended;
  clearInterval(tick);
  await new Promise(r => setTimeout(r, 300)); // garante o último quadro
  rec.stop();
  await stopped;
  stream.getTracks().forEach(tr => tr.stop());
  if (audioCtx) { try { audioCtx.close(); } catch (_) {} }
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  return { blob, mime: mime.split(';')[0], ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
}
