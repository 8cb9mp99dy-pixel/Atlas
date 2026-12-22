// Apple Reminders as the Shortcut sends them (1.7). Pure.
// payload.text: one reminder per line, "Title | due | list | notes" (due like 2026-12-09 18:00,
// 2026-12-09T18:00:00+01:00, 09/12/2026 18:00 or empty); or payload.reminders: [{ title, due, list, notes }].
// → [{ id, title, due: 'YYYY-MM-DD' | null, time: 'HH:MM' | null, list, notes }], soonest first.
const pad = (n) => String(n).padStart(2, '0');
export function readDue(v) {
  const s = String(v || '').trim();
  if (!s) return { due: null, time: null };
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return { due: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? `${pad(m[4])}:${m[5]}` : null };
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ ,]+(?:at |à )?(\d{1,2})[:h](\d{2}))?/.exec(s);
  if (m) return { due: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, time: m[4] ? `${pad(m[4])}:${m[5]}` : null };
  return { due: null, time: null };
}
export function appleReminders(payload) {
  if (!payload) return [];
  let rows = [];
  if (Array.isArray(payload.reminders)) rows = payload.reminders.map((r) => ({ title: r.title, ...readDue(r.due), list: r.list || '', notes: r.notes || '' }));
  else if (typeof payload.text === 'string') {
    rows = payload.text.split(/\r?\n/).map((line) => {
      const [title, due, list, ...notes] = line.split('|').map((x) => x.trim());
      return { title, ...readDue(due), list: list || '', notes: notes.join(' | ') };
    });
  }
  const seen = new Set();
  return rows.filter((r) => r.title && String(r.title).trim())
    .map((r, i) => ({ ...r, title: String(r.title).trim().slice(0, 200), id: `apple-${i}` }))
    .filter((r) => { const k = `${r.title}|${r.due}|${r.time}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.time || '99').localeCompare(String(b.time || '99')));
}

/** Leaves out the Apple reminders that Atlas sent itself (1.9.4: same title as an open Atlas
 * reminder with appleSentAt), so one reminder isn't listed twice. */
const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
export function notSentFromAtlas(rows, atlasReminders, pulledIds = []) {
  const pulled = new Set(pulledIds || []);
  const sent = new Set((atlasReminders || []).filter((r) => r && !r.deletedAt && (r.appleSentAt || pulled.has(r.id)) && r.status !== 'done').map((r) => norm(r.title)));
  return sent.size ? rows.filter((x) => !sent.has(norm(x.title))) : rows;
}
