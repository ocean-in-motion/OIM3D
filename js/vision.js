let w, seq = 0; const wait = new Map();
const call = (op, arg, move) => new Promise((ok, no) => {
  if (!w) {
    w = new Worker(new URL('./vision-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { const p = wait.get(data.id); wait.delete(data.id); data.err ? p?.no(new Error(data.err)) : p?.ok(data.out); };
    w.onerror = e => { wait.forEach(p => p.no(new Error(e.message || 'The car finder did not start'))); wait.clear(); w = null; };
  }
  wait.set(++seq, { ok, no }); w.postMessage({ id: seq, op, arg }, move);
});
const canvas = (a, b) => Object.assign(document.createElement('canvas'), { width: a, height: b });
let dc;
export async function findCar(src, W, H) {
  dc ||= canvas(416, 416).getContext('2d', { willReadFrequently: true });
  const r = 416 / Math.max(W, H), sw = W * r, sh = H * r;
  dc.fillStyle = '#727272'; dc.fillRect(0, 0, 416, 416); dc.drawImage(src, 0, 0, sw, sh);
  const data = dc.getImageData(0, 0, 416, 416).data;
  return call('detect', { data, sw, sh }, [data.buffer]);
}
export const toBlob = (c, q = .9, type = 'image/jpeg') => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('The photo could not be saved')), type, q));
export function shrink(src, W, H, max) { const r = Math.min(1, max / Math.max(W, H)), c = canvas(Math.round(W * r), Math.round(H * r)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c; }
// Sharpness of the real photo (not the preview). Low means blurry.
export function sharpness(src, W, H) {
  const c = shrink(src, W, H, 720), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w1 = c.width, g = new Float32Array(d.length / 4);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  let s = 0, q = 0, n = 0;
  for (let y = 2; y < c.height - 2; y += 2) for (let x = 2; x < w1 - 2; x += 2) { const i = y * w1 + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w1] - g[i + w1]; s += l; q += l * l; n++; }
  return q / n - (s / n) ** 2;
}
export const picture = blob => new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 5000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('That picture could not be opened')); }; i.src = u; });

function blurBox(a, w, h, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = s / n; } }
  return o;
}
// Snap the rough cutout to the real edges in the photo (guided filter).
function refine(m, g, w, h, r, eps) {
  const mul = (a, b) => a.map((v, i) => v * b[i]), B = a => blurBox(a, w, h, r), mg = B(g), mm = B(m), cg = B(mul(g, g)), cm = B(mul(g, m)), a = new Float32Array(m.length), b = new Float32Array(m.length);
  for (let i = 0; i < m.length; i++) { a[i] = (cm[i] - mg[i] * mm[i]) / (cg[i] - mg[i] * mg[i] + eps); b[i] = mm[i] - a[i] * mg[i]; }
  const A = B(a), C = B(b); return m.map((_, i) => A[i] * g[i] + C[i]);
}
async function phoneCut(im, x0, y0, cw, ch) {
  const s = canvas(320, 320).getContext('2d', { willReadFrequently: true }); s.imageSmoothingQuality = 'high'; s.drawImage(im, x0, y0, cw, ch, 0, 0, 320, 320);
  const data = s.getImageData(0, 0, 320, 320).data, m = await call('mask', { data }, [data.buffer]);
  const mc = canvas(320, 320), mx = mc.getContext('2d'), md = mx.createImageData(320, 320);
  for (let i = 0; i < m.length; i++) { md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = m[i] * 255; md.data[i * 4 + 3] = 255; } mx.putImageData(md, 0, 0);
  const r = Math.min(1, 1000 / Math.max(cw, ch)), rw = Math.round(cw * r), rh = Math.round(ch * r), big = canvas(rw, rh), bx = big.getContext('2d', { willReadFrequently: true });
  bx.imageSmoothingQuality = 'high'; bx.drawImage(im, x0, y0, cw, ch, 0, 0, rw, rh); const gd = bx.getImageData(0, 0, rw, rh).data; bx.drawImage(mc, 0, 0, rw, rh); const out = bx.getImageData(0, 0, rw, rh);
  const n = rw * rh, g = new Float32Array(n), a = new Float32Array(n);
  for (let i = 0; i < n; i++) { g[i] = (gd[i * 4] * .3 + gd[i * 4 + 1] * .59 + gd[i * 4 + 2] * .11) / 255; a[i] = out.data[i * 4] / 255; }
  const f = refine(a, g, rw, rh, 7, 4e-4);
  for (let i = 0; i < n; i++) { let v = Math.max(0, Math.min(1, (f[i] - .3) / .42)); out.data[i * 4 + 3] = v * v * (3 - 2 * v) * 255; }
  bx.putImageData(out, 0, 0);
  const car = canvas(Math.round(cw), Math.round(ch)), c = car.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(big, 0, 0, car.width, car.height); c.globalCompositeOperation = 'source-in'; c.drawImage(im, x0, y0, cw, ch, 0, 0, car.width, car.height);
  return car;
}
// A cutout made elsewhere: send only the part with the car, sized for the web, so it uploads fast.
async function proCut(im, x0, y0, cw, ch, pro) {
  const r = Math.min(1, 2560 / Math.max(cw, ch)), c = canvas(Math.round(cw * r), Math.round(ch * r)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, x0, y0, cw, ch, 0, 0, c.width, c.height);
  const p = await picture(await pro(await toBlob(c, .92))); x.clearRect(0, 0, c.width, c.height); x.drawImage(p, 0, 0, c.width, c.height); return c;
}
// Cut the car out of an exterior photo and stand it in the studio. Same floor and centre every time, so the spin stays steady.
export async function studio(blob, goal, pro) {
  const im = await picture(blob), W = im.naturalWidth, H = im.naturalHeight, box = await findCar(im, W, H);
  if (!box) throw new Error('No car found in this photo');
  const pw = (box.x1 - box.x0) * .07, phh = (box.y1 - box.y0) * .09, x0 = Math.max(0, box.x0 - pw) * W, y0 = Math.max(0, box.y0 - phh) * H, cw = Math.min(1, box.x1 + pw) * W - x0, ch = Math.min(1, box.y1 + phh) * H - y0;
  const car = pro ? await proCut(im, x0, y0, cw, ch, pro) : await phoneCut(im, x0, y0, cw, ch);
  const sm = shrink(car, car.width, car.height, 500), sw = sm.width, sh = sm.height, al = sm.getContext('2d').getImageData(0, 0, sw, sh).data;
  let top = sh, bot = 0, lft = sw, rgt = 0;
  for (let i = 0; i < sw * sh; i++) if (al[i * 4 + 3] > 150) { const y = i / sw | 0, x = i % sw; if (y < top) top = y; if (y > bot) bot = y; if (x < lft) lft = x; if (x > rgt) rgt = x; }
  if (bot <= top) throw new Error('The car could not be cut out');
  const up = cw / sw, b = [(box.x0 * W - x0) / up, (box.x1 * W - x0) / up, (box.y0 * H - y0) / up, (box.y1 * H - y0) / up];
  if (pro && [lft - b[0], rgt - b[1], top - b[2], bot - b[3]].some(d => Math.abs(d) > sw * .06)) [lft, rgt, top, bot] = b; // a test watermark can reach past the car
  const o = canvas(W, H), k = o.getContext('2d'), wide = (rgt - lft) * up, tall = (bot - top) * up;
  const z = goal ? Math.max(.88, Math.min(1.14, Math.min(goal.h * H / tall, .92 * W / wide))) : 1, cx = W / 2, base = (goal ? goal.y1 : box.y1) * H, line = Math.max(H * .3, base - tall * z * .42);
  let gr = k.createLinearGradient(0, 0, 0, line); gr.addColorStop(0, '#C3CDD3'); gr.addColorStop(1, '#EEF2F4'); k.fillStyle = gr; k.fillRect(0, 0, W, line + 1);
  gr = k.createLinearGradient(0, line, 0, H); gr.addColorStop(0, '#C9D1D6'); gr.addColorStop(.35, '#DCE2E5'); gr.addColorStop(1, '#B9C3C9'); k.fillStyle = gr; k.fillRect(0, line, W, H - line);
  const ell = (rx, ry, y, al) => { k.save(); k.translate(cx, y); k.scale(rx, ry); const q = k.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, `rgba(14,20,25,${al})`); q.addColorStop(.6, `rgba(14,20,25,${al * .7})`); q.addColorStop(1, 'rgba(14,20,25,0)'); k.fillStyle = q; k.beginPath(); k.arc(0, 0, 1, 0, 7); k.fill(); k.restore(); };
  ell(wide * z * .58, tall * z * .2, base - tall * z * .07, .42); ell(wide * z * .49, tall * z * .08, base - tall * z * .035, .5);
  k.imageSmoothingQuality = 'high'; k.drawImage(car, cx - (lft + rgt) / 2 * up * z, base - bot * up * z, cw * z, ch * z);
  return { cut: await toBlob(o, .9), cutThumb: await toBlob(shrink(o, W, H, 480), .8) };
}
