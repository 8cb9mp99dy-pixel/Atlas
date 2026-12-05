// atlas-sources: what Atlas shows from the other apps. The caller sends its Atlas secret; the
// function checks that this Atlas exists, then reads Trackr and Racine with their own secrets
// (function secrets TRACKR_SECRET and RACINE_SECRET, set in the Supabase dashboard; never sent to
// a browser) and answers with small summaries. It only reads: it calls the apps' read functions.
// Deployed with JWT check off (the publishable key is enough to call it); the Atlas secret is the key.
// @ts-nocheck
import { trackrSummary, racineSummary, todayIn } from './summaries.js';

const URL_ = Deno.env.get('SUPABASE_URL');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const ANON = Deno.env.get('SUPABASE_ANON_KEY');

/** A secret as typed, or an app's setup code ("trackr-sync:" + base64 of { u, k, s }): → { secret, key }. */
function readCode(v) {
  const raw = String(v || '').replace(/\s+/g, '');
  const m = /^[a-z]+-sync:(.+)$/i.exec(raw);
  if (m) {
    try {
      const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))));
      if (o && (o.s || o.secret)) return { secret: String(o.s || o.secret), key: o.k || o.key || ANON };
    } catch { /* not a setup code */ }
  }
  return { secret: raw, key: ANON };
}

// The other apps' read functions are called like the apps call them: with the public key.
async function rpc(name, args, key = SERVICE) {
  const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text; try { msg = JSON.parse(text).message || text; } catch { /* text */ }
    throw new Error(msg.slice(0, 200));
  }
  return text ? JSON.parse(text) : null;
}

const ADAPTERS = {
  async trackr(ctx) {
    const code = Deno.env.get('TRACKR_SECRET');
    if (!code) return { status: 'not-configured', error: 'Set TRACKR_SECRET in Supabase → Edge Functions → Secrets.' };
    const { secret, key } = readCode(code);
    const raw = await rpc('get_trackr_data', { secret }, key);
    if (!raw) return { status: 'error', error: 'Trackr has nothing in the cloud for this code. Check TRACKR_SECRET.' };
    return { status: 'ok', payload: trackrSummary(raw, ctx.today) };
  },
  async racine(ctx) {
    const code = Deno.env.get('RACINE_SECRET');
    if (!code) return { status: 'not-configured', error: 'Set RACINE_SECRET in Supabase → Edge Functions → Secrets.' };
    const { secret, key } = readCode(code);
    const raw = await rpc('get_racine_data', { secret }, key);
    if (!raw) return { status: 'error', error: 'Racine has nothing in the cloud for this code. Check RACINE_SECRET.' };
    const payload = racineSummary(raw, ctx.today, ctx.followUpDays);
    const ids = payload.followUps.slice(0, 6).map((p) => p.id);
    if (ids.length) {
      try {
        const photos = await rpc('get_racine_photos', { secret, contact_ids: ids }, key);
        for (const p of payload.followUps) {
          const ph = photos && photos[p.id];
          const src = ph && (ph.photo || ph.data || ph);
          if (typeof src === 'string' && src.startsWith('data:image/') && src.length < 400000) p.photoUrl = src;
        }
      } catch { /* photos are a nice-to-have */ }
    }
    return { status: 'ok', payload };
  },
  // Hybrid keeps its data on the Mac for now. When it syncs to the cloud, read it here.
  async hybrid() { return { status: 'not-connected', error: 'Hybrid keeps its data on your Mac for now.' }; },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Send JSON.' }, 400); }
  const secret = String(body.secret || '');
  if (secret.length < 32) return json({ error: 'Missing Atlas secret.' }, 401);
  // Only an Atlas that exists may ask (its row is made at its first sync).
  try {
    const v = await rpc('atlas_version', { secret });
    if (!v) return json({ error: 'This Atlas is not in the cloud yet. Try again in a moment.' }, 403);
  } catch (e) { return json({ error: `Could not check this Atlas: ${e.message}` }, 500); }
  let followUpDays = 42;
  try { const d = await rpc('atlas_get', { secret }); followUpDays = Number(d?.data?.settings?.followUpDays) || 42; } catch { /* default */ }
  const ctx = { today: todayIn(body.tz), followUpDays };
  const ids = body.only && ADAPTERS[body.only] ? [body.only] : Object.keys(ADAPTERS);
  const sources = {};
  await Promise.all(ids.map(async (id) => {
    try { sources[id] = await ADAPTERS[id](ctx); } catch (e) { sources[id] = { status: 'error', error: String(e.message || e).slice(0, 200) }; }
  }));
  return json({ sources, at: new Date().toISOString() });
});
