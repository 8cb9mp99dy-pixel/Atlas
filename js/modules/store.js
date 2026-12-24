// The Atlas document: every record of the app in one JSON object, kept in localStorage on each
// device and synced to the cloud (sync.js). Every change goes through this file: it stamps the
// record, saves at once (the screen never waits for the network), tells the screen to redraw
// and marks the document as waiting to be sent.
import { COLLECTIONS } from './merge.js';

const KEY = 'atlas-doc-v1';
const listeners = new Set();
let doc = load();

export function defaultDoc() {
  const now = new Date(0).toISOString(); // older than any edit, so a real edit always wins
  return {
    v: 1,
    reminders: [], goals: [], milestones: [], projects: [], items: [], places: [], events: [],
    blocked: [], income: [], notes: [], images: [], habits: [], countdowns: [], learning: [], journal: [], payers: [], countries: [], wellness: [], reviews: [], wishes: [],
    purged: {},
    settings: {
      updatedAt: now,
      theme: 'system',
      accent: '',
      fontSize: 16,
      hideAmounts: false,
      followUpDays: 42,
      staleDays: 14,
      refreshMinutes: 15,
      calendars: [],
      newsTopics: ['top', 'europe', 'france', 'benelux', 'uk', 'us', 'china', 'world', 'business', 'tech'],
      weatherPlace: null,
      eventColors: { linked: '#636366', trip: '#2F6FDE', deadline: '#D9480F', exam: '#7048E8', work: '#0C8599', personal: '#5C940D', custom: '#868E96' },
      board: 'plain',
      bigScreen: 'scale',
      seeded: false,
    },
    layout: { updatedAt: now, pins: {}, hidden: [] },
  };
}

/** Fills in anything missing without touching what is there (old documents stay valid). */
export function withDefaults(value, def = defaultDoc()) {
  if (Array.isArray(def)) return Array.isArray(value) ? value : def;
  if (def && typeof def === 'object') {
    const out = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    for (const k of Object.keys(def)) out[k] = withDefaults(out[k], def[k]);
    return out;
  }
  return value === undefined ? def : value;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return withDefaults(JSON.parse(raw));
  } catch { /* a broken copy: start clean, the cloud copy comes back at the next sync */ }
  return defaultDoc();
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(doc)); } catch (e) { console.warn('Atlas: could not save on this device', e); }
  }, 120);
}
export function flush() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KEY, JSON.stringify(doc)); } catch { /* full */ }
}

export const getDoc = () => doc;
export const nowIso = () => new Date().toISOString();
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(reason) { for (const fn of listeners) { try { fn(reason); } catch (e) { console.error(e); } } }

/** After any local change: save here, redraw, and send. */
function changed(reason = 'edit') {
  persist();
  emit(reason);
}

/** Replaces the whole document (after a merge with the cloud or an import). */
export function replaceDoc(next, reason = 'sync') {
  doc = withDefaults(next);
  persist();
  emit(reason);
}

export function list(coll, { withDeleted = false } = {}) {
  const rows = doc[coll] || [];
  return withDeleted ? rows : rows.filter((r) => !r.deletedAt);
}
export const get = (coll, id) => (doc[coll] || []).find((r) => r.id === id) || null;

export function add(coll, fields = {}) {
  if (!COLLECTIONS.includes(coll)) throw new Error(`Unknown collection ${coll}`);
  const t = nowIso();
  const rec = { id: uid(), createdAt: t, updatedAt: t, deletedAt: null, ...fields };
  doc[coll].push(rec);
  changed('add');
  return rec;
}

/** One record per day / week / country gets a fixed id (journal-2026-12-08…), so two devices
 * that both start the same day's entry end up with one record, not two. */
export function addFixed(coll, id, fields = {}) {
  const have = get(coll, id);
  if (have) return update(coll, id, { ...fields, deletedAt: null });
  return add(coll, { ...fields, id });
}

export function update(coll, id, patch) {
  const rec = get(coll, id);
  if (!rec) return null;
  Object.assign(rec, patch, { updatedAt: nowIso() });
  changed('update');
  return rec;
}

/** Soft delete: the record stays (Trash), and a delete travels to other devices like an edit. */
export function remove(coll, id) {
  const rec = get(coll, id);
  if (!rec) return null;
  rec.deletedAt = nowIso();
  rec.updatedAt = rec.deletedAt;
  changed('remove');
  return rec;
}
export function restore(coll, id) {
  const rec = get(coll, id);
  if (!rec) return null;
  rec.deletedAt = null;
  rec.updatedAt = nowIso();
  changed('restore');
  return rec;
}
/** Gone for good (from the Trash). Leaves a tombstone so an older copy can't bring it back. */
export function purge(coll, id) {
  const i = (doc[coll] || []).findIndex((r) => r.id === id);
  if (i < 0) return;
  doc[coll].splice(i, 1);
  doc.purged[id] = nowIso();
  changed('purge');
}

/** Moves a record to a new place in its list (drag to reorder). */
export function reorder(coll, ids) {
  ids.forEach((id, i) => { const r = get(coll, id); if (r && r.order !== i) { r.order = i; r.updatedAt = nowIso(); } });
  changed('reorder');
}

export function setSettings(patch) {
  Object.assign(doc.settings, patch, { updatedAt: nowIso() });
  changed('settings');
}
export function setLayout(patch) {
  Object.assign(doc.layout, patch, { updatedAt: nowIso() });
  changed('layout');
}
