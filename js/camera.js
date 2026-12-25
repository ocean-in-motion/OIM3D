// The guided camera: exterior 360 and close-ups.
import { N, STEP, NAMES, target, pose, offAngle, wrap, lined, nearest, measure, hold } from './geometry.js';
import { findCar, sharpness, shrink, toBlob } from './vision.js';
// Close-ups in shooting order. The ones marked 1 are from the first list: no longer asked for, but kept if a car already has them.
export const SHOTS = [['driver', 'Driver door open', 'out'], ['rear', 'Back door open', 'out'], ['bumper', 'Front bumper', 'out'], ['cargo', 'Trunk', 'out'], ['wheel', 'Tire', 'out'], ['light', 'Headlight', 'out', 1], ['tail', 'Taillight', 'out', 1], ['damage', 'Damage', 'out', 1],
  ['front', 'Front seats and dash', 'in'], ['back', 'Back seats', 'in'], ['console', 'Console', 'in'], ['miles', 'Meters', 'in'], ['buttons', 'Steering wheel buttons', 'in'], ['screen', 'Bluetooth or CarPlay', 'in'], ['dash', 'Dash', 'in', 1]];
const NOM = 'Motion access is off, so the walk-around dot and level won\'t show.';
const GO = '#5BE38B', $ = (r, s) => r.querySelector(s);
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

export async function camera({ root, car, photos, mode, only, group, save, thumbs, done, toast, noMotion }) {
  const CLOSE = SHOTS.filter(c => (!group || c[2] === group) && (!c[3] || only === 'c-' + c[0])), has = k => photos.some(p => p.slot === k);
  let dir = has('e1') && !has('e15') ? 1 : -1; // which way they're walking, until the phone's motion says otherwise
  const after = i => { for (let q = 1; q <= N; q++) { const j = (i + dir * q + N * 2) % N; if (!has('e' + j)) return j; } return -1; };
  let slot = only && mode === 'ext' ? +only.slice(1) : has('e0') ? Math.max(0, after(0)) : 0;
  let close = only && mode === 'close' ? CLOSE.findIndex(c => 'c-' + c[0] === only) : Math.max(0, CLOSE.findIndex(c => !has('c-' + c[0])));
  let box = null, sens = null, zero = null, k = car.fit || 1, stop = false, wake, stream, taking = false, okSince = 0, auto = pref('auto') === '1', guide = {}, raf, lastShot = 0;
  // Locked on: after the first photo the frame follows the car, and a line shows if the phone has moved up or down.
  let seen = 0, tilt0 = null, cam = null, camAt = 0, frame = null, view = null, lockAt = 0, line = 0, slide = 0, turn = 0, lastDraw = 0;
  const relock = () => { view = mode === 'ext' ? hold(photos.filter(p => p.slot[0] === 'e' && p.cam && p.slot !== only).sort((a, b) => a.at - b.at).map(p => p.cam)) : null; }; relock();
  const locked = () => mode === 'ext' && photos.some(p => p.slot[0] === 'e' && p.slot !== only);
  root.innerHTML = `<div id="cam"><video playsinline muted autoplay></video><canvas id="lines"></canvas><div id="flash"></div>
  <button class="sq" id="out" data-x="close" aria-label="Save and leave"><svg width="22" height="22" viewBox="0 0 20 20"><path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <div id="side"><button id="eg" data-x="eg" aria-label="See the example larger"><img alt=""><img alt=""></button>${mode === 'ext' ? '<button id="ring" data-x="ring" aria-label="Set where you are standing"></button></div><button id="auto" data-x="auto" aria-pressed="' + auto + '">Auto</button>' : '<div id="list"></div></div>'}
  <button id="shut" data-x="shoot" aria-label="Take photo"><i></i></button><div id="num"></div>
  <div class="bot"><div id="strip"></div><button data-x="close">See photos</button></div>
  <div id="turn"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><rect x="10" y="26" width="64" height="34" rx="7" fill="none" stroke="#3DBCCA" stroke-width="4"/><path d="M28 12Q42 5 56 12M56 12l-8-5M56 12l-7 5" fill="none" stroke="#F2F7F9" stroke-width="3.5" stroke-linecap="round"/></svg><h2>Turn your phone sideways</h2><p>If the screen doesn't turn, switch off the rotation lock on your phone.</p><button data-x="close" class="quiet">Go back</button></div><div id="sheet" hidden></div></div>`;
  const el = $(root, '#cam'), v = $(el, 'video'), cv = $(el, '#lines'), x = cv.getContext('2d');
  const angle = () => (screen.orientation?.angle ?? ((window.orientation || 0) + 360)) % 360;
  const onTurn = e => { if (e.alpha == null || e.beta == null) return; const s = pose(e.alpha, e.beta, e.gamma, angle()), t = performance.now(); if (sens) turn += (Math.abs(wrap(s.heading - sens.heading)) / Math.max(.008, (t - sens.t) / 1000) - turn) * .12; s.t = t; sens = s; };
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
  const list = () => { const l = $(el, '#list'); if (l) l.innerHTML = CLOSE.map((c, i) => `<button data-c="${i}" aria-pressed="${i === close}"><span>${c[1]}</span><span>${has('c-' + c[0]) ? '✓' : ''}</span></button>`).join(''); const on = l?.querySelector('[aria-pressed=true]'); if (on) l.scrollTop = on.offsetTop - (l.clientHeight - on.offsetHeight) / 2; };
  // Seen from a corner, the outline of a car isn't centered on the car itself, so that is taken out before reading the angle.
  const aside = a => box ? offAngle((box.x0 + box.x1) / 2 - .5) - offAngle(target(car.type, a, 16 / 9).mid) : 0;
  const at = () => { if (!sens || zero == null) return null; const h = sens.heading - zero; return wrap(h - aside(h - aside(h))); };

  const find = async () => {
    while (!stop) {
      if (mode === 'ext' && v.videoWidth && !taking && !document.hidden) {
        const W = v.videoWidth, H = v.videoHeight, s0 = sens, mine = locked() && box ? { x0: box.x0, x1: box.x1, y0: box.y0, y1: box.y1 } : null;
        try {
          const b = await findCar(v, W, H, mine);
          if (b) { box = b; seen = Date.now(); tilt0 = s0?.pitch ?? null; const m = s0 && measure(b, s0.pitch, W / H, car.type, at() ?? slot * STEP); if (m) { const f = cam && seen - camAt < 1500 ? .3 : 1; cam = { h: (cam?.h ?? 0) + (m.h - (cam?.h ?? 0)) * f, d: (cam?.d ?? 0) + (m.d - (cam?.d ?? 0)) * f }; camAt = seen; } }
          else if (!mine || Date.now() - seen > 900) box = null; // a blink isn't a lost car
        } catch (e) { console.warn(e); box = null; await new Promise(r => setTimeout(r, 4000)); }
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
    let ready = true; const flat = !sens || Math.abs(sens.roll) <= 2.5, now = Date.now(), cx = ox + vw / 2, cy = oy + vh / 2, dt = Math.min(.1, (now - lastDraw) / 1000), ease = r => 1 - Math.exp(-dt * r); lastDraw = now;
    if (mode === 'ext') {
      const a = at(); if (a != null && !only) { const n = nearest(a, [...Array(N).keys()].filter(i => !has('e' + i)), slot); if (n >= 0 && n !== slot) { dir = wrap(a) < 0 ? -1 : 1; slot = n; num(); } }
      const asp = v.videoWidth / v.videoHeight, lock = locked(); if (lock && !view && cam && now - camAt < 1500) view = hold([cam]); // the first photo gave no reading, so hold from here
      const g = target(car.type, view && a != null ? a : slot * STEP, asp, view ? 1 : k, view), dy = box && sens && tilt0 != null ? Math.max(-.15, Math.min(.15, (sens.pitch - tilt0) * Math.PI / 180 * .77 * asp)) : 0, here = box && { x0: box.x0, x1: box.x1, y0: box.y0 + dy, y1: box.y1 + dy };
      guide = lined({ box: here, goal: g, roll: sens?.roll ?? 0, sensors: !!sens });
      const off = view && cam && now - camAt < 1500 ? cam.h - view.h : null, high = off == null || Math.abs(off) < .14; guide.ok &&= high;
      const left = a == null ? null : wrap(a - slot * STEP), near = a == null || Math.abs(left) <= 7, X = f => ox + f * vw, Y = f => oy + f * vh, l = X(Math.min(g.x0, .24)), r = X(Math.max(g.x1, .76)), rc = guide.roof ? GO : '#fff', tc = guide.tires ? GO : '#fff';
      stroke([[cx, oy + 2], [cx, oy + vh - 2]], guide.mid ? GO : '#fff', 2);
      stroke([[l, Y(g.y0) + 10], [l, Y(g.y0)], [r, Y(g.y0)], [r, Y(g.y0) + 10]], rc, 3); stroke([[l, Y(g.y1) - 10], [l, Y(g.y1)], [r, Y(g.y1)], [r, Y(g.y1) - 10]], tc, 3);
      if (!lock) { label('Roof', l + 8, Y(g.y0) + 19, rc); label('Tires', l + 8, Y(g.y1) - 9, tc); } ring(a, near && a != null);
      if (here) { const f = ease(14); frame = frame ? Object.fromEntries(Object.keys(here).map(q => [q, frame[q] + (here[q] - frame[q]) * f])) : here; } else frame = null;
      if (lock && frame) {
        lockAt ||= now; const pop = 1 - Math.min(1, (now - lockAt) / 320), p = 6 + 26 * pop * pop, fx = X(frame.x0) - p, fr = X(frame.x1) + p, fy = Y(frame.y0) - p, fb = Y(frame.y1) + p, q = Math.min(26, (fr - fx) / 5, (fb - fy) / 4), fc = guide.ok && near ? GO : '#3DBCCA';
        for (const [px, py, sx, sy] of [[fx, fy, 1, 1], [fr, fy, -1, 1], [fx, fb, 1, -1], [fr, fb, -1, -1]]) stroke([[px + sx * q, py], [px, py], [px, py + sy * q]], fc, 3);
      }
      if (lock && sens) {
        const t = sens.roll * Math.PI / 180, half = vw * .34, set = high && flat, on = set && near && a != null, col = set ? GO : '#FFD27A';
        line += ((off == null ? 0 : -Math.max(-1, Math.min(1, off / .45)) * vh * .2) - line) * ease(7); slide += ((left ?? 0) * half / STEP - slide) * ease(10);
        const at2 = d => [cx + d * Math.cos(t), cy + line + d * Math.sin(t)], dx = Math.max(-half, Math.min(half, slide));
        x.setLineDash([2, 9]); stroke([[cx - half, cy], [cx + half, cy]], '#fff', 2); x.setLineDash([]);
        x.globalAlpha = off == null ? .35 : 1; stroke([at2(-half), at2(half)], col, 3); x.globalAlpha = 1;
        x.beginPath(); x.arc(cx, cy, 17, 0, 7); x.lineWidth = 7; x.strokeStyle = 'rgba(4,14,20,.55)'; x.stroke(); x.lineWidth = 3; x.strokeStyle = on ? GO : '#fff'; x.stroke();
        if (a != null) { const [px, py] = at2(dx), w = dx > 0 ? -1 : 1; x.beginPath(); if (near) x.arc(px, py, 9, 0, 7); else { x.moveTo(px + w * 13, py); x.lineTo(px - w * 9, py - 12); x.lineTo(px - w * 4, py); x.lineTo(px - w * 9, py + 12); x.closePath(); } x.lineWidth = 5; x.strokeStyle = 'rgba(4,14,20,.7)'; x.stroke(); x.fillStyle = on ? GO : '#fff'; x.fill(); }
      }
      ready = near; if (!guide.ok || !near || taking || turn > 14) okSince = 0; else okSince ||= now;
      if (auto && okSince && zero != null && now - okSince > 700 && now - lastShot > 1500) shoot();
    } else { guide = { ok: flat }; stroke([[cx, oy + 2], [cx, oy + vh - 2]], 'rgba(255,255,255,.75)', 1.5); }
    if (sens && !locked()) { const t = sens.roll * Math.PI / 180; stroke([[cx - 74, cy], [cx - 54, cy]], '#fff', 2); stroke([[cx + 54, cy], [cx + 74, cy]], '#fff', 2); stroke([[cx - 42 * Math.cos(t), cy - 42 * Math.sin(t)], [cx + 42 * Math.cos(t), cy + 42 * Math.sin(t)]], flat ? GO : '#fff', 2.5); }
    $(el, '#shut').style.setProperty('--sc', guide.ok && ready ? GO : '#fff');
  };
  let ringKey = '';
  const ring = (a, ok) => {
    const key = [a == null ? '' : Math.round(a), ok, slot, photos.length].join(); if (key === ringKey) return; ringKey = key;
    const p = d => [(47 * Math.sin(d * Math.PI / 180)).toFixed(1), (47 * Math.cos(d * Math.PI / 180)).toFixed(1)]; let s = ''; // you start at the bottom, facing the car, so walking left moves the dot left
    for (let i = 0; i < N; i++) { const [cx, cy] = p(i * STEP), c = i === slot; s += `<circle cx="${cx}" cy="${cy}" r="${c ? 8.5 : 4.5}" fill="${c ? '#060A10' : has('e' + i) ? '#3DBCCA' : '#6B7E8B'}" stroke="${c ? '#FFD27A' : 'none'}" stroke-width="3"/>`; }
    if (a != null) { const [cx, cy] = p(a); s += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${ok ? GO : '#fff'}" stroke="#060A10" stroke-width="2.5"/>`; }
    $(el, '#ring').innerHTML = `<svg viewBox="-61 -61 122 122" aria-hidden="true"><circle r="60" fill="#060A10" fill-opacity=".86"/><circle r="47" fill="none" stroke="#3A4B59" stroke-width="2"/><g transform="rotate(180)"><path d="M-11 -25Q0 -32 11 -25L12 20Q0 28 -12 20Z" fill="#DCE6EA"/><path d="M-8.5 -11Q0 -16 8.5 -11L7 -4H-7ZM-7 12H7L8 17Q0 20 -8 17Z" fill="#2A3A46"/></g>${s}</svg>`;
  };
  const egs = mode === 'ext' ? [...Array(N).keys()].map(i => `examples/${car.type}-${i}.webp`) : CLOSE.map(c => c[3] ? '' : `examples/shot-${c[0]}.webp`), cur = () => mode === 'ext' ? slot : close, called = () => mode === 'ext' ? NAMES[slot] : CLOSE[close][1]; egs.forEach(u => { if (u) new Image().src = u; }); let egOn = 0;
  const num = () => {
    $(el, '#num').textContent = mode === 'ext' ? `${Math.min(N, [...Array(N).keys()].filter(i => has('e' + i)).length + 1)} of ${N}` : `${close + 1} of ${CLOSE.length}`;
    const im = el.querySelectorAll('#eg img'); $(el, '#eg').hidden = !egs[cur()]; if (egs[cur()] && im[egOn].getAttribute('src') !== egs[cur()]) { egOn = 1 - egOn; im[egOn].src = egs[cur()]; im[egOn].alt = 'Example: ' + called(); im[egOn].classList.add('on'); im[1 - egOn].classList.remove('on'); }
  };
  const shoot = async () => {
    if (taking || !v.videoWidth) return; taking = true; lastShot = Date.now(); const was = guide, b = box, i = slot, c = close, a = at();
    try {
      const W = v.videoWidth, H = v.videoHeight, full = shrink(v, W, H, 3840); // frozen now, so moving afterwards can't blur it
      const f = $(el, '#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); navigator.vibrate?.(25);
      if (mode === 'ext' && zero == null && sens) zero = sens.heading - i * STEP - aside(i * STEP);
      if (mode === 'ext' && b && i % 8 === 0 && !car.fit && was.roof && was.tires) { const g = target(car.type, i * STEP, W / H, 1); car.fit = k = Math.max(.82, Math.min(1.22, (b.y1 - b.y0) / g.h)); }
      const id = mode === 'ext' ? 'e' + i : 'c-' + CLOSE[c][0], sharp = sharpness(full, full.width, full.height);
      const thumb = await toBlob(shrink(full, full.width, full.height, 480), .8);
      const p = { id: car.id + '/' + id, car: car.id, slot: id, at: Date.now(), cam: mode === 'ext' && cam && Date.now() - camAt < 1500 ? { ...cam } : undefined, th: a ?? i * STEP, w: full.width, h: full.height, blurry: sharp < 14, thumb, state: 'wait' };
      const at0 = photos.findIndex(q => q.slot === id); at0 < 0 ? photos.push(p) : photos[at0] = p;
      relock(); strip();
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
      case 'eg': return sheet(`<img class="big" alt="Example: ${called()}" src="${egs[cur()]}"><h2>${called()}</h2><div><button class="main" data-x="sheetoff">Got it</button></div>`);
      case 'here': if (sens) zero = sens.heading - slot * STEP - aside(slot * STEP); return sheet();
    }
  });
  addEventListener('deviceorientation', onTurn); document.addEventListener('visibilitychange', onVis);
  num(); list(); strip(); if (mode === 'ext') ring(null, false);
  try { await start(); } catch (e) { fail(e); }
  if (mode === 'ext') { find(); if (!pref('tip3')) { pref('tip3', '1'); sheet('<h2>Start square to the front of the car</h2><p>Put the roof and tires on their lines and the car on the center line. Take the first photo and it locks on.</p><p>Then walk around either way, holding your phone at the same height. The arrow reaches the circle at the next angle. The line rises if your phone is too high and drops if it\'s too low.</p><p>Previews are smaller so the app stays fast. Your photos are saved in HD.</p>' + (noMotion ? '<p>' + NOM + '</p>' : '') + '<div><button class="main" data-x="sheetoff">Start</button></div>'); } else if (noMotion) toast(NOM); }
  draw();
}
// iPhones only share motion after a tap, so this runs straight from the button press.
export const askMotion = async () => { try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) return await DeviceOrientationEvent.requestPermission(); } catch (e) { console.warn(e); } return 'granted'; };
