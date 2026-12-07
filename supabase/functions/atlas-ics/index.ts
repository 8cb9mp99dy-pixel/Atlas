// atlas-ics: the private calendar feed Apple Calendar subscribes to (webcal://…/atlas-ics?token=…).
// The token is made in Atlas → Settings → Calendar feed; only its sha256 is stored. Read-only.
// Deployed with JWT check off, so a calendar app can fetch it with no header.
// @ts-nocheck
import { buildIcs, docToIcsItems } from './ics.js';

const URL_ = Deno.env.get('SUPABASE_URL');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

async function sha256hex(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('token') || '';
  if (token.length < 32) return new Response('Not found', { status: 404 });
  const hash = await sha256hex(token);
  // Through a server-only function: the server role has no rights on the table itself.
  const res = await fetch(`${URL_}/rest/v1/rpc/atlas_ics_get`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token_hash: hash }),
  });
  const data = res.ok ? await res.json() : null;
  if (!data || typeof data !== 'object') return new Response('Not found', { status: 404 });
  const body = buildIcs(docToIcsItems(data), { name: 'Atlas', tz: 'Europe/Amsterdam' });
  return new Response(body, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline; filename="atlas.ics"' },
  });
});
