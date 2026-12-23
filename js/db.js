// Everything is saved on the phone first, so a crash or lost signal never loses a photo.
const PICS = ['hd', 'thumb', 'cut', 'cutThumb', 'pro', 'proThumb', 'cutSrc', 'proSrc'];
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('oim3d', 2);
  r.onupgradeneeded = e => {
    if (e.oldVersion < 1) { r.result.createObjectStore('cars', { keyPath: 'id' }); r.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('car', 'car'); }
    if (e.oldVersion < 2) r.result.createObjectStore('prefs', { keyPath: 'k' });
  };
  r.onblocked = () => no(new Error('Close other OIM3D tabs, then reload'));
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = () => no(r.error);
});
const run = async (store, mode, fn) => {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
};
// Safari has trouble keeping Blobs in IndexedDB, so images are stored as bytes.
const pack = async p => { const o = { ...p }; for (const k of PICS) if (o[k] instanceof Blob) o[k] = { type: o[k].type, bytes: await o[k].arrayBuffer() }; return o; };
const unpack = p => { for (const k of PICS) if (p[k]?.bytes) p[k] = new Blob([p[k].bytes], { type: p[k].type }); return p; };

export const cars = async () => (await run('cars', 'readonly', s => s.getAll())).map(c => c.cover?.bytes ? { ...c, cover: new Blob([c.cover.bytes], { type: c.cover.type }) } : c);
export const putCar = c => run('cars', 'readwrite', s => s.put(c));
export const photosOf = async id => (await run('photos', 'readonly', s => s.index('car').getAll(id))).map(unpack);
export const putPhoto = async p => { const q = await pack(p); return run('photos', 'readwrite', s => s.put(q)); };
export const delPhoto = id => run('photos', 'readwrite', s => s.delete(id));
export const delCar = async id => { for (const p of await photosOf(id)) await delPhoto(p.id); return run('cars', 'readwrite', s => s.delete(id)); };
const thaw = v => { for (const k in v) if (v[k]?.bytes) v[k] = new Blob([v[k].bytes], { type: v[k].type }); return v; };
export const getPref = async k => thaw((await run('prefs', 'readonly', s => s.get(k)))?.v ?? null);
export const setPref = async (k, v) => { const o = { ...v }; for (const q in o) if (o[q] instanceof Blob) o[q] = { type: o[q].type, bytes: await o[q].arrayBuffer() }; return run('prefs', 'readwrite', s => s.put({ k, v: o })); };
