// OIM3D cutout: keeps the Photoroom key private. The app sends a photo, this sends back the car with no background.
// Secrets to add in Supabase: PHOTOROOM_KEY and OIM_CODE. Turn "Verify JWT" off; the access code below does that job.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-oim-code",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const say = (status: number, error: string) => Response.json({ error }, { status, headers: cors });
const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const key = Deno.env.get("PHOTOROOM_KEY")?.trim(), code = Deno.env.get("OIM_CODE")?.trim();
  if (!key || !code) return say(500, "setup"); // a secret is missing
  if (code.length < 10) return say(500, "short-code");
  const [a, b] = await Promise.all([digest(code), digest(req.headers.get("x-oim-code")?.trim() ?? "")]);
  if (a.reduce((d, v, i) => d | (v ^ b[i]), 0)) return say(401, "code");
  if (req.method === "GET") return Response.json({ ok: true, sandbox: key.startsWith("sandbox_") }, { headers: cors });
  if (req.method !== "POST") return say(405, "method");

  const photo = await req.arrayBuffer();
  if (!photo.byteLength || photo.byteLength > 15_000_000) return say(413, "size");
  const form = new FormData();
  form.append("image_file", new Blob([photo], { type: "image/jpeg" }), "car.jpg");
  form.append("format", "webp");
  form.append("size", "full");
  try {
    const r = await fetch(Deno.env.get("PHOTOROOM_URL") ?? "https://sdk.photoroom.com/v1/segment", {
      method: "POST", headers: { "x-api-key": key, Accept: "image/webp, image/png" }, body: form, signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) {
      console.error("Photoroom", r.status, (await r.text()).slice(0, 300));
      return say(r.status === 402 ? 402 : r.status === 429 ? 429 : 502, r.status === 402 ? "credits" : r.status === 429 ? "limit" : r.status === 401 || r.status === 403 ? "key" : "photoroom");
    }
    return new Response(r.body, { headers: { ...cors, "Content-Type": r.headers.get("content-type") ?? "image/webp", "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(e);
    return say(504, "slow");
  }
});
