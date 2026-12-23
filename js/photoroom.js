// Talks to our own private Supabase function, never straight to Photoroom, so no key is ever in this app.
const K = 'oim3d-photoroom';
export const link = () => { try { return JSON.parse(localStorage.getItem(K)); } catch { return null; } };
export const unlink = () => { try { localStorage.removeItem(K); } catch {} };
const WHY = { code: 'That access code doesn\'t match OIM_CODE in Supabase', setup: 'A secret is missing in Supabase. It needs PHOTOROOM_KEY and OIM_CODE', 'short-code': 'Make OIM_CODE at least 10 characters in Supabase', credits: 'Photoroom says you\'re out of images', limit: 'Photoroom\'s limit was reached. Try again later', key: 'Photoroom didn\'t accept the key in Supabase', slow: 'Photoroom took too long. Try again', size: 'That photo is too large to send' };
async function call(l, init) {
  let r; try { r = await fetch(l.url, { ...init, headers: { ...init?.headers, 'x-oim-code': l.code } }); } catch { throw Object.assign(new Error('Couldn\'t reach Supabase. Check the link and your signal'), { stop: true }); }
  if (r.ok) return r;
  const j = await r.json().catch(() => ({})), e = j.error;
  throw Object.assign(new Error(WHY[e] || (r.status === 401 ? 'Turn off Verify JWT for the cutout function in Supabase' : r.status === 404 ? 'No function named cutout was found at that link' : 'Photoroom couldn\'t cut out this photo')), { stop: [401, 402, 404, 429, 500].includes(r.status) || e === 'key' });
}
export function address(s) { // accepts the project link, the project ID or the full function link
  s = s.trim().replace(/\/+$/, ''); if (/^[a-z]{20}$/.test(s)) return `https://${s}.supabase.co/functions/v1/cutout`;
  const m = s.match(/^(?:https:\/\/)?(?:supabase\.com\/dashboard\/project\/)([a-z]{20})/) || s.match(/^(?:https:\/\/)?([a-z]{20})\.supabase\.co/); return m ? `https://${m[1]}.supabase.co/functions/v1/cutout` : null;
}
export async function connect(url, code) { const l = { url, code }, j = await (await call(l)).json(); l.sandbox = !!j.sandbox; localStorage.setItem(K, JSON.stringify(l)); return l; }
export const cutout = async blob => (await call(link(), { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob })).blob();
