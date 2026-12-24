// Merging two copies of the Atlas document (this device and the cloud). Pure.
// Every record carries updatedAt; for each id the newer copy wins (last write wins). A
// deleted record is still a record (deletedAt set), so a deletion travels like any edit. A
// purged record leaves a tombstone in doc.purged so it can't come back from an older copy.

export const COLLECTIONS = [
  'reminders', 'goals', 'milestones', 'projects', 'items', 'places', 'events', 'blocked', 'income', 'notes', 'images',
  'habits', 'countdowns', 'learning', 'journal', 'payers', 'countries', 'wellness', 'reviews',
  'wishes', // 2.0: the To buy page (registered before it is used, so every device merges it safely)
];
// Single objects that win as a whole by their updatedAt.
export const SINGLES = ['settings', 'layout'];

const stamp = (r) => Date.parse(r && r.updatedAt) || 0;
const isRecords = (v) => Array.isArray(v) && v.every((r) => r && typeof r === 'object' && typeof r.id === 'string');
/** The known collections, plus any other key that holds a list of records on either side. */
export function recordKeys(a = {}, b = {}) {
  const keys = new Set(COLLECTIONS);
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (keys.has(k) || SINGLES.includes(k) || k === 'purged') continue;
    const x = a && a[k]; const y = b && b[k];
    if ((x === undefined || isRecords(x)) && (y === undefined || isRecords(y)) && (x || y) && (x || y).length) keys.add(k);
  }
  return [...keys];
}

export function mergeRecords(a = [], b = [], purged = {}) {
  const byId = new Map();
  for (const r of [...a, ...b]) {
    if (!r || !r.id || purged[r.id]) continue;
    const have = byId.get(r.id);
    if (!have || stamp(r) > stamp(have)) byId.set(r.id, r);
  }
  // Keep the order of `a` (this device), then anything new from `b`.
  const order = [];
  const seen = new Set();
  for (const r of [...a, ...b]) {
    if (r && byId.has(r.id) && !seen.has(r.id)) { seen.add(r.id); order.push(byId.get(r.id)); }
  }
  return order;
}

export function mergeDocs(local, remote) {
  if (!remote) return local;
  if (!local) return remote;
  const purged = { ...(remote.purged || {}), ...(local.purged || {}) };
  const out = { ...remote, ...local, purged };
  // Every list of records is merged by id, also a collection this version doesn't know yet (made by
  // a newer version on another device): copied whole from this device, an older copy would win.
  for (const c of recordKeys(local, remote)) out[c] = mergeRecords(local[c], remote[c], purged);
  for (const s of SINGLES) {
    const l = local[s]; const r = remote[s];
    out[s] = !r ? l : !l ? r : (stamp(r) > stamp(l) ? r : l);
  }
  // Tombstones older than 180 days are dropped: no copy that old is still around.
  const cutoff = Date.now() - 180 * 86400000;
  for (const [id, at] of Object.entries(out.purged)) if (Date.parse(at) < cutoff) delete out.purged[id];
  return out;
}

/** True when two documents hold the same records (ignores order). Used to skip empty pushes. */
export function sameDocs(a, b) {
  for (const c of recordKeys(a, b)) {
    const x = a[c] || []; const y = b[c] || [];
    if (x.length !== y.length) return false;
    const m = new Map(y.map((r) => [r.id, r.updatedAt]));
    if (x.some((r) => m.get(r.id) !== r.updatedAt)) return false;
  }
  return SINGLES.every((s) => (a[s] && a[s].updatedAt) === (b[s] && b[s].updatedAt));
}

/**
 * Going back to a backup (1.7): every record as it was that day wins again (stamped now, so
 * other devices take it too); records made since are moved to the Trash (restorable). Settings
 * stay as they are now (keys, links); the layout comes back. Purged records can't return. Pure.
 */
export function rollbackTo(current, backup, nowIso = new Date().toISOString()) {
  const purged = current.purged || {};
  const out = { ...current };
  let changed = 0;
  for (const c of COLLECTIONS) {
    const was = new Map((backup[c] || []).filter((r) => r && r.id && !purged[r.id]).map((r) => [r.id, r]));
    const rows = [];
    for (const r of current[c] || []) {
      const b = was.get(r.id);
      if (b) {
        was.delete(r.id);
        const { updatedAt: _a, ...x } = r; const { updatedAt: _b, ...y } = b;
        if (JSON.stringify(x) === JSON.stringify(y)) rows.push(r);
        else { rows.push({ ...b, updatedAt: nowIso }); changed++; }
      } else if (!r.deletedAt) { rows.push({ ...r, deletedAt: nowIso, updatedAt: nowIso }); changed++; } else rows.push(r);
    }
    for (const b of was.values()) { rows.push({ ...b, updatedAt: nowIso }); changed++; }
    out[c] = rows;
  }
  if (backup.layout) out.layout = { ...backup.layout, updatedAt: nowIso };
  return { doc: out, changed };
}
