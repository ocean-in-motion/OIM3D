import * as db from './db.js';
import { camera, askMotion, SHOTS as CLOSE } from './camera.js';
import { N, NAMES, STEP, wrap, plateFor } from './geometry.js';
import { cutout, place, picture, shrink, toBlob } from './vision.js';
import * as rm from './room.js';
import * as st from './sites.js';
import { spinner } from './spin.js';
import { morph } from './morph.js';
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
const turned = p => { const s = +p.slot.slice(1) * STEP; return Math.abs(wrap((p.th ?? s) - s)) < 14 ? p.th ?? s : s; }; // where the camera really stood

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

const blank = '<div class="none"><svg width="54" height="26" viewBox="0 0 54 26" aria-hidden="true"><path d="M3 18V13L11 11L18 4H34L43 11L50 13V18H46A6 6 0 0 0 34 18H20A6 6 0 0 0 8 18Z" fill="currentColor"/><circle cx="14" cy="19" r="4" fill="currentColor"/><circle cx="40" cy="19" r="4" fill="currentColor"/></svg></div>';
async function home() {
  viewer?.stop(); viewer = null; if (S.view !== 'home') { S.car = null; S.photos = []; free(); } S.view = 'home';
  try { S.cars = (await db.cars()).sort((a, b) => b.at - a.at); S.sites = await st.all(); } catch (e) { app.innerHTML = `<div class="page"><h1>Storage is off</h1><p>${esc(/tabs/.test(e?.message) ? e.message : 'OIM3D saves photos on your phone. Leave private browsing, then reload.')}</p></div>`; return; }
  const site = S.sites.list.find(x => x.id === S.sites.on) || null; if (S.onSite !== (site?.id || null)) { S.onSite = site?.id || null; S.remote = site ? await st.saved(site) : []; S.pulled = 0; }
  if (S.view !== 'home') return;
  if (!S.cars.length && !site) { app.innerHTML = `<div class="page"><div class="bar"><h2>OIM3D</h2><span></span><button data-a="settings">Settings</button></div><div class="first"><h1>Photograph your first car</h1><p>Add a car, then walk around it. Match the lines and the example picture, and your photos turn into a 360 spin.</p><button class="main" data-a="new">Add a car</button><button data-a="settings">Connect a dealer site</button></div></div>`; return; }
  if (!app.querySelector('#q')) app.innerHTML = `<div class="page"><div class="bar"><h1>Cars</h1><span></span><button data-a="settings">Settings</button><button class="main" data-a="new">Add a car</button></div><div id="dealer"></div><input id="q" type="search" aria-label="Search cars" placeholder="Search name, stock or VIN" value="${esc(S.q)}"><div class="cars"></div></div>`;
  rows(site); if (site && Date.now() - S.pulled > 60000) pull(site);
}
function rows(site) {
  if (S.view !== 'home') return; site ||= S.sites.list.find(x => x.id === S.sites.on) || null; const mine = new Map(S.cars.filter(c => c.remote && c.site === site?.id).map(c => [c.remote, c])), seen = new Set(S.remote.map(r => r.id));
  const list = [...S.cars.filter(c => !(c.remote && c.site === site?.id && seen.has(c.remote)) && (!c.site || c.site === site?.id)).map(c => ({ c })), ...S.remote.map(r => ({ r, c: mine.get(r.id) }))], q = S.q.toLowerCase();
  const row = ({ c, r }) => { const pic = c?.cover ? url({ id: c.id, cover: c.cover }, 'cover') : r?.thumb || '', have = c?.shots || 0, unsent = have && (!c.sentAt || c.touched > c.sentAt), n = r?.photos || 0, [t, ok] = have && unsent ? [`${have} of ${N + CLOSE.filter(q => !q[3]).length} photos, ${site ? 'not sent yet' : 'on this phone'}`, 0] : r ? n > 1 ? [`${n} photos on the site${r.spin > 3 ? ' with 360' : ''}`, 1] : ['Needs photos', 0] : have ? [`${have} photos sent`, 1] : ['Needs photos', 0]; return `<button class="car" data-a="${c ? 'open' : 'openr'}" data-id="${esc(c ? c.id : r.id)}">${pic ? `<img alt="" loading="lazy" decoding="async" src="${esc(pic)}">` : blank}<span><b>${esc(r?.name || c.name)}</b><small>${esc([(r?.stock || c?.stock) && 'Stock ' + (r?.stock || c.stock), r && r.status !== 'publish' && 'Draft', !r && site && 'New'].filter(Boolean).join(', '))}</small><small class="st ${ok ? 'ok' : ''}">${t}</small></span></button>`; };
  const hit = list.filter(({ c, r }) => `${r?.name || ''} ${r?.stock || ''} ${r?.vin || ''} ${c?.name || ''} ${c?.stock || ''} ${c?.vin || ''}`.toLowerCase().includes(q));
  morph($('.cars'), hit.map(row).join('') || `<p class="soft">${q ? 'No car matches that search.' : S.pulling ? 'Getting the cars from the site' : 'No cars yet. Add one to start.'}</p>`);
  morph($('#dealer'), site ? `<div class="deal">${S.sites.list.length > 1 ? `<select id="siteon" aria-label="Dealer">${S.sites.list.map(x => `<option value="${esc(x.id)}" ${x.id === site.id ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</select>` : `<b>${esc(site.n)}</b>`}<span class="soft">${S.pulling ? 'Updating' : S.pullErr ? esc(S.pullErr) : `${S.remote.length} car${S.remote.length === 1 ? '' : 's'} on the site`}</span><button data-a="pull" ${S.pulling ? 'disabled' : ''}>Refresh</button></div>` : '');
}
async function pull(site) {
  if (S.pulling) return; S.pulling = true; S.pullErr = ''; rows(site); try { const c = await st.pull(site); if (S.onSite === site.id) { S.remote = c; S.pulled = Date.now(); } } catch (e) { S.pullErr = e.message; } S.pulling = false; rows();
}
async function openRemote(id) { // a car that's already on the dealer's site
  const r = S.remote.find(x => String(x.id) === String(id)), c = { id: `r-${S.onSite}-${r.id}`, at: Date.now(), name: r.name, vin: r.vin, stock: r.stock, type: st.guess(r.name), shots: 0, site: S.onSite, remote: r.id, edit: r.edit, link: r.link, rstatus: r.status }; S.cars.unshift(c); await db.putCar(c); await openCar(c.id);
}
function form() {
  S.view = 'form';
  app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="Back">${back}</button><h1>Add a car</h1></div><form><label for="vin">VIN</label><div class="vin"><input id="vin" name="vin" maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="17 characters"><button type="button" data-a="vin">Look up</button></div><label>Year, make and model<input id="name" name="name" required autocomplete="off" placeholder="2020 Honda Accord"></label><label>Stock number<input id="stock" name="stock" autocomplete="off"></label><fieldset><legend>Body style. This sets how far back you stand.</legend><div class="types">${TYPES.map((t, i) => `<label><input type="radio" name="type" value="${t[0]}" ${i ? '' : 'checked'}><span>${t[1]}</span></label>`).join('')}</div></fieldset><button class="main">Save and start photos</button></form></div>`;
}
async function settings() {
  const l = pr.link(), sites = await st.all(), on = sites.list.find(x => x.id === sites.on); S.view = 'settings'; rm.use(on?.id);
  app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="Back">${back}</button><h1>Settings</h1></div><section class="sect"><h2>Dealer sites</h2>${sites.list.map(x => `<div class="deal"><b>${esc(x.n)}</b><span class="soft">${esc(new URL(x.u).host)}</span><button class="bad" data-a="dropsite" data-id="${esc(x.id)}">Disconnect</button></div>`).join('')}<form id="site"><p class="soft">On the dealer's WordPress site, open OIM3D and choose Make a connection. Scan the code with this phone, or paste the link here.</p><div class="vin"><input id="sitelink" name="code" required autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Connection link" placeholder="Paste the connection link"><button class="${sites.list.length ? '' : 'main'}">Connect</button></div></form></section><section class="sect" id="room"></section>${l ? `<section class="sect"><h2>Photoroom is connected</h2><p class="soft">${l.sandbox ? 'Testing mode. Cutouts have a watermark.' : 'Live mode. Each cutout uses one of your Photoroom images.'}</p><div style="display:flex;gap:10px"><button data-a="recheck">Check again</button><button class="bad" data-a="unlink">Disconnect</button></div></section>` : `<form id="link"><h2>Connect Photoroom</h2><p class="soft">These come from your OIM3D project in Supabase. Your Photoroom key never goes here.</p><label>Supabase project link or ID<input id="sburl" name="url" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://yourproject.supabase.co"></label><label>Access code (your OIM_CODE)<input id="sbcode" name="code" type="password" required autocomplete="off"></label><button class="main">Connect</button></form>`}</div>`; showroom();
}
function join(o) { // always ask, so a link can't quietly point someone's photos at another site
  S.view = 'join'; app.innerHTML = `<div class="page"><div class="first"><h1>Connect to ${esc(o.n)}?</h1><p>OIM3D will show the cars on <b>${esc(o.host)}</b> and send your photos there.</p><button class="main" data-a="joinyes">Connect</button><button data-a="home">Not now</button></div></div>`; S.join = o;
}
async function showroom() {
  const box = $('#room'); if (!box) return; const o = await rm.settings(), on = await st.active();
  morph(box, `<h2>Showroom${on ? ' for ' + esc(on.n) : ''}</h2><p class="soft">Every exterior photo is placed in this room, with your logo on the wall.</p><div class="roomview"><canvas width="1024" height="576" aria-label="Showroom preview"></canvas></div><div class="seg" role="group" aria-label="Room">${rm.ROOMS.map(r => `<button data-a="roomset" data-k="room" data-v="${r[0]}" aria-pressed="${o.room === r[0]}">${r[1]}</button>`).join('')}</div><div class="two"><button class="${o.logo ? '' : 'main'}" data-a="logo">${o.logo ? 'Change logo' : 'Upload logo'}</button><button class="bad" data-a="nologo" ${o.logo ? '' : 'disabled'}>Remove logo</button></div>${o.logo ? `<div class="seg" role="group" aria-label="Logo size">${rm.SIZES.map(r => `<button data-a="roomset" data-k="size" data-v="${r[0]}" aria-pressed="${o.size === r[0]}">${r[1]}</button>`).join('')}</div>` : ''}`);
  try { const r = await rm.room(), c = $('#room canvas'); c?.getContext('2d').drawImage(r.pic, 0, 0, 1024, 576); } catch (e) { toast(e.message); }
}
function logo() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml,image/*' }); i.onchange = async () => { const f = i.files[0]; if (!f) return; try { await rm.save({ logo: await rm.readLogo(f), stamp: Date.now() }); await showroom(); toast('Logo is on the wall'); } catch (e) { toast(e.message || 'That logo couldn\'t be used'); } }; i.click();
}
async function linkUp(url, code, b) { b.disabled = true; try { const l = await pr.connect(url, code); settings(); toast(l.sandbox ? 'Connected in testing mode' : 'Connected'); } catch (e) { toast(e.message); } finally { b.disabled = false; } }
// Photoroom runs only when asked, since every photo uses an image from the plan.
async function proAll() {
  if (S.pro) return; const c = S.car, todo = ext().filter(p => p.hd && !p.proSrc), total = todo.length, wm = !!pr.link()?.sandbox; let n = 0, bad = 0, stop = null; const here = () => S.view === 'car' && S.car === c;
  const step = () => { S.pro = `${n} of ${total}`; if (here()) paint(); }; step();
  const work = async () => { while (todo.length && !stop && here()) { const p = todo.shift(), hd = p.hd; try { const o = await cutout(hd, pr.cutout); if (p.hd === hd && here() && S.photos.includes(p)) { p.proSrc = o.src; p.proAt = { at: o.at, box: o.box, wm }; await dress(p, 'pro'); await store(p); } } catch (e) { console.warn(p.slot, e); bad++; if (e.stop) stop = e.message; } n++; step(); } };
  await Promise.all([work(), work()]); S.pro = null; if (here()) { await saveCar(); paint(); refresh(); } toast(stop || (bad ? `${bad} photo${bad > 1 ? 's' : ''} couldn't be cut out. Tap again to retry` : here() ? 'Photoroom cutouts are ready' : 'Photoroom stopped when you left the car'));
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
  free();
  S.car = S.cars.find(c => c.id === id); S.photos = await db.photosOf(id); S.big = big || 'spin'; S.zoom = false; S.view = 'car'; S.site = S.car.site ? await st.byId(S.car.site) : await st.active(); rm.use(S.site?.id); S.bg = S.bg && (S.photos.some(p => p.pro) ? 'pro' : 'cut'); carPage(); cutAll();
}
async function saveCar() { const c = S.car; if (!c) return; c.shots = order().length; const m = get(c.main) || get('e2') || ext()[0] || order()[0]; c.cover = m ? (m[best(m) + 'Thumb'] || m.thumb) : null; c.touched = c.touched || Date.now(); await db.putCar({ ...c, cover: c.cover && { type: c.cover.type, bytes: await c.cover.arrayBuffer() } }); }

function lookBox() {
  viewer?.stop(); viewer = null; const l = $('.look'), k = S.big, p = get(k), e = ext(); l.className = 'look' + (S.zoom ? ' zoom' : ''); let cap = slotName(k);
  if (k === 'spin') { if (!e.length) l.innerHTML = '<div class="empty">Walk around the car to make the 360 spin</div>'; else { l.innerHTML = '<canvas aria-label="Exterior 360. Drag to spin"></canvas>'; viewer = spinner($('.look canvas'), frames(), { angle: S.spin, moved: a => { S.spin = a; } }); if (e.length > 1) cap += ': drag to spin'; } }
  else if (k === 'pano') { if (!p) l.innerHTML = '<div class="empty">Take the interior with your 360 camera, save it to this phone, then add it here</div>'; else { l.innerHTML = '<canvas data-pano aria-label="Interior 360. Drag to look around"></canvas>'; cap += ': drag to look around'; picture(p.hd).then(i => { const c = $('.look canvas'); if (c && S.big === 'pano') { viewer = pano(c, i, p.view); if (!viewer) l.innerHTML = '<div class="empty">This browser can\'t show 360 photos</div>'; } }).catch(() => toast('That 360 photo won\'t open')); } }
  else if (p) { l.innerHTML = `<img alt="${esc(cap)}" src="${show(p)}">`; if (p.blurry) cap += ' (blurry)'; }
  else l.innerHTML = '<div class="empty">Not taken yet</div>';
  if (!S.zoom) l.insertAdjacentHTML('beforeend', `<span class="cap">${esc(cap)}</span>`);
  const shot = p && k !== 'pano';
  $('.acts').innerHTML = k === 'pano' ? (p ? '<button data-a="setview" style="grid-column:span 2">Set opening view</button><button data-a="addpano">Replace</button><button class="bad" data-a="del">Delete</button>' : '<button class="main" data-a="addpano" style="grid-column:1/-1">Add 360 photo</button>')
    : k === 'spin' ? `<button class="${e.length < N ? 'main' : ''}" data-a="shoot" style="grid-column:1/-1">${!e.length ? 'Start exterior 360' : e.length < N ? `Continue, ${N - e.length} left` : 'All 16 taken'}</button>`
      : `<button data-a="one">${shot ? 'Retake' : 'Take it'}</button><button data-a="zoom" ${shot ? '' : 'disabled'}>${S.zoom ? 'Zoom out' : 'Zoom in'}</button><button data-a="main" ${shot ? '' : 'disabled'}>Set main</button><button class="bad" data-a="del" ${shot ? '' : 'disabled'}>Delete</button>`;
  $('.acts').hidden = k === 'spin' && e.length >= N;
  app.querySelectorAll('.cell').forEach(c => c.setAttribute('aria-pressed', c.dataset.k === k));
}
const frames = () => ext().map(p => ({ a: +p.slot.slice(1) * STEP, blob: p[best(p)] || p.hd || p.thumb, small: p[best(p) + 'Thumb'] || p.thumb }));
// After an edit, update the big picture without restarting it.
const refresh = () => { if (S.big === 'spin' && viewer?.update) return viewer.update(frames()); const p = get(S.big), i = $('.look > img'); if (p && i) { const u = show(p); if (i.src !== u) i.src = u; } else if (S.big === 'spin') lookBox(); };
const cell = k => { const p = get(k), busy = S.cutting === k, t = !p ? '' : k === (S.car.main || 'e2') ? '<span class="tag star">Main</span>' : p.blurry ? '<span class="tag busy">Blurry</span>' : p.hd ? '<span class="tag">HD ✓</span>' : ''; return `<button class="cell" data-a="big" data-k="${k}" aria-pressed="${S.big === k}" aria-label="${esc(slotName(k))}${p ? '' : ', not taken'}">${p ? `<img alt="" src="${show(p, true)}">` + (busy ? '<span class="tag busy">Editing</span>' : t) : `<span class="soft">${k[0] === 'e' ? +k.slice(1) + 1 : esc(slotName(k))}</span>`}</button>`; };
function grids() {
  const e = ext().length, f = get('pano'), l = pr.link(), pn = ext().filter(p => p.proSrc).length;
  morph($('.grids'), `<div class="seg" role="group" aria-label="Background">${(l || pn ? [['cut', 'Phone cut'], ['pro', 'Photoroom'], ['', 'Original']] : [['cut', 'Showroom'], ['', 'Original']]).map(b => `<button data-a="bg" data-v="${b[0]}" aria-pressed="${S.bg === b[0]}">${b[1]}</button>`).join('')}</div>
  ${S.bg === 'pro' && e ? (S.pro ? `<p class="soft" role="status">Photoroom is working: ${S.pro}</p>` : l ? (pn < e ? `<button class="main" data-a="pro">Cut out ${e - pn} photo${e - pn > 1 ? 's' : ''} with Photoroom</button>` : '') + (l.sandbox ? '<p class="soft" style="font-size:14px">Testing mode: Photoroom adds a watermark and allows about 100 photos a day.</p>' : '') : '') : ''}
  <section class="sect"><div><h2>Exterior 360 <span class="soft">${e}/${N}</span></h2><span class="two-b">${e ? '<button class="over" data-a="redo" data-g="ext">Start over</button>' : ''}<button class="go" data-a="big" data-k="spin">Spin it</button></span></div><div class="grid">${[...Array(N).keys()].map(i => cell('e' + i)).join('')}</div></section>
  ${['out', 'in'].map(g => { const all = CLOSE.filter(q => q[2] === g && (!q[3] || get('c-' + q[0]))), c = all.filter(q => get('c-' + q[0])).length; return `<section class="sect"><div><h2>${BATCH[g]} <span class="soft">${c}/${all.length}</span></h2><span class="two-b">${c ? `<button class="over" data-a="redo" data-g="${g}">Start over</button>` : ''}${c < all.length ? `<button class="go" data-a="closeups" data-g="${g}">${c ? 'Continue' : 'Start'}</button>` : ''}</span></div><div class="grid">${all.map(q => cell('c-' + q[0])).join('')}</div></section>`; }).join('')}
  <section class="sect"><div><h2>Interior 360</h2><span class="two-b">${f ? '<button class="over" data-a="redo" data-g="pano">Start over</button>' : ''}<button class="go" data-a="big" data-k="pano">${f ? 'Look around' : 'Add'}</button></span></div></section>
  ${upBox()}<button data-a="send" ${S.photos.length ? '' : 'disabled'}>Save or share the photos</button>`);
}
const pack = () => { const l = order().filter(p => p.hd).map(p => { const k = p.slot[0] === 'e' ? best(p) : ''; return { slot: p.slot, label: slotName(p.slot).replace(/^\d+\. /, ''), sig: [k, k && p[k + 'Look'], p.at].join('|'), blob: k ? p[k] : p.hd, shrink: !k }; }), f = get('pano'); if (f) l.push({ slot: 'pano', label: 'Interior 360', sig: String(f.at), blob: f.hd }); return l; };
function upBox() {
  const t = S.site, c = S.car, l = pack(); if (!t) return '<button data-a="settings">Connect a dealer site</button>'; const sent = c.sent || {}, fresh = !c.sentAt || c.touched > c.sentAt || l.some(p => sent[p.slot]?.sig !== p.sig) || Object.keys(sent).some(k => !l.some(p => p.slot === k));
  return `<section class="sect up"><div><h2>${esc(t.n)}</h2><span class="soft">${!c.remote ? 'New car' : c.rstatus && c.rstatus !== 'publish' ? 'Draft' : 'On the site'}</span></div>${S.up ? `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${S.up[1]}" aria-valuenow="${S.up[0]}"><i style="transform:scaleX(${S.up[1] ? S.up[0] / S.up[1] : 1})"></i></div><p class="soft">${S.up[0] < S.up[1] ? `Sending ${S.up[0] + 1} of ${S.up[1]}` : 'Putting them on the page'}</p>` : `<button class="${fresh ? 'main' : ''}" data-a="up" ${!l.length || !fresh || S.cutting || S.pro ? 'disabled' : ''}>${!l.length ? 'Take photos to send' : S.cutting || S.pro ? 'Finishing the backgrounds' : !fresh ? 'Everything is on the site' : c.remote ? `Send ${l.length} photos` : `Send as a new draft`}</button>`}${c.edit ? `<a class="btn" href="${esc(c.edit)}" target="_blank" rel="noopener">Edit details on the site</a>` : ''}</section>`;
}
async function upload() {
  const c = S.car, t = S.site, l = pack(); if (S.up || !t || !l.length) return; if (S.bg === 'pro' && ext().some(p => p.pro && p.proAt?.wm)) return toast('These have Photoroom\'s test watermark. Choose Phone cut or Original first');
  const here = () => S.view === 'car' && S.car === c, show = () => here() && paint(), at = Date.now(), m = l.some(p => p.slot === c.main) ? c.main : l.some(p => p.slot === 'e2') ? 'e2' : l[0].slot;
  S.up = [0, l.length]; show();
  try { const r = await st.send(t, c, l, { main: m, view: get('pano')?.view, keep: async () => { await saveOne(c); }, step: (n, k) => { S.up = [n, k]; show(); } }); if (c.touched > at) c.touched = Date.now(); else c.touched = at; await saveOne(c); S.pulled = 0; toast(r.existed ? 'That car was already on the site, so the photos went there' : r.status === 'publish' ? 'Photos are live on the site' : 'Sent. The car is a draft until you publish it on the site'); }
  catch (e) { toast(e.message); } finally { S.up = null; show(); }
}
const saveOne = async c => db.putCar({ ...c, cover: c.cover && { type: c.cover.type, bytes: await c.cover.arrayBuffer() } });
function carPage() {
  const c = S.car; app.innerHTML = `<div class="page"><div class="bar"><button class="sq" data-a="home" aria-label="All cars">${back}</button><div><h2>${esc(c.name)}</h2><span class="soft" style="font-size:14px">${esc([c.stock && 'Stock ' + c.stock, c.vin].filter(Boolean).join(', '))}</span></div><select id="body" aria-label="Body style">${TYPES.map(t => `<option value="${t[0]}" ${t[0] === c.type ? 'selected' : ''}>${t[1]}</option>`).join('')}</select><button class="bad" data-a="delcar">Delete</button></div><div class="split"><div><div class="look"></div><div class="acts"></div></div><div class="grids"></div></div></div>`; grids(); lookBox();
}
// Stand one photo in the current showroom. Fast, and it never uses up a cutout.
async function dress(p, kind, r) {
  r ||= await rm.room(plateFor(S.car.type)); const src = p[kind + 'Src'], o = await place({ hd: p.hd, cut: { src, ...p[kind + 'At'] }, shape: kind === 'pro' && p.proAt.wm && p.cutSrc ? { src: p.cutSrc, ...p.cutAt } : null, pro: kind === 'pro', type: S.car.type, angle: turned(p), fit: S.car.fit || 1, room: r });
  p[kind] = o.full; p[kind + 'Thumb'] = o.thumb; p[kind + 'Look'] = r.key;
}
// Backgrounds are made after the camera closes, one at a time, so the phone never runs out of memory mid-shoot.
let cutRun = false;
async function cutAll() {
  if (cutRun) return; cutRun = true; let r;
  try {
    r = await rm.room(plateFor(S.car.type));
    for (const p of ext()) if (p.pro && !p.proSrc) { delete p.pro; delete p.proThumb; } // from before the showroom, so it has no floor to stand on
    while (S.view === 'car') {
      const c = S.car, all = ext(); r = await rm.room(plateFor(c.type)); const order = S.bg === 'pro' ? ['pro', 'cut'] : ['cut', 'pro'], job = order.flatMap(k => all.filter(q => q.hd && !q['no' + k] && (k === 'cut' ? !q.cutSrc || q.cutLook !== r.key : q.proSrc && q.proLook !== r.key)).map(q => [q, k]))[0]; if (!job) break; const [p, kind] = job; S.cutting = p.slot; paint();
      try { if (kind === 'cut' && !p.cutSrc) { const o = await cutout(p.hd); p.cutSrc = o.src; p.cutAt = { at: o.at, box: o.box }; } await dress(p, kind, r); if (S.photos.includes(p)) await store(p); } catch (e) { console.warn(p.slot, e); p['no' + kind] = String(e.message || e); }
      S.cutting = null; if (S.view === 'car' && S.car === c) { paint(); refresh(); }
    }
  } catch (e) { toast(e.message || 'The showroom didn\'t load'); } finally { cutRun = false; S.cutting = null; if (S.view === 'car') { await saveCar(); paint(); const f = ext().filter(q => q.nocut && !q.cut).length; if (f) toast(`${f} photo${f > 1 ? 's' : ''} kept the original background`); } }
}
const paint = () => grids();

async function shoot(mode, only, group, fresh) {
  const motion = askMotion(); viewer?.stop(); viewer = null; S.view = 'cam'; document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock?.('landscape')).catch(() => {}); const noMotion = await motion !== 'granted', back = S.photos, fit = S.car.fit; let old = null; if (fresh) { old = inBatch(fresh); S.photos = S.photos.filter(p => !old.includes(p)); if (fresh === 'ext') delete S.car.fit; } if (only && mode === 'close') group = CLOSE.find(q => 'c-' + q[0] === only)?.[2];
  navigator.storage?.persist?.().catch(() => {}); const c = S.car;
  await camera({ root: app, car: c, photos: S.photos, mode, only, group, toast, noMotion, save: async p => { if (old) { const gone = old.filter(o => !S.photos.some(q => q.id === o.id)); old = null; await Promise.all(gone.map(o => db.delPhoto(o.id))); } c.touched = Date.now(); for (const k of ['cut', 'pro']) for (const q of ['', 'Thumb', 'Src', 'At', 'Look']) delete p[k + q]; delete p.nocut; delete p.nopro; await store(p); await saveCar(); },
    thumbs: () => S.photos.filter(p => p.slot !== 'pano').sort((a, b) => b.at - a.at).map(p => `<button class="cell" data-open="${p.slot}" aria-label="${esc(slotName(p.slot))}"><img alt="" src="${url(p, 'thumb')}"><span class="tag ${p.blurry && p.state !== 'busy' ? 'busy' : p.hd && (!p.state || p.state === 'ok') ? '' : p.state === 'busy' ? 'busy' : 'wait'}">${p.blurry && p.state !== 'busy' ? 'Blurry' : p.hd && (!p.state || p.state === 'ok') ? 'HD ✓' : p.state === 'busy' ? 'Saving HD' : 'Preview'}</span></button>`).join(''),
    done: to => { if (old) { S.photos = back; if (fit) S.car.fit = fit; } screen.orientation?.unlock?.(); S.view = 'car'; S.big = to || (mode === 'ext' ? 'spin' : S.big); S.zoom = false; carPage(); cutAll(); } });
}
// The four batches. Each one can be started over without touching the others.
const BATCH = { ext: 'Exterior 360', out: 'Exterior close-ups', in: 'Interior close-ups', pano: 'Interior 360' };
const inBatch = g => S.photos.filter(p => g === 'ext' ? p.slot[0] === 'e' : g === 'pano' ? p.slot === 'pano' : CLOSE.some(q => q[2] === g && 'c-' + q[0] === p.slot));
const closeAsk = () => document.getElementById('ask')?.remove();
function ask(g) {
  closeAsk(); const n = inBatch(g).length, d = document.createElement('div'); d.id = 'ask'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Start over');
  d.innerHTML = `<div><h2>Start over with ${BATCH[g][0].toLowerCase() + BATCH[g].slice(1)}?</h2><p>${g === 'pano' ? 'Your current one stays until you choose a new photo.' : `Your ${n} photo${n > 1 ? 's' : ''} will be replaced. ${n > 1 ? 'They stay' : 'It stays'} until you take the first new one, so you can still back out.`} The other batches won't change.${S.car.sentAt ? ' The site keeps its photos until you send again.' : ''}</p><button class="main" data-a="redoyes" data-g="${g}">Start over</button><button data-a="redono">Keep them</button></div>`;
  d.onclick = e => { if (e.target === d) closeAsk(); }; d.onkeydown = e => { if (e.key === 'Escape') closeAsk(); }; app.append(d); d.querySelector('[data-a=redono]').focus();
}
async function addPano() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' }); i.onchange = async () => {
    const f = i.files[0]; if (!f) return; try {
      const im = await picture(f), W = im.naturalWidth, H = im.naturalHeight; if (Math.abs(W / H - 2) > .03) return toast('That isn\'t a full 360 photo. It should be twice as wide as it is tall');
      toast('Adding the 360 photo'); const hd = await toBlob(shrink(im, W, H, 6144), .9), p = { id: S.car.id + '/pano', car: S.car.id, slot: 'pano', at: Date.now(), hd, thumb: await toBlob(shrink(im, W, H, 480), .8), view: { yaw: 0, pitch: 0, fov: 1.35 } };
      await store(p); S.photos = S.photos.filter(q => q.slot !== 'pano').concat(p); S.car.touched = Date.now(); await saveCar(); S.big = 'pano'; grids(); lookBox(); toast('Drag to the view buyers should see first');
    } catch (e) { toast(e.message || 'That photo couldn\'t be added'); } }; i.click();
}
async function send(b) {
  b.disabled = true; const base = S.car.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'car', list = [], m = S.car.main || 'e2', all = order().sort((a, z) => (z.slot === m) - (a.slot === m)); let n = 0;
  for (const p of all) { const blob = p[best(p)] || p.hd; if (blob) list.push({ name: `${base}-${String(++n).padStart(2, '0')}-${p.slot[0] === 'e' ? 'exterior' : p.slot.slice(2)}.jpg`, blob }); } const f = get('pano'); if (f) list.push({ name: `${base}-interior-360.jpg`, blob: f.hd });
  try { const files = list.map(o => new File([o.blob], o.name, { type: 'image/jpeg' })); if (matchMedia('(pointer:coarse)').matches && canShare(files)) await navigator.share({ files }); else { download(await zip(list), base + '-photos.zip'); toast(`${list.length} photos saved in one zip file`); } }
  catch (e) { if (e.name !== 'AbortError') { download(await zip(list), base + '-photos.zip'); toast(`${list.length} photos saved in one zip file`); } } finally { b.disabled = false; }
}
const acts = {
  home, settings, up: upload, pull: () => { S.pulled = 0; pull(S.sites.list.find(x => x.id === S.sites.on)); }, openr: b => openRemote(b.dataset.id), dropsite: async b => { await st.drop(b.dataset.id); settings(); }, joinyes: async b => { b.disabled = true; try { const s = await st.connect(S.join); S.onSite = undefined; await home(); toast(`${s.n} is connected`); } catch (e) { toast(e.message); b.disabled = false; } }, logo, nologo: async () => { await rm.save({ logo: null, stamp: Date.now() }); showroom(); }, roomset: async b => { await rm.save({ [b.dataset.k]: b.dataset.v }); showroom(); }, pro: proAll, unlink: () => { pr.unlink(); settings(); }, recheck: b => { const l = pr.link(); linkUp(l.url, l.code, b); }, new: form, vin: lookup, addpano: addPano, send, open: b => openCar(b.dataset.id), big: b => { S.big = b.dataset.k; S.zoom = false; lookBox(); if (innerWidth < 820) scrollTo({ top: 0, behavior: 'smooth' }); },
  shoot: () => shoot('ext'), closeups: b => shoot('close', null, b.dataset.g), redo: b => ask(b.dataset.g), redoyes: b => { const g = b.dataset.g; closeAsk(); g === 'pano' ? addPano() : g === 'ext' ? shoot('ext', null, null, 'ext') : shoot('close', null, g, g); }, redono: () => closeAsk(), one: () => shoot(S.big[0] === 'e' ? 'ext' : 'close', S.big), bg: b => { S.bg = b.dataset.v; paint(); refresh(); }, zoom: () => { S.zoom = !S.zoom; lookBox(); if (S.zoom) { const l = $('.look'); l.scrollTo(l.clientWidth * .8, l.clientHeight * .7); } },
  main: async () => { S.car.main = S.big; S.car.touched = Date.now(); await saveCar(); paint(); toast('This is now the main photo'); },
  setview: async () => { const p = get('pano'); if (!viewer || !p) return; p.view = viewer.get(); await store(p); S.car.touched = Date.now(); await saveCar(); paint(); toast('Opening view saved'); },
  del: async () => { const p = get(S.big), k = S.big; if (!p) return; S.photos = S.photos.filter(q => q !== p); await db.delPhoto(p.id); S.car.touched = Date.now(); await saveCar(); grids(); lookBox(); const c = S.car; toast(`${slotName(k)} deleted`, 'Undo', async () => { await store(p); if (S.car === c) { S.photos.push(p); await saveCar(); grids(); lookBox(); } }); },
  delcar: b => { if (b.dataset.sure) { const c = S.car; db.delCar(c.id).then(() => { home(); toast(c.remote ? c.name + ' removed from this phone. The site keeps its copy' : c.name + ' deleted'); }); } else { b.dataset.sure = 1; b.textContent = 'Tap again'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; } }, 4000); } }
};
app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) acts[b.dataset.a]?.(b); });
app.addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; rows(); } });
app.addEventListener('change', async e => {
  if (e.target.id === 'siteon') { await st.pick(e.target.value); home(); }
  if (e.target.id === 'body') { const c = S.car; c.type = e.target.value; delete c.fit; c.touched = Date.now(); for (const p of ext()) for (const k of ['cut', 'pro']) delete p[k + 'Look']; await saveCar(); cutAll(); }
});
app.addEventListener('submit', async e => { e.preventDefault(); const f = new FormData(e.target); if (e.target.id === 'site') { const o = st.read(f.get('code')); return !o ? toast('That doesn\'t look like a connection link') : o.bad ? toast(o.bad) : join(o); } if (e.target.id === 'link') { const u = pr.address(f.get('url')); return u ? linkUp(u, f.get('code').trim(), e.target.querySelector('.main')) : toast('That doesn\'t look like a Supabase project link'); } const c = { id: crypto.randomUUID?.() || String(Date.now()), at: Date.now(), name: f.get('name').trim(), vin: f.get('vin').trim().toUpperCase(), stock: f.get('stock').trim(), type: f.get('type'), shots: 0, site: S.onSite || undefined }; S.site = S.sites?.list.find(x => x.id === S.onSite) || null; /* no waiting here: iPhones only allow the motion prompt straight from the tap */ rm.use(S.site?.id); S.cars.unshift(c); S.car = c; S.photos = []; S.big = 'spin'; free(); const go = shoot('ext'); await db.putCar(c); await go; });
addEventListener('unhandledrejection', e => console.error(e.reason));
const hash = () => { if (!location.hash.startsWith('#connect=')) return false; const o = st.read(location.hash); history.replaceState(null, '', location.pathname); if (!o || o.bad) { toast(o?.bad || 'That connection link is incomplete'); return false; } join(o); return true; };
addEventListener('hashchange', hash); document.addEventListener('visibilitychange', () => { if (!document.hidden && S.view === 'home') home(); });
if (!hash()) home();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
