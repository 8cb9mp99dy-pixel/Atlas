// Sync between devices, with no login. The first device makes a long random secret; another
// device gets it by opening the pairing link (#pair=…), once. The cloud only ever sees
// sha256(secret) as the row id. Every change is sent a moment after it is made; every few
// seconds the cloud is asked when it last changed and the document is fetched only if it moved.
// Two devices that both changed something: each record keeps its newest version (merge.js).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { getDoc, replaceDoc, subscribe, flush } from './store.js';
import { mergeDocs } from './merge.js';

const SECRET_KEY = 'atlas-secret';
const SEEN_KEY = 'atlas-cloud-seen';
const DIRTY_KEY = 'atlas-dirty';

export const state = {
  status: 'idle', // idle | syncing | synced | offline | error
  error: '',
  lastSyncAt: null,
  dirty: localStorage.getItem(DIRTY_KEY) === '1',
};
const stateListeners = new Set();
export const onState = (fn) => { stateListeners.add(fn); return () => stateListeners.delete(fn); };
function setState(patch) {
  Object.assign(state, patch);
  for (const fn of stateListeners) fn(state);
}

export function makeSecret() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function getSecret() {
  let s = localStorage.getItem(SECRET_KEY);
  if (!s) { s = makeSecret(); localStorage.setItem(SECRET_KEY, s); }
  return s;
}
export function pairingLink() {
  const base = location.href.split('#')[0];
  return `${base}#pair=${getSecret()}`;
}

let codeCache = null;
/** A short name for this board (the first letters of its fingerprint): two screens showing the
 * same code share one Atlas. Resolves to e.g. "3DC5-70". */
export async function boardCode() {
  const sec = getSecret();
  if (codeCache && codeCache[0] === sec) return codeCache[1];
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sec));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  codeCache = [sec, `${hex.slice(0, 4)}-${hex.slice(4, 6)}`];
  return codeCache[1];
}
/** Joins the Atlas of a pasted pairing link (or bare code). → true when it changed. */
export function joinWithLink(text) {
  const m = /(?:pair=)?([A-Za-z0-9_-]{40,})/.exec(String(text || '').trim());
  if (!m) return false;
  if (localStorage.getItem(SECRET_KEY) === m[1]) return false;
  localStorage.setItem(SECRET_KEY, m[1]);
  localStorage.removeItem(SEEN_KEY);
  markDirty();
  return true;
}

/** Reads #pair=… from the address once, keeps the secret, and cleans the address. */
export function takePairingFromHash() {
  const m = /[#&]pair=([A-Za-z0-9_-]{32,})/.exec(location.hash);
  if (!m) return false;
  const incoming = m[1];
  const mine = localStorage.getItem(SECRET_KEY);
  if (mine !== incoming) {
    localStorage.setItem(SECRET_KEY, incoming);
    localStorage.removeItem(SEEN_KEY);
    // What this device had is kept and merged into the paired copy at the next sync.
    markDirty();
  }
  history.replaceState(null, '', location.pathname + location.search + '#/');
  return true;
}

async function rpc(name, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = JSON.parse(text).message || text; } catch { /* plain text */ }
    const err = new Error(msg || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}
export { rpc };

let edits = 0; // changes made on this device; a send only clears "dirty" if none came in meanwhile
function markDirty() {
  edits++;
  state.dirty = true;
  localStorage.setItem(DIRTY_KEY, '1');
}
function markClean() {
  state.dirty = false;
  localStorage.removeItem(DIRTY_KEY);
}
const seen = () => localStorage.getItem(SEEN_KEY) || null;
const setSeen = (v) => (v ? localStorage.setItem(SEEN_KEY, v) : localStorage.removeItem(SEEN_KEY));

let busy = false;
let again = false;
let pushTimer = null;
let pollTimer = null;
let failures = 0;

/** One full round: fetch if the cloud moved, merge, send if this device has changes. */
export async function syncNow() {
  if (busy) { again = true; return; }
  if (!navigator.onLine) { setState({ status: 'offline' }); return; }
  busy = true;
  setState({ status: 'syncing', error: '' });
  try {
    const secret = getSecret();
    const cloudAt = await rpc('atlas_version', { secret });
    if (cloudAt && cloudAt !== seen()) {
      const got = await rpc('atlas_get', { secret });
      if (got && got.data) {
        replaceDoc(mergeDocs(getDoc(), got.data), 'sync');
        setSeen(got.updated_at);
      }
    }
    if (state.dirty || !cloudAt) {
      // Send; if another device wrote in between, merge with its copy and send again.
      for (let i = 0; i < 4; i++) {
        const at = edits;
        const r = await rpc('atlas_set', { secret, new_data: getDoc(), expected_updated_at: seen() });
        if (r && r.ok) { setSeen(r.updated_at); if (edits === at) markClean(); else again = true; break; }
        if (r && r.data) replaceDoc(mergeDocs(getDoc(), r.data), 'sync');
        setSeen(r ? r.updated_at : null);
      }
    }
    failures = 0;
    setState({ status: state.dirty ? 'error' : 'synced', lastSyncAt: new Date().toISOString(), error: state.dirty ? 'Could not send your changes; trying again.' : '' });
  } catch (e) {
    failures++;
    const offline = !navigator.onLine || e instanceof TypeError;
    setState({ status: offline ? 'offline' : 'error', error: offline ? '' : String(e.message || e) });
  } finally {
    busy = false;
    if (again) { again = false; schedulePush(300); }
  }
}

export function schedulePush(ms = 800) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, ms);
}

function schedulePoll() {
  clearTimeout(pollTimer);
  // Every 5 s while the page is visible; slower after failures in a row; paused when hidden.
  const base = document.visibilityState === 'visible' ? 5000 : 60000;
  const wait = Math.min(120000, base * 2 ** Math.min(failures, 4));
  pollTimer = setTimeout(async () => { await syncNow(); schedulePoll(); }, wait);
}

export function startSync() {
  subscribe((reason) => {
    if (reason === 'sync') return;
    markDirty();
    schedulePush();
  });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => setState({ status: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
    else flush();
    schedulePoll();
  });
  window.addEventListener('focus', () => syncNow());
  window.addEventListener('pagehide', flush);
  syncNow().then(schedulePoll);
}
