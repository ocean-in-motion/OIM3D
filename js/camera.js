// The guided camera: exterior 360 and close-ups.
import { N, STEP, NAMES, target, pose, offAngle, wrap, advise } from './geometry.js';
import { findCar, sharpness, shrink, toBlob } from './vision.js';
export const CLOSE = [['wheel', 'Front wheel'], ['light', 'Headlight'], ['tail', 'Taillight'], ['damage', 'Damage'], ['dash', 'Dash'], ['miles', 'Odometer'], ['front', 'Front seats'], ['back', 'Back seats'], ['cargo', 'Cargo area']];
const NOM = 'Motion access is off, so the walk-around dot and level won\'t show.';
const GO = '#5BE38B', $ = (r, s) => r.querySelector(s);
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

export async function camera({ root, car, photos, mode, only, save, thumbs, done, toast, noMotion }) {
  const has = k => photos.some(p => p.slot === k);
  let slot = only && mode === 'ext' ? +only.slice(1) : Math.max(0, [...Array(N).keys()].find(i => !has('e' + i)) ?? 0);
  let close = only && mode === 'close' ? CLOSE.findIndex(c => 'c-' + c[0] === only) : Math.max(0, CLOSE.findIndex(c => !has('c-' + c[0])));
  let box = null, boxAt = 0, sens = null, zero = null, k = car.fit || 1, stop = false, wake, stream, taking = false, okSince = 0, finder = 'loading', auto = pref('auto') === '1', guide = {}, raf, lastShot = 0;
  root.innerHTML = `<div id="cam"><video playsinline muted autoplay></video><canvas id="lines"></canvas><div id="flash"></div>
  <div class="top"><button class="sq" data-x="close" aria-label="Save and leave"><svg width="22" height="22" viewBox="0 0 20 20"><path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div id="say" aria-live="polite">Starting the camera</div><button id="auto" data-x="auto" aria-pressed="${auto}" ${mode === 'ext' ? '' : 'hidden'}>Auto</button></div>
  ${mode === 'ext' ? '<button id="ring" data-x="ring" aria-label="Set where you are standing"></button>' : '<div id="list"></div>'}
  <button id="shut" data-x="shoot" aria-label="Take photo"><i></i></button><div id="num"></div>
  <div class="bot"><div id="strip"></div><button data-x="close">See photos</button></div>
  <div id="turn"><svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true"><rect x="10" y="26" width="64" height="34" rx="7" fill="none" stroke="#3DBCCA" stroke-width="4"/><path d="M28 12Q42 5 56 12M56 12l-8-5M56 12l-7 5" fill="none" stroke="#F2F7F9" stroke-width="3.5" stroke-linecap="round"/></svg><h2>Turn your phone sideways</h2><p>If the screen doesn't turn, switch off the rotation lock on your phone.</p><button data-x="close" class="quiet">Go back</button></div><div id="sheet" hidden></div></div>`;
  const el = $(root, '#cam'), v = $(el, 'video'), cv = $(el, '#lines'), say = $(el, '#say'), x = cv.getContext('2d');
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

  const strip = () => { $(el, '#strip').innerHTML = thumbs() || '<p>Your photos show up here. Previews are smaller, but every photo is saved in HD.</p>'; };
  const list = () => { const l = $(el, '#list'); if (l) l.innerHTML = CLOSE.map((c, i) => `<button data-c="${i}" aria-pressed="${i === close}"><span>${c[1]}</span><span>${has('c-' + c[0]) ? '✓' : ''}</span></button>`).join(''); };
  const at = () => sens && zero != null ? wrap(sens.heading - zero + (box ? offAngle((box.x0 + box.x1) / 2 - .5) * -1 : 0)) : null;

  const find = async () => {
    while (!stop) {
      if (mode === 'ext' && v.videoWidth && !taking && !document.hidden) {
        try { box = await findCar(v, v.videoWidth, v.videoHeight); finder = 'on'; boxAt = Date.now(); } catch (e) { console.warn(e); finder = 'off'; box = null; await new Promise(r => setTimeout(r, 4000)); }
      }
      await new Promise(r => setTimeout(r, 60));
    }
  };
  const draw = () => {
    if (stop) return; raf = requestAnimationFrame(draw);
    const W = innerWidth, H = innerHeight, d = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H); if (!v.videoWidth) return;
    const VH = v.clientHeight, s = Math.min(W / v.videoWidth, VH / v.videoHeight), vw = v.videoWidth * s, vh = v.videoHeight * s, ox = (W - vw) / 2, oy = (VH - vh) / 2;
    const stroke = (pts, col, w) => { for (const [c, z] of [['rgba(4,14,20,.55)', w + 4], [col, w]]) { x.strokeStyle = c; x.lineWidth = z; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.stroke(); } };
    const label = (t, a, b, col) => { x.font = '800 14px Manrope,system-ui,sans-serif'; x.textAlign = 'left'; x.lineWidth = 4; x.strokeStyle = 'rgba(4,14,20,.7)'; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
    const flat = sens ? Math.abs(sens.roll) <= 2 : true, now = Date.now();
    if (mode === 'ext') {
      const g = target(car.type, slot * STEP, v.videoWidth / v.videoHeight, k), a = at();
      guide = finder === 'on' ? advise({ box, goal: g, angleErr: a == null ? 0 : wrap(slot * STEP - a), pitch: sens?.pitch ?? 0, roll: sens?.roll ?? 0, sensors: !!sens && zero != null }) : { text: finder === 'loading' ? 'Getting the guide ready' : 'Line the car up with the lines', ok: false, angle: true };
      if (zero == null && sens && (!guide.text || !/^(Point|Getting)/.test(guide.text)) && guide.ok) guide.text = 'Tap the button when you\'re square to the front';
      const X = f => ox + f * vw, Y = f => oy + f * vh, dc = guide.dist && guide.angle ? GO : '#fff', ac = guide.aim && guide.angle ? GO : '#fff', l = X(Math.min(g.x0, .3)), r = X(Math.max(g.x1, .7)), c = X(.5);
      stroke([[l, Y(g.y0) + 10], [l, Y(g.y0)], [r, Y(g.y0)], [r, Y(g.y0) + 10]], dc, 3); stroke([[l, Y(g.y1) - 10], [l, Y(g.y1)], [r, Y(g.y1)], [r, Y(g.y1) - 10]], dc, 3); stroke([[c, Y(g.y1) - 9], [c, Y(g.y1) + 9]], ac, 4);
      label('Roof', l + 8, Y(g.y0) + 19, dc); label('Tires', l + 8, Y(g.y1) - 9, dc);
      if (box) { const m = X((box.x0 + box.x1) / 2), y = Y(g.y1) - 14; x.fillStyle = ac; x.strokeStyle = 'rgba(4,14,20,.6)'; x.lineWidth = 2; x.beginPath(); x.moveTo(m - 9, y - 14); x.lineTo(m + 9, y - 14); x.lineTo(m, y); x.closePath(); x.stroke(); x.fill(); }
      ring(a, guide.angle && a != null);
      const good = guide.ok && !taking; if (!good) okSince = 0; else okSince ||= now;
      if (auto && good && zero != null && now - okSince > 700 && now - lastShot > 1500) shoot();
    } else guide = { text: flat ? '' : 'Level the phone', ok: flat };
    if (sens) { const cx = W / 2, cy = VH / 2, col = flat ? GO : '#fff', t = sens.roll * Math.PI / 180; stroke([[cx - 74, cy], [cx - 54, cy]], '#fff', 2); stroke([[cx + 54, cy], [cx + 74, cy]], '#fff', 2); stroke([[cx - 42 * Math.cos(t), cy - 42 * Math.sin(t)], [cx + 42 * Math.cos(t), cy + 42 * Math.sin(t)]], col, 2.5); }
    const t = guide.text || (mode === 'ext' ? 'Perfect, take the photo' : CLOSE[close][1]); if (say.textContent !== t) say.textContent = t; say.className = guide.ok ? 'go' : ''; $(el, '#shut').style.setProperty('--sc', guide.ok ? GO : '#fff');
  };
  let ringKey = '';
  const ring = (a, ok) => {
    const key = [a == null ? '' : Math.round(a), ok, slot, photos.length].join(); if (key === ringKey) return; ringKey = key;
    const p = d => [(-47 * Math.sin(d * Math.PI / 180)).toFixed(1), (-47 * Math.cos(d * Math.PI / 180)).toFixed(1)]; let s = '';
    for (let i = 0; i < N; i++) { const [cx, cy] = p(i * STEP), c = i === slot; s += `<circle cx="${cx}" cy="${cy}" r="${c ? 8.5 : 4.5}" fill="${c ? '#060A10' : has('e' + i) ? '#3DBCCA' : '#6B7E8B'}" stroke="${c ? '#FFD27A' : 'none'}" stroke-width="3"/>`; }
    if (a != null) { const [cx, cy] = p(a); s += `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${ok ? GO : '#fff'}" stroke="#060A10" stroke-width="2.5"/>`; }
    $(el, '#ring').innerHTML = `<svg width="122" height="122" viewBox="-61 -61 122 122" aria-hidden="true"><circle r="60" fill="#060A10" fill-opacity=".86"/><circle r="47" fill="none" stroke="#3A4B59" stroke-width="2"/><path d="M-11 -25Q0 -32 11 -25L12 20Q0 28 -12 20Z" fill="#DCE6EA"/><path d="M-8.5 -11Q0 -16 8.5 -11L7 -4H-7ZM-7 12H7L8 17Q0 20 -8 17Z" fill="#2A3A46"/>${s}</svg>`;
  };
  const num = () => { $(el, '#num').textContent = mode === 'ext' ? `${slot + 1} of ${N}` : `${close + 1} of ${CLOSE.length}`; $(el, '#ring')?.setAttribute('title', NAMES[slot]); };

  const shoot = async () => {
    if (taking || !v.videoWidth) return; taking = true; lastShot = Date.now(); const was = guide, b = box, i = slot, c = close, a = at();
    try {
      const W = v.videoWidth, H = v.videoHeight, full = shrink(v, W, H, 3840); // frozen now, so moving afterwards can't blur it
      const f = $(el, '#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); navigator.vibrate?.(25);
      if (mode === 'ext' && zero == null && sens) zero = sens.heading - i * STEP - (b ? offAngle((b.x0 + b.x1) / 2 - .5) : 0);
      if (mode === 'ext' && b && i % 8 === 0 && !car.fit && was.dist) { const g = target(car.type, i * STEP, W / H, 1); car.fit = k = Math.max(.82, Math.min(1.22, (b.y1 - b.y0) / g.h)); }
      const id = mode === 'ext' ? 'e' + i : 'c-' + CLOSE[c][0], sharp = sharpness(full, full.width, full.height);
      const thumb = await toBlob(shrink(full, full.width, full.height, 480), .8);
      const p = { id: car.id + '/' + id, car: car.id, slot: id, at: Date.now(), th: a ?? i * STEP, w: full.width, h: full.height, off: mode === 'ext' && finder === 'on' && !was.ok, blurry: sharp < 14, thumb, state: 'wait' };
      const at0 = photos.findIndex(q => q.slot === id); at0 < 0 ? photos.push(p) : photos[at0] = p;
      strip();
      toBlob(full, .92).then(async hd => { p.state = 'busy'; if (!stop) strip(); p.hd = hd; await save(p); p.state = 'ok'; full.width = full.height = 0; if (!stop) strip(); }).catch(e => { p.state = 'wait'; toast('That photo didn\'t save. ' + (e?.name === 'QuotaExceededError' ? 'Your phone is out of space.' : 'Take it again.')); });
      const redo = () => { mode === 'ext' ? slot = i : close = c; num(); list(); };
      if (p.blurry) toast('This photo is blurry', 'Retake', redo); else if (p.off && was.text) toast('Saved, but it wasn\'t lined up', 'Retake', redo);
      if (only) return setTimeout(() => quit(id), 350);
      if (mode === 'ext') { let n = -1; for (let q = 1; q <= N && n < 0; q++) if (!has('e' + (i + q) % N)) n = (i + q) % N; if (n < 0) { toast('Exterior 360 done'); return setTimeout(() => quit('spin'), 500); } slot = n; }
      else { let n = -1; for (let q = 1; q <= CLOSE.length && n < 0; q++) if (!has('c-' + CLOSE[(c + q) % CLOSE.length][0])) n = (c + q) % CLOSE.length; if (n < 0) { toast('Close-ups done'); return setTimeout(() => quit(), 500); } close = n; }
      num(); list();
    } catch (e) { console.error(e); toast('That photo didn\'t save. Take it again.'); } finally { taking = false; }
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) { close = +b.dataset.c; num(); return list(); } if (b.dataset.open) return quit(b.dataset.open);
    switch (b.dataset.x) {
      case 'close': return quit(); case 'shoot': return shoot(); case 'retry': sheet(); return start().catch(fail); case 'sheetoff': return sheet();
      case 'auto': auto = !auto; pref('auto', auto ? '1' : '0'); b.setAttribute('aria-pressed', auto); return toast(auto ? 'Auto is on. It shoots when everything is green' : 'Auto is off');
      case 'ring': return sheet(`<h2>Is your dot in the wrong place?</h2><p>Stand at the yellow dot (${NAMES[slot].toLowerCase()}), point at the middle of the car, then tap the button.</p><div>${sens ? '<button class="main" data-x="here">I\'m at the yellow dot</button>' : ''}<button data-x="skip">Skip this angle</button><button class="quiet" data-x="sheetoff">Cancel</button></div>${sens ? '' : '<p>Your phone isn\'t sharing motion, so the dot can\'t follow you. The lines still work.</p>'}`);
      case 'here': if (sens) zero = sens.heading - slot * STEP - (box ? offAngle((box.x0 + box.x1) / 2 - .5) : 0); return sheet();
      case 'skip': for (let q = 1; q <= N; q++) if (!has('e' + (slot + q) % N)) { slot = (slot + q) % N; break; } num(); return sheet();
    }
  });
  addEventListener('deviceorientation', onTurn); document.addEventListener('visibilitychange', onVis);
  num(); list(); strip(); if (mode === 'ext') ring(null, false);
  try { await start(); } catch (e) { fail(e); }
  if (mode === 'ext') { find(); if (!pref('tip')) { pref('tip', '1'); sheet('<h2>Start square to the front of the car</h2><p>Line up the roof and the tires, center the car, and take the first photo. Then walk to each yellow dot, keeping the car in the middle. Everything turns green when you\'re lined up.</p><p>Previews are smaller so the app stays fast. Your photos are saved in HD.</p>' + (noMotion ? '<p>' + NOM + '</p>' : '') + '<div><button class="main" data-x="sheetoff">Start</button></div>'); } else if (noMotion) toast(NOM); }
  draw();
}
// iPhones only share motion after a tap, so this runs straight from the button press.
export const askMotion = async () => { try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) return await DeviceOrientationEvent.requestPermission(); } catch (e) { console.warn(e); } return 'granted'; };
