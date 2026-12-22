// atlas-sources: what Atlas shows from the other apps. The caller sends its Atlas secret; the
// function checks that this Atlas exists, then reads Trackr and Racine with their own secrets
// (function secrets TRACKR_SECRET and RACINE_SECRET, set in the Supabase dashboard; never sent to
// a browser) and answers with small summaries. It only reads: it calls the apps' read functions.
// Deployed with JWT check off (the publishable key is enough to call it); the Atlas secret is the key.
// @ts-nocheck
import { trackrSummary, racineSummary, todayIn } from './summaries.js';
import { icsEvents, calendarUrl, looksLikeIcs } from './icsread.js';

const URL_ = Deno.env.get('SUPABASE_URL');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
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
  // Calendars you subscribe to (any public .ics / webcal link): read here, so the browser needs no
  // CORS and the links never leave Atlas's own row. Each redirect is checked again (calendarUrl),
  // and only the events parsed from a real iCalendar file come back.
  async calendars(ctx) {
    const cals = (ctx.calendars || []).filter((c) => c && c.url && !c.off).slice(0, 8);
    if (!cals.length) return { status: 'not-configured', error: 'No calendar linked. Add one in Settings → Calendars.' };
    const from = addDays(ctx.today, -14); const to = addDays(ctx.today, 180);
    const events = []; const errors = [];
    await Promise.all(cals.map(async (c) => {
      const url = calendarUrl(c.url);
      if (!url) { errors.push(`${c.name || 'A calendar'}: that link can't be read (it must be a public https or webcal link).`); return; }
      try {
        let at = url; let res;
        for (let hop = 0; ; hop++) {
          res = await fetch(at, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { Accept: 'text/calendar, text/plain;q=0.5', 'User-Agent': 'Atlas calendar reader' } });
          if (res.status < 300 || res.status >= 400) break;
          const next = calendarUrl(new URL(res.headers.get('location') || '', at).toString());
          if (!next || hop >= 4) throw new Error('redirected somewhere Atlas does not read');
          at = next;
        }
        if (!res.ok) throw new Error(`${res.status}`);
        const text = (await res.text()).slice(0, 5_000_000);
        if (!looksLikeIcs(text)) throw new Error('not a calendar file: copy the "subscribe" / iCal link, not the web page');
        for (const e of icsEvents(text, { from, to, tz: ctx.tz, cal: c.id })) events.push({ ...e, calId: c.id, calName: c.name || 'Calendar' });
      } catch (e) { errors.push(`${c.name || 'A calendar'} could not be read (${String(e.message || e).slice(0, 120)}).`); }
    }));
    if (!events.length && errors.length) return { status: 'error', error: errors.join(' ') };
    return { status: 'ok', payload: { events: events.slice(0, 1500), errors } };
  },
  // Hybrid (the training app on the Mac) pushes its weekly summary with its own token
  // (atlas_hybrid_push, 002_atlas_links.sql); read here with the service role.
  async hybrid(ctx) {
    const row = await rpc('atlas_hybrid_get', { secret: ctx.secret });
    if (!row || !row.payload) return { status: 'not-connected', error: 'Hybrid has not sent anything yet.' };
    return { status: 'ok', payload: { ...row.payload, connected: true, updatedAt: row.updated_at } };
  },
  // Apple Reminders: an iPhone/Mac Shortcut pushes the open reminders with its own key
  // (atlas_apple_push, 006_atlas_apple_reminders.sql); the browser reads the lines (applerem.js).
  async apple(ctx) {
    // 1.9.6: also which Atlas reminders the iPhone already pulled into Reminders (atlas_apple_pull).
    const row = await rpc('atlas_apple_get', { secret: ctx.secret });
    if (!row || (!row.payload && !(row.sent || []).length)) return { status: 'not-connected', error: 'The Shortcut has not sent anything yet.' };
    return { status: 'ok', payload: { ...(row.payload || {}), connected: true, updatedAt: row.updated_at, sent: row.sent || [], pulledAt: row.pulledAt || null } };
  },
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
  let followUpDays = 42; let calendars = [];
  try {
    const d = await rpc('atlas_get', { secret });
    followUpDays = Number(d?.data?.settings?.followUpDays) || 42;
    calendars = Array.isArray(d?.data?.settings?.calendars) ? d.data.settings.calendars : [];
  } catch { /* default */ }
  const ctx = { today: todayIn(body.tz), tz: body.tz || 'Europe/Amsterdam', followUpDays, calendars, secret };
  const ids = body.only && ADAPTERS[body.only] ? [body.only] : Object.keys(ADAPTERS);
  const sources = {};
  await Promise.all(ids.map(async (id) => {
    try { sources[id] = await ADAPTERS[id](ctx); } catch (e) { sources[id] = { status: 'error', error: String(e.message || e).slice(0, 200) }; }
  }));
  return json({ sources, at: new Date().toISOString() });
});
