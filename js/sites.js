// Dealer websites: pull their cars in, send photos back.
import { getPref, setPref } from './db.js';
import { picture, shrink, toBlob } from './vision.js';
export const all = async () => ({ list: [], on: null, ...await getPref('sites').catch(() => null) });
export const active = async () => { const s = await all(); return s.list.find(x => x.id === s.on) || null; };
export const byId = async id => (await all()).list.find(x => x.id === id) || null;
export const pick = async id => setPref('sites', { ...await all(), on: id });
export const drop = async id => { const s = await all(), list = s.list.filter(x => x.id !== id); await setPref('sites', { list, on: list[0]?.id || null }); };
export function read(text) { // a connection link, or just the code from it
  const m = String(text).trim().match(/(?:#connect=)?([A-Za-z0-9_-]{40,})$/); if (!m) return null;
  try { const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))), u = new URL(o.u); if (u.protocol !== 'https:' && u.hostname !== 'localhost') return { bad: 'That site needs https before a phone can connect' }; return o.k ? { u: o.u, k: String(o.k), n: String(o.n || u.hostname).slice(0, 60), host: u.host } : null; } catch { return null; }
}
async function api(site, path, init = {}, query = {}) {
  const u = new URL(site.u); if (u.searchParams.has('rest_route')) u.searchParams.set('rest_route', '/oim3d/v1' + path); else u.pathname = u.pathname.replace(/\/$/, '') + '/oim3d/v1' + path;
  for (const k in query) u.searchParams.set(k, query[k]);
  let r; try { r = await fetch(u, { ...init, credentials: 'omit', headers: { ...init.headers, 'X-OIM3D-Key': site.k }, signal: AbortSignal.timeout?.(90000) }); } catch { throw Object.assign(new Error(`Couldn't reach ${site.n}. Check your signal`), { again: true }); }
  const j = await r.json().catch(() => null); if (r.ok && j) return j;
  const e = Object.assign(new Error(r.status === 401 || r.status === 403 ? `${site.n} no longer recognizes this phone. Make a new connection on the site` : r.status === 404 && j?.code === 'rest_no_route' ? `OIM3D Connect isn't running on ${site.n}` : r.status === 413 ? `${site.n} only allows smaller uploads. Raise its upload limit` : j?.message || `${site.n} had a problem (${r.status})`), { status: r.status, code: j?.code, again: r.status >= 500 || r.status === 429 }); throw e;
}
export async function connect(o) {
  const p = await api(o, '/ping'), s = await all(), old = s.list.find(x => x.u === o.u), id = old?.id || Math.random().toString(36).slice(2, 10), one = { id, u: o.u, k: o.k, n: p.name || o.n };
  await setPref('sites', { list: s.list.filter(x => x.id !== id).concat(one), on: id }); return one;
}
export const saved = async site => (await getPref('cars:' + site.id).catch(() => null))?.cars || [];
export async function pull(site) {
  const first = await api(site, '/cars', {}, { page: 1 }); let cars = first.cars; for (let p = 2; p <= Math.min(first.pages, 40); p++) cars = cars.concat((await api(site, '/cars', {}, { page: p })).cars);
  await setPref('cars:' + site.id, { cars }); return cars;
}
// photos: [{ slot, label, sig, blob }]. Only new or changed photos are uploaded, and nothing shows on the site until all of them have arrived.
export async function send(site, car, photos, { main, view, step, keep }) {
  let made = null; if (!car.remote) { made = await api(site, '/cars', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: car.name, stock: car.stock, vin: car.vin, ref: car.id }) }); Object.assign(car, { remote: made.id, edit: made.edit, site: site.id }); await keep(); }
  const sent = car.sent ||= {}, todo = photos.filter(p => sent[p.slot]?.sig !== p.sig), total = todo.length; let n = 0, err = null; step(0, total);
  const work = async () => { while (todo.length && !err) { const p = todo.shift(); for (let t = 0; ; t++) { try { let b = p.blob; if (p.shrink) { const i = await picture(b); b = await toBlob(shrink(i, i.naturalWidth, i.naturalHeight, 2048), .88); } const r = await api(site, `/cars/${car.remote}/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b }, { slot: p.slot, label: p.label }); sent[p.slot] = { sig: p.sig, id: r.id }; await keep(); step(++n, total); break; } catch (e) { if (e.again && t < 3 && !err) { await new Promise(r => setTimeout(r, 900 * 2 ** t)); continue; } err ||= e; return; } } } };
  await Promise.all([work(), work(), work()]);
  if (err) { if (err.status === 404 && err.code === 'oim3d_gone') { delete car.remote; car.sent = {}; await keep(); throw new Error('That car was removed from the site. Send again to add it as a new draft'); } throw err; }
  for (const k in sent) if (!photos.some(p => p.slot === k)) delete sent[k];
  const out = await api(site, `/cars/${car.remote}/finish`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ main, view, photos: Object.fromEntries(photos.map(p => [p.slot, sent[p.slot].id])) }) });
  Object.assign(car, { edit: out.edit, link: out.link, rstatus: out.status, sentAt: Date.now() }); await keep(); return { ...out, existed: !!made?.existed };
}
const T = /\b(f-?[1-5]50|silverado|sierra|ram|tacoma|tundra|ranger|colorado|canyon|frontier|titan|ridgeline|gladiator|maverick|cybertruck|pickup|truck)\b/i, V = /\b(sienna|odyssey|pacifica|caravan|town ?& ?country|transit|express|savana|sprinter|carnival|sedona|quest|voyager|promaster|metris|minivan|van)\b/i,
  U = /\b(explorer|escape|edge|expedition|bronco|ecosport|flex|tahoe|suburban|traverse|equinox|blazer|trailblazer|trax|captiva|rav-?4|highlander|4runner|sequoia|venza|cr-?v|pilot|passport|hr-?v|element|rogue|murano|pathfinder|armada|xterra|kicks|juke|forester|outback|ascent|crosstrek|cherokee|wrangler|compass|renegade|patriot|liberty|wagoneer|durango|journey|nitro|hornet|tucson|santa ?fe|palisade|kona|venue|veracruz|sorento|sportage|telluride|seltos|niro|soul|cx-?\d+|tribute|tiguan|atlas|taos|touareg|s?q[3578]|x[1-7]m?|gl[abcekls]\w*|g-?class|ml\d+|xc\d0|[rnglut]x ?\d*h?|mdx|rdx|zdx|qx\d+|fx\d+|escalade|xt\d|srx|enclave|encore|envision|acadia|terrain|yukon|envoy|evoque|range ?rover|discovery|defender|lr\d|macan|cayenne|stelvio|levante|outlander|navigator|aviator|corsair|nautilus|mk[cxt]|model ?[xy]|suv|crossover)\b/i;
export const guess = n => T.test(n) ? 'truck' : V.test(n) ? 'van' : U.test(n) ? 'suv' : 'car';
