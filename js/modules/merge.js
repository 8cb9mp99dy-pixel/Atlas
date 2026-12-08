// Merging two copies of the Atlas document (this device and the cloud). Pure.
// Every record carries updatedAt; for each id the newer copy wins (last write wins). A
// deleted record is still a record (deletedAt set), so a deletion travels like any edit. A
// purged record leaves a tombstone in doc.purged so it can't come back from an older copy.

export const COLLECTIONS = [
  'reminders', 'goals', 'milestones', 'projects', 'items', 'places', 'events', 'blocked', 'income', 'notes', 'images',
  'habits', 'countdowns', 'learning', 'journal', 'payers', 'countries', 'wellness', 'reviews',
];
// Single objects that win as a whole by their updatedAt.
export const SINGLES = ['settings', 'layout'];

const stamp = (r) => Date.parse(r && r.updatedAt) || 0;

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
  for (const c of COLLECTIONS) out[c] = mergeRecords(local[c], remote[c], purged);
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
  for (const c of COLLECTIONS) {
    const x = a[c] || []; const y = b[c] || [];
    if (x.length !== y.length) return false;
    const m = new Map(y.map((r) => [r.id, r.updatedAt]));
    if (x.some((r) => m.get(r.id) !== r.updatedAt)) return false;
  }
  return SINGLES.every((s) => (a[s] && a[s].updatedAt) === (b[s] && b[s].updatedAt));
}
