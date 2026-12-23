// Everything is saved on the phone first, so a crash or lost signal never loses a photo.
const PICS = ['hd', 'thumb', 'cut', 'cutThumb', 'pro', 'proThumb'];
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('oim3d', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('cars', { keyPath: 'id' });
    r.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('car', 'car');
  };
  r.onsuccess = () => ok(r.result);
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
