// @ts-nocheck
// atlas-media: videos for the journal, in the private Storage bucket "atlas-media"
// (004_atlas_media.sql). Pictures stay in atlas_images; videos are too big for a table row.
// The browser sends its Atlas secret in the body (never in a URL). The function checks that an
// Atlas board exists for it (atlas_version), then works only under "<sha256 of secret>/":
//   { action: 'upload', secret, ext }       → { path, url }  a signed upload link (2 hours)
//   { action: 'read', secret, paths }        → { links: { path: url } }  1-hour read links
//   { action: 'delete', secret, paths }      → { ok: true }
// Deployed with JWT check off; the secret is the key. The service key never leaves the server.
const URL_ = Deno.env.get('SUPABASE_URL');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const ANON = Deno.env.get('SUPABASE_ANON_KEY');
const BUCKET = 'atlas-media';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const EXT = /^(mp4|mov|m4v|webm)$/;

async function sha256hex(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function boardExists(secret) {
  const r = await fetch(`${URL_}/rest/v1/rpc/atlas_version`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ secret }) });
  if (!r.ok) return false;
  return (await r.json()) != null;
}
const storage = (path, init = {}) => fetch(`${URL_}/storage/v1${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Send JSON.' }, 400); }
  const secret = String(body?.secret || '');
  if (secret.length < 32 || secret.length > 200) return json({ error: 'No Atlas secret.' }, 401);
  if (!(await boardExists(secret))) return json({ error: 'No Atlas board for this secret.' }, 401);
  const owner = await sha256hex(secret);
  const mine = (p) => typeof p === 'string' && p.startsWith(`${owner}/`) && /^[0-9a-f]{64}\/[0-9a-f-]{36}\.(mp4|mov|m4v|webm)$/.test(p);

  if (body.action === 'upload') {
    const ext = String(body.ext || '').toLowerCase();
    if (!EXT.test(ext)) return json({ error: 'Videos only: mp4, mov, m4v or webm.' }, 400);
    const path = `${owner}/${crypto.randomUUID()}.${ext}`;
    const r = await storage(`/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', body: JSON.stringify({}) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.url) return json({ error: out.message || out.error || 'Storage refused the upload.' }, 502);
    return json({ path, url: `${URL_}/storage/v1${out.url}` });
  }
  if (body.action === 'read') {
    const paths = (Array.isArray(body.paths) ? body.paths : []).filter(mine).slice(0, 50);
    if (!paths.length) return json({ links: {} });
    const r = await storage(`/object/sign/${BUCKET}`, { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths }) });
    const out = await r.json().catch(() => []);
    if (!r.ok || !Array.isArray(out)) return json({ error: 'Storage refused the read links.' }, 502);
    const links = {};
    for (const x of out) if (x && x.path && x.signedURL) links[x.path] = `${URL_}/storage/v1${x.signedURL}`;
    return json({ links });
  }
  if (body.action === 'delete') {
    const paths = (Array.isArray(body.paths) ? body.paths : []).filter(mine).slice(0, 50);
    if (paths.length) await storage(`/object/${BUCKET}`, { method: 'DELETE', body: JSON.stringify({ prefixes: paths }) });
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
});
