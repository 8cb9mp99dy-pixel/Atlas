// Reading the document: what's due, what's late, progress, what's on each day. Pure.
import { parseYmd, daysBetween, ymd, addDays } from './dates.js';

const alive = (rows) => (rows || []).filter((r) => !r.deletedAt);

/* ---- Reminders ---- */
export function reminderBuckets(doc, todayYmd) {
  const open = alive(doc.reminders).filter((r) => r.status !== 'done');
  const byOrder = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99')
    || prio(b) - prio(a) || (a.order ?? 0) - (b.order ?? 0);
  return {
    overdue: open.filter((r) => r.due && r.due < todayYmd).sort(byOrder),
    today: open.filter((r) => r.due === todayYmd).sort(byOrder),
    upcoming: open.filter((r) => r.due && r.due > todayYmd).sort(byOrder),
    nodate: open.filter((r) => !r.due).sort((a, b) => prio(b) - prio(a) || (a.order ?? 0) - (b.order ?? 0)),
    done: alive(doc.reminders).filter((r) => r.status === 'done').sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))),
  };
}
const prio = (r) => ({ high: 2, normal: 1, low: 0 }[r.priority] ?? 1);

/** The next n open reminders: late first, then today, then upcoming, then undated. */
export function nextReminders(doc, todayYmd, n = 5) {
  const b = reminderBuckets(doc, todayYmd);
  return [...b.overdue, ...b.today, ...b.upcoming, ...b.nodate].slice(0, n);
}

/* ---- Projects ---- */
export function projectProgress(doc, projectId) {
  const items = alive(doc.items).filter((i) => i.projectId === projectId);
  if (!items.length) return { done: 0, total: 0, p: 0 };
  const done = items.filter((i) => i.column === 'done').length;
  return { done, total: items.length, p: done / items.length };
}
/** Last time anything in the project moved. */
export function projectTouched(doc, p) {
  let t = p.updatedAt;
  for (const i of alive(doc.items)) if (i.projectId === p.id && i.updatedAt > t) t = i.updatedAt;
  return t;
}
export function isStale(doc, p, now = new Date(), staleDays = 14) {
  if (p.status === 'done' || p.status === 'dropped') return false;
  return (now - Date.parse(projectTouched(doc, p))) / 86400000 >= staleDays;
}
/** Open projects, those with the nearest deadline first, then the stalest. */
export function toFinish(doc, now = new Date(), staleDays = 14) {
  return alive(doc.projects).filter((p) => p.status !== 'done' && p.status !== 'dropped')
    .map((p) => ({ p, prog: projectProgress(doc, p.id), stale: isStale(doc, p, now, staleDays) }))
    .sort((a, b) => (a.p.deadline || '9999').localeCompare(b.p.deadline || '9999')
      || projectTouched(doc, a.p).localeCompare(projectTouched(doc, b.p)));
}

/* ---- Goals ---- */
/** 0..1, by the goal's progress mode. pockets = Trackr pockets [{ id, saved, target }]. */
export function goalProgress(doc, g, pockets = []) {
  if (g.status === 'done') return 1;
  const mode = g.mode || 'manual';
  if (mode === 'milestones') {
    const ms = alive(doc.milestones).filter((m) => m.goalId === g.id);
    return ms.length ? ms.filter((m) => m.done).length / ms.length : 0;
  }
  if (mode === 'numeric') {
    const t = +g.target || 0; const c = +g.current || 0;
    const s = +g.startValue || 0;
    if (t === s) return c >= t ? 1 : 0;
    return Math.max(0, Math.min(1, (c - s) / (t - s)));
  }
  if (mode === 'linked') {
    const pk = pockets.find((x) => x.id === g.pocketId);
    if (!pk) return 0;
    const target = +g.target || +pk.target || 0;
    return target > 0 ? Math.max(0, Math.min(1, (+pk.saved || 0) / target)) : 0;
  }
  return Math.max(0, Math.min(1, (+g.percent || 0) / 100));
}

/* ---- Calendar: everything dated, one shape ---- */
/** [{ id, kind, title, start, end, startTime, allDay, color?, ref: { coll, id } }] */
/** Everything with a date. ext = events from linked calendars (read-only). */
export function datedItems(doc, ext = []) {
  const out = [];
  for (const e of ext || []) out.push({ id: e.id, kind: 'linked', title: e.title, start: e.start, end: e.end || e.start, startTime: e.allDay ? null : e.startTime, endTime: e.allDay ? null : e.endTime, allDay: !!e.allDay, where: e.where, calName: e.calName, ref: { coll: 'linked', id: e.id } });
  for (const e of alive(doc.events)) out.push({ id: `ev-${e.id}`, kind: e.kind || 'personal', title: e.title, start: e.start, end: e.end || e.start, startTime: e.allDay ? null : e.startTime, endTime: e.allDay ? null : e.endTime, allDay: !!e.allDay || !e.startTime, color: e.color, ref: { coll: 'events', id: e.id } });
  for (const r of alive(doc.reminders)) if (r.due) out.push({ id: `rem-${r.id}`, kind: 'reminder', title: r.title, start: r.due, end: r.due, startTime: r.time || null, allDay: !r.time, done: r.status === 'done', ref: { coll: 'reminders', id: r.id } });
  for (const m of alive(doc.milestones)) if (m.due) out.push({ id: `ms-${m.id}`, kind: 'deadline', title: m.title, start: m.due, end: m.due, allDay: true, done: m.done, ref: { coll: 'milestones', id: m.id } });
  for (const p of alive(doc.projects)) if (p.deadline) out.push({ id: `pj-${p.id}`, kind: 'deadline', title: `${p.title} due`, start: p.deadline, end: p.deadline, allDay: true, ref: { coll: 'projects', id: p.id } });
  for (const b of alive(doc.blocked)) out.push({ id: `blk-${b.id}`, kind: 'blocked', title: b.label, start: b.start, end: b.end || b.start, allDay: true, ref: { coll: 'blocked', id: b.id } });
  return out;
}
/** Items touching each day of [from, from+days). → { 'YYYY-MM-DD': [items] } */
export function byDay(items, fromYmd, days) {
  const out = {};
  const from = parseYmd(fromYmd);
  for (let i = 0; i < days; i++) out[ymd(addDays(from, i))] = [];
  for (const it of items) {
    for (const k of Object.keys(out)) if (it.start <= k && (it.end || it.start) >= k) out[k].push(it);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.kind === 'blocked') - (b.kind === 'blocked') || (a.startTime || '').localeCompare(b.startTime || ''));
  return out;
}

/* ---- Trips and places ---- */
export function nextTrip(doc, todayYmd) {
  const trips = alive(doc.events).filter((e) => e.kind === 'trip' && (e.end || e.start) >= todayYmd)
    .sort((a, b) => a.start.localeCompare(b.start));
  const t = trips[0];
  if (!t) return null;
  const days = daysBetween(parseYmd(todayYmd), parseYmd(t.start));
  return { event: t, days, place: t.placeId ? alive(doc.places).find((p) => p.id === t.placeId) : null };
}
/** Trips coming up, soonest first: trip events, then booked / planned places with no dates yet,
 * then (if `wishlist`) the wishlist. → [{ key, title, place, start, end, days, status }] */
export function upcomingTrips(doc, todayYmd, { wishlist = 3 } = {}) {
  const places = alive(doc.places);
  const byId = new Map(places.map((p) => [p.id, p]));
  const out = [];
  const dated = new Set();
  for (const e of alive(doc.events).filter((x) => x.kind === 'trip' && (x.end || x.start) >= todayYmd).sort((a, b) => a.start.localeCompare(b.start))) {
    const place = e.placeId ? byId.get(e.placeId) || null : null;
    if (place) dated.add(place.id);
    out.push({ key: `ev:${e.id}`, title: String(e.title || '').replace(/^Trip:\s*/i, '') || (place && place.name) || 'Trip', place, event: e, start: e.start, end: e.end || e.start, days: daysBetween(parseYmd(todayYmd), parseYmd(e.start)), status: place ? place.status : 'booked' });
  }
  const rank = { booked: 0, planned: 1 };
  for (const p of places.filter((x) => (x.status === 'booked' || x.status === 'planned') && !dated.has(x.id)).sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name))) {
    out.push({ key: `pl:${p.id}`, title: p.name, place: p, start: null, end: null, days: null, status: p.status });
  }
  if (wishlist) {
    const w = places.filter((x) => x.status === 'wishlist' || !x.status).sort((a, b) => (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1) || a.name.localeCompare(b.name)).slice(0, wishlist);
    for (const p of w) out.push({ key: `wl:${p.id}`, title: p.name, place: p, start: null, end: null, days: null, status: 'wishlist' });
  }
  return out;
}
/** A wishlist place for today: changes once a day, the same on every device. */
export function placeOfTheDay(doc, todayYmd) {
  const w = alive(doc.places).filter((p) => p.status === 'wishlist' || !p.status);
  if (!w.length) return null;
  let h = 0;
  for (const ch of todayYmd) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return w.sort((a, b) => a.id.localeCompare(b.id))[h % w.length];
}

/* ---- Search (palette) ---- */
export function searchAll(doc, q) {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const hit = (...xs) => xs.some((x) => String(x || '').toLowerCase().includes(s));
  const out = [];
  for (const r of alive(doc.reminders)) if (hit(r.title, r.notes, (r.tags || []).join(' '))) out.push({ kind: 'Reminder', title: r.title, route: `reminders/${r.id}` });
  for (const g of alive(doc.goals)) if (hit(g.title, g.why, g.notes)) out.push({ kind: 'Goal', title: g.title, route: `goal/${g.id}` });
  for (const p of alive(doc.projects)) if (hit(p.title, p.description)) out.push({ kind: 'Project', title: p.title, route: `project/${p.id}` });
  for (const i of alive(doc.items)) if (hit(i.title)) out.push({ kind: 'Card', title: i.title, route: `project/${i.projectId}` });
  for (const p of alive(doc.places)) if (hit(p.name, p.city, p.country, p.notes)) out.push({ kind: 'Place', title: p.name, route: `place/${p.id}` });
  for (const e of alive(doc.events)) if (hit(e.title, e.notes)) out.push({ kind: 'Event', title: e.title, route: `calendar/${e.start}` });
  for (const n of alive(doc.notes)) if (hit(n.text)) out.push({ kind: 'Note', title: n.text.split('\n')[0].slice(0, 60), route: `note/${n.id}` });
  for (const i of alive(doc.income)) if (hit(i.source, i.description, i.invoiceNumber)) out.push({ kind: 'Income', title: `${i.source || ''} ${i.description || ''}`.trim(), route: 'money' });
  return out.slice(0, 30);
}
