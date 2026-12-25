import { stand } from './geometry.js';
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
export async function findCar(src, W, H, last) {
  dc ||= canvas(416, 416).getContext('2d', { willReadFrequently: true });
  const r = 416 / Math.max(W, H), sw = W * r, sh = H * r;
  dc.fillStyle = '#727272'; dc.fillRect(0, 0, 416, 416); dc.drawImage(src, 0, 0, sw, sh);
  const data = dc.getImageData(0, 0, 416, 416).data;
  return call('detect', { data, sw, sh, last }, [data.buffer]);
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
  bx.globalCompositeOperation = 'source-in'; bx.fillRect(0, 0, rw, rh); return toBlob(big, 1, 'image/png'); // only the shape, so it stays tiny
}
// Step 1, slow, once per photo: find the car's shape. Kept, so changing the showroom or logo never costs another cutout.
export async function cutout(blob, pro) {
  const im = await picture(blob), W = im.naturalWidth, H = im.naturalHeight, box = await findCar(im, W, H);
  if (!box) throw new Error('No car found in this photo');
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0, x0 = Math.max(0, box.x0 - bw * .08) * W, y0 = Math.max(0, box.y0 - bh * .1) * H, cw = Math.min(1, box.x1 + bw * .08) * W - x0, ch = Math.min(1, box.y1 + bh * .14) * H - y0; let src;
  if (pro) { const r = Math.min(1, 2048 / Math.max(cw, ch)), c = canvas(Math.round(cw * r), Math.round(ch * r)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, x0, y0, cw, ch, 0, 0, c.width, c.height); src = await pro(await toBlob(c, .92)); }
  else src = await phoneCut(im, x0, y0, cw, ch);
  return { src, at: [x0, y0, cw, ch], box: [(box.x0 * W - x0) / cw, (box.y0 * H - y0) / ch, (box.x1 * W - x0) / cw, (box.y1 * H - y0) / ch] };
}
const OW = 2048, OH = 1152;
const bounds = (d, w, h) => { let t = h, b = -1, l = w, r = -1; for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 140) { n++; if (x < l) l = x; if (x > r) r = x; } if (n > 2) { if (y < t) t = y; b = y; } } return b < 0 ? null : [l / w, t / h, (r + 1) / w, (b + 1) / h]; };
// Step 2, fast: stand the car on the showroom floor, with a shadow and reflection that follow the camera angle.
export async function place({ hd, cut, shape, pro, type, angle, fit, room }) {
  const [x0, y0, cw, ch] = cut.at, car = canvas(Math.round(Math.min(cw, 2048)), 0); car.height = Math.round(car.width * ch / cw); const c = car.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(await picture(cut.src), 0, 0, car.width, car.height);
  if (!pro) { c.globalCompositeOperation = 'source-in'; c.drawImage(await picture(hd), x0, y0, cw, ch, 0, 0, car.width, car.height); c.globalCompositeOperation = 'source-over'; }
  const same = shape && shape.at.every((v, i) => Math.abs(v - cut.at[i]) < 4), sil = same ? await picture(shape.src) : car; // a test watermark isn't part of the car, so its shape comes from the phone
  const sm = canvas(480, Math.round(480 * ch / cw)), sx = sm.getContext('2d', { willReadFrequently: true }); sx.drawImage(sil, 0, 0, sm.width, sm.height); const b = bounds(sx.getImageData(0, 0, sm.width, sm.height).data, sm.width, sm.height) || cut.box;
  const g = stand(type, angle, fit), bw = b[2] - b[0], bh = b[3] - b[1], ar = (bw * cw) / (bh * ch); // width over height as photographed
  let h = (g.y1 - g.y0) * OH, w = h * ar; const most = Math.min(.9, (g.x1 - g.x0) * 1.16) * OW; if (w > most) { w = most; h = w / ar; }
  const mid = (g.x0 + g.x1) / 2 * OW, base = g.y1 * OH, dw = w / bw, dh = h / bh, dx = mid - w / 2 - b[0] * dw, dy = base - h - b[1] * dh, wide = Math.max(.86, Math.min(1.14, w / ((g.x1 - g.x0) * OW)));
  const o = canvas(OW, OH), k = o.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(room.pic, 0, 0, OW, OH);
  const ink = room.dark ? '235,240,248' : '70,64,58'; k.lineCap = 'round'; k.lineWidth = 1.6; k.strokeStyle = `rgba(${ink},.2)`; k.beginPath(); g.ringed.forEach(([x, y], i) => i ? k.lineTo(x * OW, y * OH) : k.moveTo(x * OW, y * OH)); k.stroke();
  for (const [p, q, big] of g.marks) { k.strokeStyle = `rgba(${ink},${big ? .55 : .3})`; k.lineWidth = (big ? 3.4 : 2) * (.45 + (p[1] - .5) * 1.7); k.beginPath(); k.moveTo(p[0] * OW, p[1] * OH); k.lineTo(q[0] * OW, q[1] * OH); k.stroke(); }
  // shadow: the car's footprint on the floor, soft at the edges and darkest at the tires
  const SW = 384, SH = 216, layer = (polys, blur, pad) => { const t = canvas(SW, SH), q = t.getContext('2d', { willReadFrequently: true }); q.fillStyle = '#000'; for (const poly of polys) { q.beginPath(); poly.forEach(([x, y], i) => { const m = (g.x0 + g.x1) / 2, e = w / OW / 2 + pad, X = Math.max(m - e, Math.min(m + e, m + (x - m) * wide)) * SW, Y = y * SH; i ? q.lineTo(X, Y) : q.moveTo(X, Y); }); q.fill(); } const d = q.getImageData(0, 0, SW, SH).data, a = new Float32Array(SW * SH); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return blurBox(blurBox(a, SW, SH, blur), SW, SH, blur); };
  const A = layer([g.soft], 7, .012), B = layer([g.core], 3, -.012), T = layer(g.tires, 1, 0), sh = canvas(SW, SH), hx = sh.getContext('2d'), sd = hx.createImageData(SW, SH), [p1, p2, p3] = room.dark ? [.55, .8, .8] : [.3, .62, .7];
  for (let i = 0; i < A.length; i++) { sd.data[i * 4] = 10; sd.data[i * 4 + 1] = 12; sd.data[i * 4 + 2] = 15; sd.data[i * 4 + 3] = 255 * (1 - (1 - A[i] * p1) * (1 - B[i] * p2) * (1 - T[i] * p3)); } hx.putImageData(sd, 0, 0); k.drawImage(sh, 0, 0, OW, OH);
  // reflection in the polished floor, mirrored along the line where the tires touch
  const RW = 768, RH = 432, z = RW / OW, r1 = canvas(RW, RH), rx = r1.getContext('2d', { willReadFrequently: true }); rx.drawImage(sil, dx * z, dy * z, dw * z, dh * z); const al = rx.getImageData(0, 0, RW, RH).data; rx.clearRect(0, 0, RW, RH); rx.drawImage(car, dx * z, dy * z, dw * z, dh * z); const px = rx.getImageData(0, 0, RW, RH).data, hull = [];
  for (let x = Math.max(0, Math.floor((mid - w / 2) * z)); x < Math.min(RW, (mid + w / 2) * z); x++) { let y = Math.min(RH - 1, Math.ceil(base * z)); while (y > 0 && al[(y * RW + x) * 4 + 3] < 140) y--; if (y < (base - h * .6) * z) continue; while (hull.length > 1) { const [ax, ay] = hull[hull.length - 2], [bx, by] = hull[hull.length - 1]; if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0) hull.pop(); else break; } hull.push([x, y]); }
  if (hull.length > 1) { const out = rx.createImageData(RW, RH), ch4 = [0, 1, 2, 3].map(() => new Float32Array(RW * RH)), deep = h * z * .5, st = room.dark ? .3 : .17; let j = 0;
    for (let x = hull[0][0]; x < hull[hull.length - 1][0]; x++) { while (hull[j + 1][0] <= x) j++; const [ax, ay] = hull[j], [bx, by] = hull[j + 1], gy = ay + (by - ay) * (x - ax) / (bx - ax); for (let y = Math.ceil(gy); y < RH; y++) { const q = y - gy, m = Math.round(gy - q); if (m < 0 || q > deep) break; const i = (m * RW + x) * 4, a = al[i + 3] / 255 * st * (1 - q / deep) ** 1.4, t = y * RW + x; ch4[3][t] = a; for (let e = 0; e < 3; e++) ch4[e][t] = px[i + e] * a; } }
    const bl = ch4.map(a => blurBox(a, RW, RH, 2)); for (let i = 0; i < RW * RH; i++) { const a = bl[3][i]; if (a > .003) { for (let e = 0; e < 3; e++) out.data[i * 4 + e] = bl[e][i] / a; out.data[i * 4 + 3] = a * 255; } } rx.putImageData(out, 0, 0); k.drawImage(r1, 0, 0, OW, OH); }
  if (room.dark) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(10,12,16,.1)'; c.fillRect(0, 0, car.width, car.height); }
  k.drawImage(car, dx, dy, dw, dh); return { full: await toBlob(o, .9), thumb: await toBlob(shrink(o, OW, OH, 480), .82) };
}
