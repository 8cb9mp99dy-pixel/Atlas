// What Atlas shows from the other apps (Trackr, Racine, Hybrid). The browser never holds their
// secrets: it asks the atlas-sources Edge Function, which reads them server-side and answers
// with small summaries. The last answer is kept on this device so the board opens at once,
// offline too, then refreshes.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { getSecret } from './sync.js';

const KEY = 'atlas-sources';
export const SOURCES = [
  { id: 'trackr', name: 'Trackr', what: 'spending, income, net worth, pockets' },
  { id: 'racine', name: 'Racine', what: 'people to follow up, birthdays' },
  { id: 'hybrid', name: 'Hybrid', what: 'training this week' },
  { id: 'calendars', name: 'Calendars', what: 'Apple Calendar and other calendars you link' },
  { id: 'apple', name: 'Apple Reminders', what: 'your open reminders, sent by a Shortcut' },
];

let cache = read();
const listeners = new Set();
export const onSources = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn(cache));

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function write() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full */ } }

/** { status: 'ok' | 'error' | 'not-configured' | 'not-connected' | 'never', payload, fetchedAt, error } */
export const source = (id) => cache[id] || { status: 'never' };
export const loading = { now: false };

export async function refreshSources(only) {
  if (loading.now) return;
  loading.now = true;
  emit();
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/atlas-sources`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: getSecret(), only: only || null, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `The sources function answered ${res.status}.`);
    for (const [id, r] of Object.entries(body.sources || {})) {
      const prev = cache[id] || {};
      cache[id] = r.status === 'ok'
        ? { status: 'ok', payload: r.payload, fetchedAt: new Date().toISOString() }
        // On an error the last good numbers stay, with the error beside them.
        : { ...prev, status: r.status, error: r.error || '', triedAt: new Date().toISOString() };
    }
  } catch (e) {
    const msg = navigator.onLine ? String(e.message || e) : 'You are offline. Showing the last numbers.';
    for (const s of SOURCES) if (!only || only === s.id) cache[s.id] = { ...(cache[s.id] || {}), status: cache[s.id]?.payload ? 'stale' : 'error', error: msg, triedAt: new Date().toISOString() };
  } finally {
    loading.now = false;
    write();
    emit();
  }
}

/** "3 min ago" */
export function ago(iso) {
  if (!iso) return 'never';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
