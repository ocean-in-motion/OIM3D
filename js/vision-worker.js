// Runs on the phone itself: finds the car (YOLOX nano) and cuts it out (U2-Net small).
import * as ort from '../vendor/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
ort.env.wasm.numThreads = 1;
const load = {};
const model = n => load[n] ||= ort.InferenceSession.create(new URL(`../models/${n}.onnx`, import.meta.url).href, { executionProviders: ['wasm'] }).catch(e => { delete load[n]; throw e; });

async function detect({ data, sw, sh }) {      // 416x416 RGBA, picture in the top-left sw x sh
  const s = await model('yolox_nano'), S = 416, n = S * S, x = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { x[i] = data[i * 4 + 2]; x[i + n] = data[i * 4 + 1]; x[i + 2 * n] = data[i * 4]; }
  const y = (await s.run({ images: new ort.Tensor('float32', x, [1, 3, S, S]) })).output.data;
  let best = null, i = 0;
  for (const st of [8, 16, 32]) for (let gy = 0; gy < S / st; gy++) for (let gx = 0; gx < S / st; gx++, i += 85) {
    const sc = y[i + 4] * Math.max(y[i + 7], y[i + 10], y[i + 12]); // car, bus, truck
    if (sc < .35) continue;
    const cx = (y[i] + gx) * st / sw, cy = (y[i + 1] + gy) * st / sh, w = Math.exp(y[i + 2]) * st / sw, h = Math.exp(y[i + 3]) * st / sh;
    const rank = sc * Math.sqrt(w * h) * (1 - .9 * Math.min(1, Math.abs(cx - .5))); // the big one in the middle, not the row behind it
    if (!best || rank > best.rank) best = { rank, sc, x0: Math.max(0, cx - w / 2), x1: Math.min(1, cx + w / 2), y0: Math.max(0, cy - h / 2), y1: Math.min(1, cy + h / 2) };
  }
  return best;
}
async function mask({ data }) {                // 320x320 RGBA
  const s = await model('u2netp'), n = 320 * 320, x = new Float32Array(n * 3);
  let mx = 1; for (let i = 0; i < n * 4; i++) if (i % 4 < 3 && data[i] > mx) mx = data[i];
  for (let i = 0; i < n; i++) { x[i] = (data[i * 4] / mx - .485) / .229; x[i + n] = (data[i * 4 + 1] / mx - .456) / .224; x[i + 2 * n] = (data[i * 4 + 2] / mx - .406) / .225; }
  const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 320, 320]) }), m = o[s.outputNames[0]].data.slice();
  let a = Infinity, b = -Infinity; for (const v of m) { if (v < a) a = v; if (v > b) b = v; }
  for (let i = 0; i < n; i++) m[i] = (m[i] - a) / (b - a || 1);
  return m;
}
onmessage = async ({ data: { id, op, arg } }) => {
  try { postMessage({ id, out: await (op === 'detect' ? detect : mask)(arg) }); } catch (e) { postMessage({ id, err: String(e?.message || e) }); }
};
