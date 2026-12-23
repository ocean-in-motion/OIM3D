// The guided camera: exterior 360 and close-ups.
import { N, STEP, NAMES, target, pose, offAngle, wrap, lined, nearest } from './geometry.js';
import { findCar, sharpness, shrink, toBlob } from './vision.js';
export const SHOTS = [['wheel', 'Front wheel', 'out'], ['light', 'Headlight', 'out'], ['tail', 'Taillight', 'out'], ['damage', 'Damage', 'out'], ['dash', 'Dash', 'in'], ['miles', 'Odometer', 'in'], ['front', 'Front seats', 'in'], ['back', 'Back seats', 'in'], ['cargo', 'Cargo area', 'in']];
const NOM = 'Motion access is off, so the walk-around dot and level won\'t show.';
const GO = '#5BE38B', $ = (r, s) => r.querySelector(s);
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

export async function camera({ root, car, photos, mode, only, group, save, thumbs, done, toast, noMotion }) {
  const CLOSE = SHOTS.filter(c => !group || c[2] === group), has = k => photos.some(p => p.slot === k);
  let dir = has('e1') && !has('e15') ? 1 : -1; // which way they're walking, until the phone's motion says otherwise
  const after = i => { for (let q = 1; q <= N; q++) { const j = (i + dir * q + N * 2) % N; if (!has('e' + j)) return j; } return -1; };
  let slot = only && mode === 'ext' ? +only.slice(1) : has('e0') ? Math.max(0, after(0)) : 0;
  let close = only && mode === 'close' ? CLOSE.findIndex(c => 'c-' + c[0] === only) : Math.max(0, CLOSE.findIndex(c => !has('c-' + c[0])));
  let box = null, sens = null, zero = null, k = car.fit || 1, stop = false, wake, stream, taking = false, okSince = 0, auto = pref('auto') === '1', guide = {}, raf, lastShot = 0;
  root.innerHTML = `<div id="cam"><video playsinline muted autoplay></video><canvas id="lines"></canvas><div id="flash"></div>
  <button class="sq" id="out" data-x="close" aria-label="Save and leave"><svg width="22" height="22" viewBox="0 0 20 20"><path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  ${mode === 'ext' ? '<div id="side"><button id="eg" data-x="eg" aria-label="See the example larger"><img alt=""><img alt=""></button><button id="ring" data-x="ring" aria-label="Set where you are standing"></button></div><button id="auto" data-x="auto" aria-pressed="' + auto + '">Auto</button>' : '<div id="list"></div>'}
  <button id="shut" data-x="shoot" aria-label="Take photo"><i></i></button><div id="num"></div>
  <div class="bot"><div id="strip"></div><button data-x="close">See photos</button></div>
  <div id="turn"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><rect x="10" y="26" width="64" height="34" rx="7" fill="none" stroke="#3DBCCA" stroke-width="4"/><path d="M28 12Q42 5 56 12M56 12l-8-5M56 12l-7 5" fill="none" stroke="#F2F7F9" stroke-width="3.5" stroke-linecap="round"/></svg><h2>Turn your phone sideways</h2><p>If the screen doesn't turn, switch off the rotation lock on your phone.</p><button data-x="close" class="quiet">Go back</button></div><div id="sheet" hidden></div></div>`;
  const el = $(root, '#cam'), v = $(el, 'video'), cv = $(el, '#lines'), x = cv.getContext('2d');
  const angle = () => (screen.orientation?.angle ?? ((window.orientation || 0) + 360)) % 360;
  const onTurn = e => { if (e.alpha == null || e.beta == null) return; sens = pose(e.alpha, e.beta, e.gamma, angle()); };
  const sheet = (html) => { const s = $(el, '#sheet'); s.hidden = !html; s.innerHTML = html || ''; };

  const quit = to => { if (stop) return; stop = true; cancelAnimationFrame(raf); removeEventListener('deviceorientation', onTurn); document.removeEventListener('visibilitychange', onVis); stream?.getTracks().forEach(t => t.stop()); wake?.release?.().catch(() => {}); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); done(to); };
  const start = async () => {
    stream?.getTracks().forEach(t => t.stop());
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoCamera' });
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 }, aspectRatio: { ideal: 16 / 9 } } });
    if (stop) return s.getTracks().forEach(t => t.stop());
    stream = s; v.srcObject = s; await v.play().catch(() => {});
    navigator.wakeLock?.request('screen').then(w => { wake = w; if (stop) w.release(); }).catch(() => {});
  };
  const onVis = () => { if (!document.hidden && !stop && (!stream || stream.getVideoTracks()[0]?.readyState !== 'live' || v.paused)) start().catch(fail); };
  const fail = e => sheet(`<h2>${e.name === 'NotAllowedError' ? 'Camera access is off' : 'The camera didn\'t start'}</h2><p>${e.name === 'NotAllowedError' ? 'Allow the camera for this site in your browser settings, then try again.' : e.name === 'NoCamera' ? 'Open OIM3D in Safari or Chrome over a secure (https) link.' : 'Close other apps that may be using the camera, then try again.'}</p><div><button class="main" data-x="retry">Try again</button><button class="quiet" data-x="close">Go back</button></div>`);

  const strip = () => { $(el, '#strip').innerHTML = thumbs() || '<p>Your photos show up here, saved in HD</p>'; };
  const list = () => { const l = $(el, '#list'); if (l) l.innerHTML = CLOSE.map((c, i) => `<button data-c="${i}" aria-pressed="${i === close}"><span>${c[1]}</span><span>${has('c-' + c[0]) ? '✓' : ''}</span></button>`).join(''); };
  const at = () => sens && zero != null ? wrap(sens.heading - zero + (box ? offAngle((box.x0 + box.x1) / 2 - .5) * -1 : 0)) : null;

  const find = async () => {
    while (!stop) {
      if (mode === 'ext' && v.videoWidth && !taking && !document.hidden) {
        try { box = await findCar(v, v.videoWidth, v.videoHeight); } catch (e) { console.warn(e); box = null; await new Promise(r => setTimeout(r, 4000)); }
      }
      await new Promise(r => setTimeout(r, 60));
    }
  };
  const draw = () => {
    if (stop) return; raf = requestAnimationFrame(draw);
    const W = innerWidth, H = innerHeight, d = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H); if (!v.videoWidth) return;
    const VH = v.clientHeight, VW = v.clientWidth, s = Math.min(VW / v.videoWidth, VH / v.videoHeight), vw = v.videoWidth * s, vh = v.videoHeight * s, ox = v.offsetLeft + (VW - vw) / 2, oy = v.offsetTop + (VH - vh) / 2;
    const stroke = (pts, col, w) => { for (const [c, z] of [['rgba(4,14,20,.55)', w + 4], [col, w]]) { x.strokeStyle = c; x.lineWidth = z; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.stroke(); } };
    const label = (t, a, b, col) => { x.font = '800 14px Manrope,system-ui,sans-serif'; x.textAlign = 'left'; x.lineWidth = 4; x.strokeStyle = 'rgba(4,14,20,.7)'; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
    const flat = !sens || Math.abs(sens.roll) <= 2.5, now = Date.now(), cx = ox + vw / 2;
    if (mode === 'ext') {
      const a = at(); if (a != null && !only) { const n = nearest(a, [...Array(N).keys()].filter(i => !has('e' + i)), slot); if (n >= 0 && n !== slot) { dir = wrap(a) < 0 ? -1 : 1; slot = n; num(); } }
      const g = target(car.type, slot * STEP, v.videoWidth / v.videoHeight, k); guide = lined({ box, goal: g, roll: sens?.roll ?? 0, sensors: !!sens });
      const near = a == null || Math.abs(wrap(slot * STEP - a)) <= 7, X = f => ox + f * vw, Y = f => oy + f * vh, l = X(Math.min(g.x0, .24)), r = X(Math.max(g.x1, .76)), rc = guide.roof ? GO : '#fff', tc = guide.tires ? GO : '#fff';
      stroke([[cx, oy + 2], [cx, oy + vh - 2]], guide.mid ? GO : '#fff', 2);
      stroke([[l, Y(g.y0) + 10], [l, Y(g.y0)], [r, Y(g.y0)], [r, Y(g.y0) + 10]], rc, 3); stroke([[l, Y(g.y1) - 10], [l, Y(g.y1)], [r, Y(g.y1)], [r, Y(g.y1) - 10]], tc, 3);
      label('Roof', l + 8, Y(g.y0) + 19, rc); label('Tires', l + 8, Y(g.y1) - 9, tc); ring(a, near && a != null);
      if (!guide.ok || !near || taking) okSince = 0; else okSince ||= now;
      if (auto && okSince && zero != null && now - okSince > 700 && now - lastShot > 1500) shoot();
    } else { guide = { ok: flat }; stroke([[cx, oy + 2], [cx, oy + vh - 2]], 'rgba(255,255,255,.75)', 1.5); }
    if (sens) { const cy = oy + vh / 2, t = sens.roll * Math.PI / 180; stroke([[cx - 74, cy], [cx - 54, cy]], '#fff', 2); stroke([[cx + 54, cy], [cx + 74, cy]], '#fff', 2); stroke([[cx - 42 * Math.cos(t), cy - 42 * Math.sin(t)], [cx + 42 * Math.cos(t), cy + 42 * Math.sin(t)]], flat ? GO : '#fff', 2.5); }
    $(el, '#shut').style.setProperty('--sc', guide.ok ? GO : '#fff');
  };
  let ringKey = '';
  const ring = (a, ok) => {
    const key = [a == null ? '' : Math.round(a), ok, slot, photos.length].join(); if (key === ringKey) return; ringKey = key;
    const p = d => [(47 * Math.sin(d * Math.PI / 180)).toFixed(1), (47 * Math.cos(d * Math.PI / 180)).toFixed(1)]; let s = ''; // you start at the bottom, facing the car, so walking left moves the dot left
    for (let i = 0; i < N; i++) { const [cx, cy] = p(i * STEP), c = i === slot; s += `<circle cx="${cx}" cy="${cy}" r="${c ? 8.5 : 4.5}" fill="${c ? '#060A10' : has('e' + i) ? '#3DBCCA' : '#6B7E8B'}" stroke="${c ? '#FFD27A' : 'none'}" stroke-width="3"/>`; }
    if (a != null) { const [cx, cy] = p(a); s += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${ok ? GO : '#fff'}" stroke="#060A10" stroke-width="2.5"/>`; }
    $(el, '#ring').innerHTML = `<svg viewBox="-61 -61 122 122" aria-hidden="true"><circle r="60" fill="#060A10" fill-opacity=".86"/><circle r="47" fill="none" stroke="#3A4B59" stroke-width="2"/><g transform="rotate(180)"><path d="M-11 -25Q0 -32 11 -25L12 20Q0 28 -12 20Z" fill="#DCE6EA"/><path d="M-8.5 -11Q0 -16 8.5 -11L7 -4H-7ZM-7 12H7L8 17Q0 20 -8 17Z" fill="#2A3A46"/></g>${s}</svg>`;
  };
  const egs = [...Array(N).keys()].map(i => `examples/${car.type}-${i}.webp`); if (mode === 'ext') egs.forEach(u => { new Image().src = u; }); let egOn = 0;
  const num = () => {
    $(el, '#num').textContent = mode === 'ext' ? `${Math.min(N, [...Array(N).keys()].filter(i => has('e' + i)).length + 1)} of ${N}` : `${close + 1} of ${CLOSE.length}`;
    const im = el.querySelectorAll('#eg img'); if (im.length && im[egOn].getAttribute('src') !== egs[slot]) { egOn = 1 - egOn; im[egOn].src = egs[slot]; im[egOn].alt = 'Example: ' + NAMES[slot]; im[egOn].classList.add('on'); im[1 - egOn].classList.remove('on'); }
  };
  const shoot = async () => {
    if (taking || !v.videoWidth) return; taking = true; lastShot = Date.now(); const was = guide, b = box, i = slot, c = close, a = at();
    try {
      const W = v.videoWidth, H = v.videoHeight, full = shrink(v, W, H, 3840); // frozen now, so moving afterwards can't blur it
      const f = $(el, '#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); navigator.vibrate?.(25);
      if (mode === 'ext' && zero == null && sens) zero = sens.heading - i * STEP - (b ? offAngle((b.x0 + b.x1) / 2 - .5) : 0);
      if (mode === 'ext' && b && i % 8 === 0 && !car.fit && was.roof && was.tires) { const g = target(car.type, i * STEP, W / H, 1); car.fit = k = Math.max(.82, Math.min(1.22, (b.y1 - b.y0) / g.h)); }
      const id = mode === 'ext' ? 'e' + i : 'c-' + CLOSE[c][0], sharp = sharpness(full, full.width, full.height);
      const thumb = await toBlob(shrink(full, full.width, full.height, 480), .8);
      const p = { id: car.id + '/' + id, car: car.id, slot: id, at: Date.now(), th: a ?? i * STEP, w: full.width, h: full.height, blurry: sharp < 14, thumb, state: 'wait' };
      const at0 = photos.findIndex(q => q.slot === id); at0 < 0 ? photos.push(p) : photos[at0] = p;
      strip();
      toBlob(full, .92).then(async hd => { p.state = 'busy'; if (!stop) strip(); p.hd = hd; await save(p); p.state = 'ok'; full.width = full.height = 0; if (!stop) strip(); }).catch(e => { p.state = 'wait'; toast('That photo didn\'t save. ' + (e?.name === 'QuotaExceededError' ? 'Your phone is out of space.' : 'Take it again.')); });
      if (only) return setTimeout(() => quit(id), 350);
      if (mode === 'ext') { const n = after(i); if (n < 0) { return setTimeout(() => quit('spin'), 500); } slot = n; }
      else { let n = -1; for (let q = 1; q <= CLOSE.length && n < 0; q++) if (!has('c-' + CLOSE[(c + q) % CLOSE.length][0])) n = (c + q) % CLOSE.length; if (n < 0) { return setTimeout(() => quit(), 500); } close = n; }
      num(); list();
    } catch (e) { console.error(e); toast('That photo didn\'t save. Take it again.'); } finally { taking = false; }
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) { close = +b.dataset.c; num(); return list(); } if (b.dataset.open) return quit(b.dataset.open);
    switch (b.dataset.x) {
      case 'close': return quit(); case 'shoot': return shoot(); case 'retry': sheet(); return start().catch(fail); case 'sheetoff': return sheet();
      case 'auto': auto = !auto; pref('auto', auto ? '1' : '0'); b.setAttribute('aria-pressed', auto); return toast(auto ? 'Auto is on. It shoots when everything is green' : 'Auto is off');
      case 'ring': return sheet(`<h2>Is your dot in the wrong place?</h2>${sens ? `<img class="big" alt="" src="${egs[slot]}"><p>Stand where your view matches this picture, then tap the button.</p>` : '<p>Your phone isn\'t sharing motion, so the dot can\'t follow you. The example picture still shows each angle.</p>'}<div>${sens ? '<button class="main" data-x="here">I\'m there</button>' : ''}<button class="quiet" data-x="sheetoff">Close</button></div>`);
      case 'eg': return sheet(`<img class="big" alt="Example: ${NAMES[slot]}" src="${egs[slot]}"><h2>${NAMES[slot]}</h2><div><button class="main" data-x="sheetoff">Got it</button></div>`);
      case 'here': if (sens) zero = sens.heading - slot * STEP - (box ? offAngle((box.x0 + box.x1) / 2 - .5) : 0); return sheet();
    }
  });
  addEventListener('deviceorientation', onTurn); document.addEventListener('visibilitychange', onVis);
  num(); list(); strip(); if (mode === 'ext') ring(null, false);
  try { await start(); } catch (e) { fail(e); }
  if (mode === 'ext') { find(); if (!pref('tip2')) { pref('tip2', '1'); sheet('<h2>Start square to the front of the car</h2><p>Put the roof and tires on their lines and the car on the center line. Then walk around either way. The small picture shows the next angle.</p><p>Previews are smaller so the app stays fast. Your photos are saved in HD.</p>' + (noMotion ? '<p>' + NOM + '</p>' : '') + '<div><button class="main" data-x="sheetoff">Start</button></div>'); } else if (noMotion) toast(NOM); }
  draw();
}
// iPhones only share motion after a tap, so this runs straight from the button press.
export const askMotion = async () => { try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) return await DeviceOrientationEvent.requestPermission(); } catch (e) { console.warn(e); } return 'granted'; };
