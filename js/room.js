// The showroom behind every exterior photo, with the dealer's logo on the wall.
import { picture, toBlob } from './vision.js';
import { getPref, setPref } from './db.js';
export const ROOMS = [['dark', 'Dark'], ['bright', 'Bright'], ['city', 'Skyline']], SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
let cur, who = null;
export const use = id => { if (who !== (id || null)) { who = id || null; cur = null; } }; // each dealer has their own room and logo
const pref = () => who ? 'room:' + who : 'room';
export const settings = async () => ({ room: 'dark', size: 'm', logo: null, stamp: 0, ...await getPref('room').catch(() => null), ...(who ? await getPref(pref()).catch(() => null) : null) });
export const save = async o => { cur = null; await setPref(pref(), { ...await settings(), ...o }); };
const load = async u => { const r = await fetch(u); if (!r.ok) throw new Error('The showroom picture didn\'t load. Check your signal'); return picture(await r.blob()); };
export async function room(plate = 'std') { // the empty showroom with the logo already on the wall
  const s = await settings(), key = ['v2', plate, who, s.room, s.size, s.stamp].join(); if (cur?.key === key) return cur;
  const im = await load(`rooms/2-${s.room}-${plate}.jpg`), c = Object.assign(document.createElement('canvas'), { width: 2048, height: 1152 }), k = c.getContext('2d'), dark = s.room !== 'bright'; k.imageSmoothingQuality = 'high'; k.drawImage(im, 0, 0, 2048, 1152);
  if (s.logo) try { const l = await picture(s.logo), z = { s: .75, m: 1, l: 1.24 }[s.size], r = Math.min(440 * z / l.naturalWidth, 124 * z / l.naturalHeight), w = l.naturalWidth * r, h = l.naturalHeight * r; k.shadowColor = dark ? 'rgba(0,0,0,.6)' : 'rgba(20,24,28,.32)'; k.shadowBlur = 9; k.shadowOffsetY = 5; k.drawImage(l, 1024 - w / 2, 262 - h / 2, w, h); k.shadowColor = 'transparent'; } catch (e) { console.warn(e); }
  return cur = { key, pic: c, dark };
}
// Trim empty space, and clear a plain background (a white box around a JPG logo) so only the logo shows.
export async function readLogo(file) {
  const im = await picture(file), W0 = im.naturalWidth || 800, H0 = im.naturalHeight || 400, r = Math.min(1, 1200 / Math.max(W0, H0)) * (/svg/.test(file.type) ? Math.max(1, 1000 / W0) : 1), W = Math.round(W0 * r), H = Math.round(H0 * r), c = Object.assign(document.createElement('canvas'), { width: W, height: H }), k = c.getContext('2d', { willReadFrequently: true }); k.imageSmoothingQuality = 'high'; k.drawImage(im, 0, 0, W, H);
  const d = k.getImageData(0, 0, W, H), p = d.data, cs = [0, W - 1, (H - 1) * W, H * W - 1].map(i => i * 4), bg = [0, 1, 2].map(e => p[cs[0] + e]), far = i => Math.max(Math.abs(p[i] - bg[0]), Math.abs(p[i + 1] - bg[1]), Math.abs(p[i + 2] - bg[2]));
  if (cs.every(i => p[i + 3] > 250 && far(i) < 16)) { // solid box: clear it in from the edges
    const seen = new Uint8Array(W * H), st = []; for (let x = 0; x < W; x++) st.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) st.push(y * W, y * W + W - 1);
    while (st.length) { const i = st.pop(); if (seen[i]) continue; seen[i] = 1; const f = far(i * 4); if (f > 60) continue; p[i * 4 + 3] = f < 18 ? 0 : (f - 18) / 42 * 255; if (f > 30) continue; const x = i % W; if (x) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (i >= W) st.push(i - W); if (i < W * (H - 1)) st.push(i + W); }
    k.putImageData(d, 0, 0);
  }
  let t = H, b = -1, l = W, q = -1; for (let i = 0; i < W * H; i++) if (p[i * 4 + 3] > 12) { const x = i % W, y = i / W | 0; if (y < t) t = y; if (y > b) b = y; if (x < l) l = x; if (x > q) q = x; } if (b < 0) throw new Error('That logo looks empty');
  const o = Object.assign(document.createElement('canvas'), { width: q - l + 1, height: b - t + 1 }); o.getContext('2d').drawImage(c, -l, -t); return toBlob(o, 1, 'image/png');
}
