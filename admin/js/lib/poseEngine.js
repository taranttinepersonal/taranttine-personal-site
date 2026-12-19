// Detecção de corpo (MediaPipe Pose) rodando 100% no navegador.
// O vídeo do aluno nunca sai do computador. Modelo e motor ficam hospedados em /admin/vendor/mediapipe/.

const BASE = '/admin/vendor/mediapipe';
const landmarkers = {}; // delegate -> promise
let modelDelegate = null;
let tsCursor = 0; // o MediaPipe exige tempos sempre crescentes, mesmo entre vídeos diferentes

// iPhone/iPad: o motor por GPU do Safari costuma não devolver nada. Lá vai direto no processador.
export const IS_IOS = typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export function loadPoseModel(onStatus, delegate = IS_IOS ? 'CPU' : 'GPU') {
  if (landmarkers[delegate]) return landmarkers[delegate];
  landmarkers[delegate] = (async () => {
    onStatus?.('Carregando o motor de análise (primeira vez demora um pouco)…');
    const vision = await import(`${BASE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    const make = (d) => vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}/pose_landmarker_full.task`, delegate: d },
      runningMode: 'VIDEO',
      numPoses: 4,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      const lm = await make(delegate);
      modelDelegate = delegate;
      return lm;
    } catch (e) {
      if (delegate === 'CPU') throw e;
      console.warn('GPU indisponível, usando CPU', e);
      modelDelegate = 'CPU';
      return await loadPoseModel(onStatus, 'CPU');
    }
  })();
  landmarkers[delegate].catch(() => { delete landmarkers[delegate]; });
  return landmarkers[delegate];
}

export function getDelegate() { return modelDelegate; }

// Tamanho (área da caixa) e centro de uma pose, para escolher quem é o aluno.
function poseBox(lms) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0;
  for (const p of lms) {
    if ((p.visibility ?? 1) < 0.3) continue;
    n++;
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0);
  return { area: w * h, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, n };
}

// Escolhe a pessoa do vídeo: no começo, a maior; depois, a que continua mais perto da anterior.
function pickPerson(res, prev) {
  const poses = res.landmarks || [];
  if (!poses.length) return -1;
  const boxes = poses.map(poseBox);
  if (!prev) {
    let best = 0;
    boxes.forEach((b, i) => { if (b.area * (b.n / 33) > boxes[best].area * (boxes[best].n / 33)) best = i; });
    return best;
  }
  let best = -1, bestScore = -Infinity;
  boxes.forEach((b, i) => {
    const dist = Math.hypot(b.cx - prev.cx, b.cy - prev.cy);
    const sizeRatio = Math.min(b.area, prev.area) / Math.max(b.area, prev.area, 1e-6);
    const score = -dist * 3 + sizeRatio;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  // Se a candidata mais próxima estiver muito longe, considera que a pessoa saiu do quadro.
  if (best >= 0 && Math.hypot(boxes[best].cx - prev.cx, boxes[best].cy - prev.cy) > 0.45) return -1;
  return best;
}

function waitSeek(video, time, timeoutMs = 2500) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; video.removeEventListener('seeked', finish); clearTimeout(tm); resolve(); };
    const tm = setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', finish);
    video.currentTime = time;
  }).then(async () => {
    // iPhone: o 'seeked' pode vir antes do quadro estar pronto para a GPU/CPU ler.
    for (let k = 0; k < 20 && video.readyState < 2; k++) await new Promise(r => setTimeout(r, 25));
    if (video.requestVideoFrameCallback) {
      await Promise.race([new Promise(r => video.requestVideoFrameCallback(() => r())), new Promise(r => setTimeout(r, 80))]);
    }
  });
}

/**
 * Percorre o vídeo quadro a quadro (até `fps` quadros por segundo) e devolve as posições do corpo.
 * onProgress(frac, previewFrameIndex)
 */
export async function trackVideo(video, opts = {}) {
  // Tenta GPU (mais rápido); se ela não detectar nada nos primeiros quadros, refaz no processador.
  const order = IS_IOS ? ['CPU'] : ['GPU', 'CPU'];
  let lastLm = null;
  for (let k = 0; k < order.length; k++) {
    const lm = await loadPoseModel(opts.onStatus, order[k]);
    if (lm === lastLm) continue; // GPU já tinha caído para CPU por conta própria
    lastLm = lm;
    const isLast = k === order.length - 1;
    const frames = await trackPass(video, lm, opts, isLast ? 0 : 12);
    if (frames) { frames.meta = { delegate: modelDelegate, detected: frames.filter(Boolean).length, ...(frames.diag || {}) }; return frames; }
    opts.onStatus?.('Trocando para o modo compatível…');
  }
  return [];
}

async function trackPass(video, landmarker, { fps = IS_IOS ? 20 : 30, onProgress, signal } = {}, probeFrames = 0) {
  const duration = video.duration;
  const step = 1 / Math.min(fps, 30);
  const total = Math.max(2, Math.floor(duration / step));
  const frames = [];
  let prev = null;
  video.pause();
  const tsBase = tsCursor;
  let aborted = false;

  // Desenha cada quadro num canvas e entrega o canvas ao detector: no Safari do iPhone o vídeo
  // direto costuma chegar vazio. Reduz para 720 px no lado maior (basta para o detector e é mais leve).
  const vw = video.videoWidth || 720, vh = video.videoHeight || 1280;
  const sc = Math.min(1, 720 / Math.max(vw, vh));
  const cv = document.createElement('canvas');
  cv.width = Math.max(2, Math.round(vw * sc)); cv.height = Math.max(2, Math.round(vh * sc));
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const probe = document.createElement('canvas'); probe.width = 16; probe.height = 16;
  const pctx = probe.getContext('2d', { willReadFrequently: true });
  const brightness = () => {
    try {
      pctx.drawImage(cv, 0, 0, 16, 16);
      const d = pctx.getImageData(0, 0, 16, 16).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return Math.round(sum / 256);
    } catch (e) { return -1; }
  };
  const diag = { size: `${cv.width}x${cv.height}`, bright: [], errors: 0 };
  frames.diag = diag;

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const t = Math.min(duration - 0.001, i * step);
    await waitSeek(video, t);
    cx.drawImage(video, 0, 0, cv.width, cv.height);
    if (diag.bright.length < 3 || i === Math.floor(total / 2)) diag.bright.push(brightness());
    const ts = Math.round(i * step * 1000) + tsBase;
    let res;
    try { res = landmarker.detectForVideo(cv, ts); } catch (e) { console.warn('detect falhou', e); diag.errors++; diag.lastError = String(e && e.message || e).slice(0, 80); res = null; }
    const k = res ? pickPerson(res, prev) : -1;
    if (k < 0) {
      frames.push(null);
      prev = null;
    } else {
      const lms = res.landmarks[k];
      const wl = (res.worldLandmarks && res.worldLandmarks[k]) || lms;
      prev = poseBox(lms);
      frames.push({
        t,
        lm: lms.map(p => [p.x, p.y, p.visibility ?? 1]),
        world: wl.map(p => [p.x, p.y, p.z]),
        vis: lms.map(p => p.visibility ?? 1),
      });
    }
    if (probeFrames && i + 1 === probeFrames && !frames.some(Boolean)) { aborted = true; break; }
    if (i % 2 === 0 || i === total - 1) {
      onProgress?.((i + 1) / total);
      // Cede o fluxo para a tela atualizar.
      await new Promise(r => setTimeout(r, 0));
    }
  }
  tsCursor = tsBase + Math.round(duration * 1000) + 1000;
  if (aborted) return null;
  frames.diag = diag;
  return frames;
}

// Detecta uma imagem parada (usado só em testes e na pré-visualização do primeiro quadro).
export async function detectStill(video, t = 0) {
  const lm = await loadPoseModel();
  await waitSeek(video, t);
  tsCursor += 1000;
  const res = lm.detectForVideo(video, tsCursor);
  return res;
}
