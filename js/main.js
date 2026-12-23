import * as db from './db.js';
import { camera, askMotion, CLOSE } from './camera.js';
import { N, NAMES, STEP, target, wrap } from './geometry.js';
import { studio, picture, shrink, toBlob } from './vision.js';
import { pano } from './pano.js';
import * as pr from './photoroom.js';
import { zip, canShare, download } from './share.js';

const app = document.getElementById('app'), $ = s => app.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = [['car', 'Car'], ['suv', 'SUV'], ['truck', 'Truck'], ['van', 'Van']];
const S = { view: 'home', cars: [], car: null, photos: [], big: 'spin', bg: 'cut', spin: 0, zoom: false, q: '', cutting: null };
const urls = new Map();       // one link per picture, released when the picture changes
const url = (p, k) => { const b = p?.[k]; if (!b) return ''; const id = p.id + k, o = urls.get(id); if (o?.b === b) return o.u; if (o) URL.revokeObjectURL(o.u); const u = URL.createObjectURL(b); urls.set(id, { b, u }); return u; };
const free = () => { urls.forEach(o => URL.revokeObjectURL(o.u)); urls.clear(); };
const back = '<svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let viewer, tt;

function toast(text, btn, fn) {
  const t = document.getElementById('toast'); clearTimeout(tt); t.hidden = false; t.textContent = ''; const s = document.createElement('span'); s.textContent = text; t.append(s);
  if (btn) { const b = document.createElement('button'); b.textContent = btn; b.onclick = () => { t.hidden = true; fn(); }; t.append(b); }
  tt = setTimeout(() => t.hidden = true, btn ? 6000 : 3000);
}
const slotName = k => k === 'spin' ? 'Exterior 360' : k === 'pano' ? 'Interior 360' : k[0] === 'e' ? `${+k.slice(1) + 1}. ${NAMES[+k.slice(1)]}` : CLOSE.find(c => 'c-' + c[0] === k)?.[1] || k;
const get = k => S.photos.find(p => p.slot === k), ext = () => S.photos.filter(p => p.slot[0] === 'e').sort((a, b) => a.slot.slice(1) - b.slot.slice(1)), order = () => [...ext(), ...CLOSE.map(c => get('c-' + c[0])).filter(Boolean)];
const best = p => !S.bg || !p ? '' : S.bg === 'pro' && p.pro ? 'pro' : p.cut ? 'cut' : ''; // which background this photo shows
const show = (p, small) => { const k = best(p); return k ? url(p, small ? k + 'Thumb' : k) : url(p, small || !p?.hd ? 'thumb' : 'hd'); };
const store = async p => { const { state, ...o } = p; await db.putPhoto(o); };
const count = c => { const n = c.shots || 0; return n ? `${n} of ${N + CLOSE.length} photos` : 'Needs photos'; };

async function home() {
  viewer?.stop(); viewer = null; S.view = 'home'; S.car = null; S.photos = []; free();
  try { S.cars = (await db.cars()).sort((a, b) => b.at - a.at); } catch { app.innerHTML = '<div class="page"><h1>Storage is off</h1><p>OIM3D saves photos on your phone. Leave private browsing, then reload.</p></div>'; return; }
  if (!S.cars.length) { app.innerHTML = `<div class="page"><div class="bar"><h2>OIM3D</h2><span></span><button data-a="settings">Settings</button></div><div class="first"><h1>Photograph your first car</h1><p>Add a car, then walk around it. The camera tells you where to stand, and the photos turn into a 360 spin.</p><button class="main" data-a="new">Add a car</button></div></div>`; return; }
  const hit = S.cars.filter(c => `${c.name} ${c.stock} ${c.vin}`.toLowerCase().includes(S.q.toLowerCase()));
  const row = c => `<button class="car" data-a="open" data-id="${esc(c.id)}">${c.cover ? `<img alt="" src="${url({ id: c.id, cover: c.cover }, 'cover')}">` : '<div class="none"><svg width="54" height="26" viewBox="0 0 54 26" aria-hidden="true"><path d="M3 18V13L11 11L18 4H34L43 11L50 13V18H46A6 6 0 0 0 34 18H20A6 6 0 0 0 8 18Z" fill="currentColor"/><circle cx="14" cy="19" r="4" fill="currentColor"/><circle cx="40" cy="19" r="4" fill="currentColor"/></svg></div>'}<span><b>${esc(c.name)}</b>${c.stock ? `<small>Stock ${esc(c.stock)}</small>` : ''}<small class="st ${c.shots >= N ? 'ok' : ''}">${count(c)}</small></span></button>`;
  if (!app.querySelector('#q')) app.innerHTML = `<div class="page"><div class="bar"><h1>Cars</h1><span></span><button data-a="settings">Settings</button><button class="main" data-a="new">Add a car</button></div><input id="q" type="search" aria-label="Search cars" placeholder="Search name, stock or VIN" value="${esc(S.q)}"><div class="cars"></div></div>`;
  $('.cars').innerHTML = hit.map(row).join('') || '<p class="soft">No car matches that search.</p>';
}
function form() {
  S.view = 'form';
  app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="Back">${back}</button><h1>Add a car</h1></div><form><label for="vin">VIN</label><div class="vin"><input id="vin" name="vin" maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="17 characters"><button type="button" data-a="vin">Look up</button></div><label>Year, make and model<input id="name" name="name" required autocomplete="off" placeholder="2020 Honda Accord"></label><label>Stock number<input id="stock" name="stock" autocomplete="off"></label><fieldset><legend>Body style. This sets how far back you stand.</legend><div class="types">${TYPES.map((t, i) => `<label><input type="radio" name="type" value="${t[0]}" ${i ? '' : 'checked'}><span>${t[1]}</span></label>`).join('')}</div></fieldset><button class="main">Save and start photos</button></form></div>`;
}
function settings() {
  S.view = 'settings'; const l = pr.link();
  app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="Back">${back}</button><h1>Settings</h1></div>${l ? `<section class="sect"><h2>Photoroom is connected</h2><p class="soft">${l.sandbox ? 'Testing mode. Cutouts have a watermark.' : 'Live mode. Each cutout uses one of your Photoroom images.'}</p><div style="display:flex;gap:10px"><button data-a="recheck">Check again</button><button class="bad" data-a="unlink">Disconnect</button></div></section>` : `<form id="link"><h2>Connect Photoroom</h2><p class="soft">These come from your OIM3D project in Supabase. Your Photoroom key never goes here.</p><label>Supabase project link or ID<input id="sburl" name="url" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://yourproject.supabase.co"></label><label>Access code (your OIM_CODE)<input id="sbcode" name="code" type="password" required autocomplete="off"></label><button class="main">Connect</button></form>`}</div>`;
}
async function linkUp(url, code, b) { b.disabled = true; try { const l = await pr.connect(url, code); settings(); toast(l.sandbox ? 'Connected in testing mode' : 'Connected'); } catch (e) { toast(e.message); } finally { b.disabled = false; } }
// Photoroom runs only when asked, since every photo uses an image from the plan.
async function proAll() {
  if (S.pro) return; const c = S.car, todo = ext().filter(p => p.hd && !p.pro), total = todo.length; let n = 0, bad = 0, stop = null; const here = () => S.view === 'car' && S.car === c;
  const step = () => { S.pro = `${n} of ${total}`; if (here()) paint(); }; step();
  const work = async () => { while (todo.length && !stop && here()) { const p = todo.shift(), hd = p.hd; try { const o = await studio(hd, target(c.type, +p.slot.slice(1) * STEP, p.w / p.h, c.fit || 1), pr.cutout); if (p.hd === hd && here() && S.photos.includes(p)) { p.pro = o.cut; p.proThumb = o.cutThumb; await store(p); } } catch (e) { console.warn(p.slot, e); bad++; if (e.stop) stop = e.message; } n++; step(); } };
  await Promise.all([work(), work()]); S.pro = null; if (here()) { await saveCar(); paint(); lookBox(); } toast(stop || (bad ? `${bad} photo${bad > 1 ? 's' : ''} couldn't be cut out. Tap again to retry` : here() ? 'Photoroom cutouts are ready' : 'Photoroom stopped when you left the car'));
}
async function lookup(b) {
  const vin = $('#vin').value.trim().toUpperCase(); if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return toast('A VIN has 17 letters and numbers, with no I, O or Q');
  b.disabled = true; b.textContent = 'Looking';
  try {
    const r = (await (await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${vin}?format=json`, { signal: AbortSignal.timeout?.(12000) })).json()).Results[0]; if (!r?.Make) throw 0;
    const nice = s => s.length > 3 && s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s; $('#name').value = [r.ModelYear, nice(r.Make), r.Model].filter(Boolean).join(' ');
    const t = /pickup|truck/i.test(r.BodyClass) ? 'truck' : /van/i.test(r.BodyClass) ? 'van' : /utility|suv|crossover/i.test(r.BodyClass) ? 'suv' : 'car'; app.querySelector(`[value=${t}]`).checked = true; toast('Found it. Check the details');
  } catch { toast('Couldn\'t look that up. Type the car in instead'); } finally { b.disabled = false; b.textContent = 'Look up'; }
}
async function openCar(id, big) {
  if (S.car?.id !== id) free();
  S.car = S.cars.find(c => c.id === id); S.photos = await db.photosOf(id); S.big = big || 'spin'; S.zoom = false; S.view = 'car'; S.bg = S.bg && (S.photos.some(p => p.pro) ? 'pro' : 'cut'); carPage(); cutAll();
}
async function saveCar() { const c = S.car; if (!c) return; c.shots = order().length; const m = get(c.main) || get('e2') || ext()[0] || order()[0]; c.cover = m ? (m[best(m) + 'Thumb'] || m.thumb) : null; await db.putCar({ ...c, cover: c.cover && { type: c.cover.type, bytes: await c.cover.arrayBuffer() } }); }

function lookBox() {
  viewer?.stop(); viewer = null; const l = $('.look'), k = S.big, p = get(k), e = ext(); l.className = 'look' + (S.zoom ? ' zoom' : ''); let cap = slotName(k);
  if (k === 'spin') { if (!e.length) l.innerHTML = '<div class="empty">Walk around the car to make the 360 spin</div>'; else { l.innerHTML = '<img alt="Exterior 360" draggable="false">'; spinTo(S.spin); if (e.length > 1) cap += ': drag to spin'; } }
  else if (k === 'pano') { if (!p) l.innerHTML = '<div class="empty">Take the interior with your 360 camera, save it to this phone, then add it here</div>'; else { l.innerHTML = '<canvas aria-label="Interior 360. Drag to look around"></canvas>'; cap += ': drag to look around'; picture(p.hd).then(i => { const c = $('.look canvas'); if (c && S.big === 'pano') { viewer = pano(c, i, p.view); if (!viewer) l.innerHTML = '<div class="empty">This browser can\'t show 360 photos</div>'; } }).catch(() => toast('That 360 photo won\'t open')); } }
  else if (p) { l.innerHTML = `<img alt="${esc(cap)}" src="${show(p)}">`; if (p.blurry) cap += ' (blurry)'; else if (p.off) cap += ' (not lined up)'; }
  else l.innerHTML = '<div class="empty">Not taken yet</div>';
  if (!S.zoom) l.insertAdjacentHTML('beforeend', `<span class="cap">${esc(cap)}</span>`);
  const shot = p && k !== 'pano';
  $('.acts').innerHTML = k === 'pano' ? (p ? '<button data-a="setview" style="grid-column:span 2">Set opening view</button><button data-a="addpano">Replace</button><button class="bad" data-a="del">Delete</button>' : '<button class="main" data-a="addpano" style="grid-column:1/-1">Add 360 photo</button>')
    : k === 'spin' ? `<button class="${e.length < N ? 'main' : ''}" data-a="shoot" style="grid-column:1/-1">${!e.length ? 'Start exterior 360' : e.length < N ? `Continue, ${N - e.length} left` : 'All 16 taken'}</button>`
      : `<button data-a="one">${shot ? 'Retake' : 'Take it'}</button><button data-a="zoom" ${shot ? '' : 'disabled'}>${S.zoom ? 'Zoom out' : 'Zoom in'}</button><button data-a="main" ${shot ? '' : 'disabled'}>Set main</button><button class="bad" data-a="del" ${shot ? '' : 'disabled'}>Delete</button>`;
  $('.acts').hidden = k === 'spin' && e.length >= N;
  app.querySelectorAll('.cell').forEach(c => c.setAttribute('aria-pressed', c.dataset.k === k));
}
const spinTo = a => { S.spin = wrap(a); const i = $('.look img'); if (!i) return; const p = ext().reduce((b, q) => !b || Math.abs(wrap(+q.slot.slice(1) * STEP - S.spin)) < Math.abs(wrap(+b.slot.slice(1) * STEP - S.spin)) ? q : b, null), u = show(p, true), full = show(p); if (i.dataset.k !== p.slot + S.bg) { i.dataset.k = p.slot + S.bg; i.src = u; clearTimeout(i.t); i.t = setTimeout(() => { if (i.isConnected) i.src = full; }, 180); } };
const cell = k => { const p = get(k), busy = S.cutting === k, t = !p ? '' : k === (S.car.main || 'e2') ? '<span class="tag star">Main</span>' : p.hd ? '<span class="tag">HD ✓</span>' : ''; return `<button class="cell" data-a="big" data-k="${k}" aria-label="${esc(slotName(k))}${p ? '' : ', not taken'}">${p ? `<img alt="" src="${show(p, true)}">` + (busy ? '<span class="tag busy">Editing</span>' : t) : `<span class="soft">${k[0] === 'e' ? +k.slice(1) + 1 : esc(slotName(k))}</span>`}</button>`; };
function grids() {
  const e = ext().length, c = CLOSE.filter(q => get('c-' + q[0])).length, f = get('pano'), l = pr.link(), pn = ext().filter(p => p.pro).length;
  $('.grids').innerHTML = `<div class="seg" role="group" aria-label="Background">${(l || pn ? [['cut', 'Phone cut'], ['pro', 'Photoroom'], ['', 'Original']] : [['cut', 'Studio'], ['', 'Original']]).map(b => `<button data-a="bg" data-v="${b[0]}" aria-pressed="${S.bg === b[0]}">${b[1]}</button>`).join('')}</div>
  ${S.bg === 'pro' && e ? (S.pro ? `<p class="soft" role="status">Photoroom is working: ${S.pro}</p>` : l ? (pn < e ? `<button class="main" data-a="pro">Cut out ${e - pn} photo${e - pn > 1 ? 's' : ''} with Photoroom</button>` : '') + (l.sandbox ? '<p class="soft" style="font-size:14px">Testing mode: Photoroom adds a watermark and allows about 100 photos a day.</p>' : '') : '') : ''}
  <section class="sect"><div><h2>Exterior 360 <span class="soft">${e}/${N}</span></h2><button class="go" data-a="big" data-k="spin">Spin it</button></div><div class="grid">${[...Array(N).keys()].map(i => cell('e' + i)).join('')}</div></section>
  <section class="sect"><div><h2>Close-ups <span class="soft">${c}/${CLOSE.length}</span></h2>${c < CLOSE.length ? `<button class="go" data-a="closeups">${c ? 'Continue' : 'Start'}</button>` : ''}</div><div class="grid">${CLOSE.map(q => cell('c-' + q[0])).join('')}</div></section>
  <section class="sect"><div><h2>Interior 360</h2><button class="go" data-a="big" data-k="pano">${f ? 'Look around' : 'Add'}</button></div></section>
  <button class="main" data-a="send" ${S.photos.length ? '' : 'disabled'}>Save or share the photos</button>`;
}
function carPage() {
  const c = S.car; app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="All cars">${back}</button><div><h2>${esc(c.name)}</h2><span class="soft" style="font-size:14px">${esc([c.stock && 'Stock ' + c.stock, c.vin].filter(Boolean).join(', '))}</span></div><button class="bad" data-a="delcar">Delete car</button></div><div class="split"><div><div class="look"></div><div class="acts"></div></div><div class="grids"></div></div></div>`; grids(); lookBox();
  const l = $('.look'); let x = null; l.onpointerdown = e => { if (S.big === 'spin') { x = e.clientX; try { l.setPointerCapture(e.pointerId); } catch {} } }; l.onpointermove = e => { if (x != null) { spinTo(S.spin + (e.clientX - x) * 200 / l.clientWidth); x = e.clientX; } }; l.onpointerup = l.onpointercancel = () => x = null;
}
// Studio backgrounds are made after the camera closes, one at a time, so the phone never runs out of memory mid-shoot.
let cutRun = false;
async function cutAll() {
  if (cutRun) return; cutRun = true;
  try {
    while (S.view === 'car') {
      const p = ext().find(q => q.hd && !q.cut && !q.noCut); if (!p) break; const c = S.car; S.cutting = p.slot; paint();
      try { Object.assign(p, await studio(p.hd, target(c.type, +p.slot.slice(1) * STEP, p.w / p.h, c.fit || 1))); if (S.photos.includes(p)) await store(p); } catch (e) { console.warn(p.slot, e); p.noCut = String(e.message || e); }
      S.cutting = null; if (S.view === 'car' && S.car === c) { paint(); if (S.big === p.slot || S.big === 'spin') { const i = $('.look img'); if (i) i.dataset.k = ''; S.big === 'spin' ? spinTo(S.spin) : lookBox(); } }
    }
  } finally { cutRun = false; S.cutting = null; if (S.view === 'car') { await saveCar(); const f = ext().filter(q => q.noCut).length; if (f) toast(`${f} photo${f > 1 ? 's' : ''} kept the original background`); } }
}
const paint = () => { const y = scrollY; grids(); app.querySelectorAll('.cell').forEach(c => c.setAttribute('aria-pressed', c.dataset.k === S.big)); scrollTo(0, y); };

async function shoot(mode, only) {
  const motion = askMotion(); viewer?.stop(); viewer = null; S.view = 'cam'; document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock?.('landscape')).catch(() => {}); const noMotion = await motion !== 'granted';
  navigator.storage?.persist?.().catch(() => {}); const c = S.car;
  await camera({ root: app, car: c, photos: S.photos, mode, only, toast, noMotion, save: async p => { delete p.cut; delete p.cutThumb; delete p.pro; delete p.proThumb; delete p.noCut; await store(p); await saveCar(); },
    thumbs: () => S.photos.filter(p => p.slot !== 'pano').sort((a, b) => b.at - a.at).map(p => `<button class="cell" data-open="${p.slot}" aria-label="${esc(slotName(p.slot))}"><img alt="" src="${url(p, 'thumb')}"><span class="tag ${p.hd && (!p.state || p.state === 'ok') ? '' : p.state === 'busy' ? 'busy' : 'wait'}">${p.hd && (!p.state || p.state === 'ok') ? 'HD ✓' : p.state === 'busy' ? 'Saving HD' : 'Preview'}</span></button>`).join(''),
    done: to => { screen.orientation?.unlock?.(); S.view = 'car'; S.big = to || (mode === 'ext' ? 'spin' : S.big); S.zoom = false; carPage(); cutAll(); } });
}
async function addPano() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); i.onchange = async () => {
    const f = i.files[0]; if (!f) return; try {
      const im = await picture(f), W = im.naturalWidth, H = im.naturalHeight; if (Math.abs(W / H - 2) > .03) return toast('That isn\'t a full 360 photo. It should be twice as wide as it is tall');
      toast('Adding the 360 photo'); const hd = await toBlob(shrink(im, W, H, 6144), .9), p = { id: S.car.id + '/pano', car: S.car.id, slot: 'pano', at: Date.now(), hd, thumb: await toBlob(shrink(im, W, H, 480), .8), view: { yaw: 0, pitch: 0, fov: 1.35 } };
      await store(p); S.photos = S.photos.filter(q => q.slot !== 'pano').concat(p); S.big = 'pano'; grids(); lookBox(); toast('Drag to the view buyers should see first');
    } catch (e) { toast(e.message || 'That photo couldn\'t be added'); } }; i.click();
}
async function send(b) {
  b.disabled = true; const base = S.car.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'car', list = [], m = S.car.main || 'e2', all = order().sort((a, z) => (z.slot === m) - (a.slot === m)); let n = 0;
  for (const p of all) { const blob = p[best(p)] || p.hd; if (blob) list.push({ name: `${base}-${String(++n).padStart(2, '0')}-${p.slot[0] === 'e' ? 'exterior' : p.slot.slice(2)}.jpg`, blob }); } const f = get('pano'); if (f) list.push({ name: `${base}-interior-360.jpg`, blob: f.hd });
  try { const files = list.map(o => new File([o.blob], o.name, { type: 'image/jpeg' })); if (matchMedia('(pointer:coarse)').matches && canShare(files)) await navigator.share({ files }); else { download(await zip(list), base + '-photos.zip'); toast(`${list.length} photos saved in one zip file`); } }
  catch (e) { if (e.name !== 'AbortError') { download(await zip(list), base + '-photos.zip'); toast(`${list.length} photos saved in one zip file`); } } finally { b.disabled = false; }
}
const acts = {
  home, settings, pro: proAll, unlink: () => { pr.unlink(); settings(); }, recheck: b => { const l = pr.link(); linkUp(l.url, l.code, b); }, new: form, vin: lookup, addpano: addPano, send, open: b => openCar(b.dataset.id), big: b => { S.big = b.dataset.k; S.zoom = false; lookBox(); if (innerWidth < 820) scrollTo({ top: 0 }); },
  shoot: () => shoot('ext'), closeups: () => shoot('close'), one: () => shoot(S.big[0] === 'e' ? 'ext' : 'close', S.big), bg: b => { S.bg = b.dataset.v; paint(); lookBox(); }, zoom: () => { S.zoom = !S.zoom; lookBox(); if (S.zoom) { const l = $('.look'); l.scrollTo(l.clientWidth * .8, l.clientHeight * .7); } },
  main: async () => { S.car.main = S.big; await saveCar(); paint(); toast('This is now the main photo'); },
  setview: async () => { const p = get('pano'); if (!viewer || !p) return; p.view = viewer.get(); await store(p); toast('Opening view saved'); },
  del: async () => { const p = get(S.big), k = S.big; if (!p) return; S.photos = S.photos.filter(q => q !== p); await db.delPhoto(p.id); await saveCar(); grids(); lookBox(); const c = S.car; toast(`${slotName(k)} deleted`, 'Undo', async () => { await store(p); if (S.car === c) { S.photos.push(p); await saveCar(); grids(); lookBox(); } }); },
  delcar: b => { if (b.dataset.sure) { const c = S.car; db.delCar(c.id).then(() => { home(); toast(c.name + ' deleted'); }); } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete car'; } }, 4000); } }
};
app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) acts[b.dataset.a]?.(b); });
app.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; home(); } });
app.addEventListener('submit', async e => { e.preventDefault(); const f = new FormData(e.target); if (e.target.id === 'link') { const u = pr.address(f.get('url')); return u ? linkUp(u, f.get('code').trim(), e.target.querySelector('.main')) : toast('That doesn\'t look like a Supabase project link'); } const c = { id: crypto.randomUUID?.() || String(Date.now()), at: Date.now(), name: f.get('name').trim(), vin: f.get('vin').trim().toUpperCase(), stock: f.get('stock').trim(), type: f.get('type'), shots: 0 }; S.cars.unshift(c); S.car = c; S.photos = []; S.big = 'spin'; free(); const go = shoot('ext'); await db.putCar(c); await go; });
addEventListener('unhandledrejection', e => console.error(e.reason));
home();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
