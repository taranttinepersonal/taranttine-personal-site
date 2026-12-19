// Detecção de corpo (MediaPipe Pose) rodando 100% no navegador.
// O vídeo do aluno nunca sai do computador. Modelo e motor ficam hospedados em /admin/vendor/mediapipe/.

const BASE = '/admin/vendor/mediapipe';
let landmarkerPromise = null;
let modelDelegate = null;
let tsCursor = 0; // o MediaPipe exige tempos sempre crescentes, mesmo entre vídeos diferentes

export async function loadPoseModel(onStatus) {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    onStatus?.('Carregando o motor de análise (primeira vez demora um pouco)…');
    const vision = await import(`${BASE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    const make = (delegate) => vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}/pose_landmarker_full.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: 4,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      modelDelegate = 'GPU';
      return await make('GPU');
    } catch (e) {
      console.warn('GPU indisponível, usando CPU', e);
      modelDelegate = 'CPU';
      return await make('CPU');
    }
  })();
  landmarkerPromise.catch(() => { landmarkerPromise = null; });
  return landmarkerPromise;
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
  });
}

/**
 * Percorre o vídeo quadro a quadro (até `fps` quadros por segundo) e devolve as posições do corpo.
 * onProgress(frac, previewFrameIndex)
 */
export async function trackVideo(video, { fps = 30, onProgress, signal, onStatus } = {}) {
  const landmarker = await loadPoseModel(onStatus);
  const duration = video.duration;
  const step = 1 / Math.min(fps, 30);
  const total = Math.max(2, Math.floor(duration / step));
  const frames = [];
  let prev = null;
  video.pause();
  const tsBase = tsCursor;
  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    const t = Math.min(duration - 0.001, i * step);
    await waitSeek(video, t);
    const ts = Math.round(i * step * 1000) + tsBase;
    let res;
    try { res = landmarker.detectForVideo(video, ts); } catch (e) { console.warn('detect falhou', e); res = null; }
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
    if (i % 2 === 0 || i === total - 1) {
      onProgress?.((i + 1) / total);
      // Cede o fluxo para a tela atualizar.
      await new Promise(r => setTimeout(r, 0));
    }
  }
  tsCursor = tsBase + Math.round(duration * 1000) + 1000;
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
