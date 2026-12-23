// Runs in a hidden extension frame. That keeps MediaPipe off the call's main thread, out of reach
// of the page's security policy, and behind this extension's own "no outside connections" policy.
import { FaceLandmarker, HandLandmarker, ImageSegmenter } from '../vendor/mediapipe/vision_bundle.mjs';

const at = (p) => new URL(`../vendor/mediapipe/${p}`, import.meta.url).href;
const fileset = { wasmLoaderPath: at('wasm/vision_wasm_internal.js'), wasmBinaryPath: at('wasm/vision_wasm_internal.wasm') };
const MASK_W = 256, MASK_H = 144;

let hands, face, segmenter, port, lastTs = 0;
const small = new OffscreenCanvas(MASK_W, MASK_H);
const sctx = small.getContext('2d', { willReadFrequently: false });

async function make(Task, model, options) {
  const build = (delegate) => Task.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: at(`models/${model}`), delegate }, runningMode: 'VIDEO', ...options });
  try { return await build('GPU'); }
  catch (e) { console.warn('[Main Character Mode] GPU unavailable for', model, e); return build('CPU'); }
}

async function load() {
  // One at a time: the MediaPipe loader hands its module over through a shared global.
  hands = await make(HandLandmarker, 'hand_landmarker.task', {
    numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  face = await make(FaceLandmarker, 'face_landmarker.task', { numFaces: 1 });
  segmenter = await make(ImageSegmenter, 'selfie_segmenter_landscape.tflite', { outputConfidenceMasks: true, outputCategoryMask: false });
  // The first run compiles GPU programs; do it before the first real frame.
  sctx.fillRect(0, 0, MASK_W, MASK_H);
  hands.detectForVideo(small, 1); face.detectForVideo(small, 1); segmenter.segmentForVideo(small, 1).close();
  lastTs = 1;
}

function track({ id, image, seg }) {
  const t0 = performance.now(), ts = (lastTs = Math.max(lastTs + 1, Math.round(t0)));
  const out = { type: 'result', id, hands: [], handed: [], face: null, mask: null };
  const transfer = [];
  try {
    const h = hands.detectForVideo(image, ts);
    out.hands = h.landmarks.map((l) => l.map(({ x, y, z }) => ({ x, y, z })));
    out.handed = h.handedness.map((c) => c[0]?.categoryName);
    const f = face.detectForVideo(image, ts).faceLandmarks[0];
    if (f) {
      out.face = new Float32Array(f.length * 3);
      f.forEach((p, i) => { out.face[i * 3] = p.x; out.face[i * 3 + 1] = p.y; out.face[i * 3 + 2] = p.z; });
      transfer.push(out.face.buffer);
    }
    if (seg) {
      sctx.drawImage(image, 0, 0, MASK_W, MASK_H);
      const r = segmenter.segmentForVideo(small, ts);
      const m = r.confidenceMasks[r.confidenceMasks.length - 1], src = m.getAsFloat32Array();
      out.mask = new Uint8Array(src.length); out.mw = m.width; out.mh = m.height;
      for (let i = 0; i < src.length; i++) out.mask[i] = src[i] * 255;
      r.close(); transfer.push(out.mask.buffer);
    }
  } catch (e) { out.error = String(e); }
  image.close?.();
  out.ms = performance.now() - t0;
  port.postMessage(out, transfer);
}

addEventListener('message', async (e) => {
  if (e.data !== 'mcm-tracker-port' || port) return;
  port = e.ports[0];
  try {
    await load();
    port.onmessage = (m) => track(m.data);
    port.postMessage({ type: 'ready' });
  } catch (err) {
    console.error('[Main Character Mode]', err);
    port.postMessage({ type: 'failed', message: String(err?.message || err) });
  }
});
