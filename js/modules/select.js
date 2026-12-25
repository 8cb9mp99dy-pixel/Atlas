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
/** A goal made by a tap on "New goal" and never filled in: kept out of every list (1.9). */
export function isDraftGoal(doc, g) {
  const t = String(g.title || '').trim();
  if (t && t !== 'New goal') return false;
  if (g.why || g.notes || g.plan || g.where || g.coverId) return false;
  if ((g.links || []).length || (g.needs || []).length || (g.sections || []).length) return false;
  return !alive(doc.milestones).some((m) => m.goalId === g.id);
}
/** Goals that are real (not deleted, not an empty draft). */
export const realGoals = (doc) => alive(doc.goals).filter((g) => !isDraftGoal(doc, g));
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
/** Reminders are left out on purpose: they live in the Reminders card, never in a calendar. */
export function datedItems(doc, ext = []) {
  const out = [];
  const calColour = Object.fromEntries((doc.settings?.calendars || []).map((c) => [c.id, c.color]));
  for (const e of ext || []) out.push({ id: e.id, kind: 'linked', color: calColour[e.calId] || undefined, title: e.title, start: e.start, end: e.end || e.start, startTime: e.allDay ? null : e.startTime, endTime: e.allDay ? null : e.endTime, allDay: !!e.allDay, where: e.where, calName: e.calName, ref: { coll: 'linked', id: e.id } });
  for (const e of alive(doc.events)) {
    for (const o of occurrences(e)) out.push({ id: o.first ? `ev-${e.id}` : `ev-${e.id}-${o.start}`, kind: e.kind || 'personal', title: `${e.emoji ? `${e.emoji} ` : ''}${e.title}`, start: o.start, end: o.end, startTime: e.allDay ? null : e.startTime, endTime: e.allDay ? null : e.endTime, allDay: !!e.allDay || !e.startTime, color: e.color, where: e.location || '', repeats: !!(e.repeat && e.repeat.freq && e.repeat.freq !== 'none'), ref: { coll: 'events', id: e.id } });
  }
  for (const m of alive(doc.milestones)) if (m.due) out.push({ id: `ms-${m.id}`, kind: 'deadline', title: m.title, start: m.due, end: m.due, allDay: true, done: m.done, ref: { coll: 'milestones', id: m.id } });
  for (const p of alive(doc.projects)) if (p.deadline) out.push({ id: `pj-${p.id}`, kind: 'deadline', title: `${p.title} due`, start: p.deadline, end: p.deadline, allDay: true, ref: { coll: 'projects', id: p.id } });
  for (const b of alive(doc.blocked)) out.push({ id: `blk-${b.id}`, kind: 'blocked', title: b.label, start: b.start, end: b.end || b.start, allDay: true, ref: { coll: 'blocked', id: b.id } });
  return out;
}
/* ---- Repeating events (Apple Calendar's Repeat): every day, week, 2 weeks, month, year ---- */
export const REPEATS = [['none', 'Never'], ['daily', 'Every day'], ['weekdays', 'Every weekday'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year']];
/** Each time an event happens: [{ start, end, first }], at most 3 years ahead (or until its end). Pure. */
export function occurrences(e, { years = 3, max = 800, now = new Date() } = {}) {
  const freq = e.repeat && e.repeat.freq;
  const end0 = e.end || e.start;
  if (!e.start || !freq || freq === 'none') return [{ start: e.start, end: end0, first: true }];
  const span = daysBetween(parseYmd(e.start), parseYmd(end0));
  const s0 = parseYmd(e.start);
  // From about a year before today to `years` after today (an old birthday still shows this year).
  const limit = e.repeat.until || ymd(new Date(now.getFullYear() + years, now.getMonth(), now.getDate()));
  const back = parseYmd(ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate())));
  const gap = Math.max(0, daysBetween(s0, back));
  const i0 = !gap ? 0 : freq === 'daily' || freq === 'weekdays' ? gap : freq === 'weekly' ? Math.floor(gap / 7) : freq === 'biweekly' ? Math.floor(gap / 14)
    : freq === 'monthly' ? Math.max(0, (back.getFullYear() - s0.getFullYear()) * 12 + back.getMonth() - s0.getMonth() - 1) : freq === 'yearly' ? Math.max(0, back.getFullYear() - s0.getFullYear() - 1) : 0;
  const skip = new Set(e.repeat.skip || []);
  const out = [];
  for (let i = i0; out.length < max && i < i0 + 5000; i++) {
    let d;
    if (freq === 'daily' || freq === 'weekdays') d = addDays(s0, i);
    else if (freq === 'weekly') d = addDays(s0, i * 7);
    else if (freq === 'biweekly') d = addDays(s0, i * 14);
    else if (freq === 'monthly') { d = new Date(s0.getFullYear(), s0.getMonth() + i, s0.getDate()); if (d.getDate() !== s0.getDate()) continue; }
    else if (freq === 'yearly') { d = new Date(s0.getFullYear() + i, s0.getMonth(), s0.getDate()); if (d.getMonth() !== s0.getMonth()) continue; }
    else break;
    const k = ymd(d);
    if (k > limit) break;
    if (freq === 'weekdays' && (d.getDay() === 0 || d.getDay() === 6)) continue;
    if (skip.has(k)) continue;
    out.push({ start: k, end: ymd(addDays(d, span)), first: i === 0 });
  }
  return out.length ? out : [{ start: e.start, end: end0, first: true }];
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
/* ---- Search (2.0): accents and capitals ignored, words in any order, titles first ---- */
/** "Vélo  Été" → "velo ete". */
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Pure: [{ t, m }] pieces of `text`, m = true where a word of `q` matches (accents ignored). */
export function highlightParts(text, q) {
  const t = String(text || ''); const words = fold(q).split(' ').filter((w) => w.length > 0);
  if (!words.length || !t) return [{ t, m: false }];
  // Fold character by character so positions line up with the original text.
  const chars = [...t]; const folded = chars.map((c) => fold(c) || c.toLowerCase());
  const flat = folded.join(''); const map = []; folded.forEach((f, i) => { for (let k = 0; k < f.length; k++) map.push(i); });
  const on = new Array(chars.length).fill(false);
  for (const w of words) { let at = flat.indexOf(w); while (at >= 0) { for (let k = at; k < at + w.length; k++) on[map[k]] = true; at = flat.indexOf(w, at + w.length); } }
  const out = [];
  chars.forEach((c, i) => { const last = out[out.length - 1]; if (last && last.m === on[i]) last.t += c; else out.push({ t: c, m: on[i] }); });
  return out;
}
/** A short bit of `body` around the first matching word. */
function snippet(body, words) {
  const b = String(body || '').replace(/\s+/g, ' ').trim(); if (!b) return '';
  const f = fold(b); let at = -1; for (const w of words) { const i = f.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return '';
  const from = Math.max(0, at - 30); return `${from ? '…' : ''}${b.slice(from, from + 90)}${from + 90 < b.length ? '…' : ''}`;
}
const sel = (s) => s; // a CSS selector of the element to show on the page (see main.js → flashTarget)
/** Every match of `q` across Atlas, best first: [{ kind, title, route, hl, sub, score }]. */
export function searchAll(doc, q, { limit = 40 } = {}) {
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const out = [];
  const add = (kind, title, body, route, hl = '') => {
    const ft = fold(title); const all = `${ft} ${fold(body)}`;
    if (!words.every((w) => all.includes(w))) return;
    let score = 0;
    if (words.every((w) => ft.includes(w))) score += 10;
    if (ft.startsWith(words[0])) score += 5;
    for (const w of words) if (ft.includes(w)) score += 2;
    if (ft === words.join(' ')) score += 8;
    const sub = words.every((w) => ft.includes(w)) ? '' : snippet(body, words);
    out.push({ kind, title: String(title || '').trim() || '(untitled)', route, hl, sub, score });
  };
  const J = (xs, f = (x) => x) => (xs || []).map(f).filter(Boolean).join(' · ');
  for (const r of alive(doc.reminders)) add('Reminder', r.title, J([r.notes, ...(r.tags || [])]), `reminders/${r.id}`);
  for (const g of alive(doc.goals)) {
    add('Goal', g.title, J([g.why, g.notes, g.plan, g.where]), `goal/${g.id}`);
    (g.needs || []).forEach((n, i) => n && n.t && add('Goal · need', n.t, g.title, `goal/${g.id}`, sel(`[data-lst^="goals:${g.id}:needs:${i}:"]`)));
    (g.links || []).forEach((l, i) => l && (l.title || l.url) && add('Goal · link', l.title || l.url, J([l.url, g.title]), `goal/${g.id}`, sel(`[data-lst^="goals:${g.id}:links:${i}:"]`)));
    (g.sections || []).forEach((x, i) => x && (x.title || x.text) && add('Goal · section', x.title || g.title, J([x.text, g.title]), `goal/${g.id}`, sel(`[data-lst^="goals:${g.id}:sections:${i}:"]`)));
    (g.routes || []).forEach((r) => r && add('Goal · route', r.name, g.title, `goal/${g.id}`, sel(`[data-keep="route-${r.id}"]`)));
  }
  for (const m of alive(doc.milestones)) { const g = (doc.goals || []).find((x) => x.id === m.goalId); if (g && !g.deletedAt) add('Milestone', m.title, g.title, `goal/${g.id}`, sel(`[data-id="${m.id}"]`)); }
  for (const p of alive(doc.projects)) add('Project', p.title, p.description, `project/${p.id}`);
  for (const i of alive(doc.items)) add('Card', i.title, J([i.notes, i.column]), `project/${i.projectId}`, sel(`[data-id="${i.id}"]`));
  for (const p of alive(doc.places)) {
    add('Place', p.name, J([p.city, p.country, p.notes]), `place/${p.id}`);
    (p.needs || []).forEach((n, i) => n && n.t && add('Trip · requirement', n.t, p.name, `place/${p.id}`, sel(`[data-lst^="places:${p.id}:needs:${i}:"]`)));
    (p.routes || []).forEach((r) => r && add('Trip · route', r.name, p.name, `place/${p.id}`, sel(`[data-keep="route-${r.id}"]`)));
  }
  for (const e of alive(doc.events)) add('Event', e.title, J([e.notes, e.where]), `calendar/${e.start}`, sel(`[data-id="${e.id}"]`));
  for (const n of alive(doc.notes)) { const lines = String(n.text || '').split('\n'); add('Note', lines[0].slice(0, 80), lines.slice(1).join(' '), `note/${n.id}`); }
  for (const h of alive(doc.habits)) add('Habit', h.title, '', 'habits', sel(`[data-edit="habits:${h.id}:title"]`));
  for (const l of alive(doc.learning)) add('Learning', l.title, J([l.notes, l.link]), 'learning', sel(`[data-edit="learning:${l.id}:title"]`));
  for (const c of alive(doc.countdowns)) add('Countdown', c.title, c.date, 'countdowns', sel(`[data-edit="countdowns:${c.id}:title"]`));
  for (const j of alive(doc.journal)) if (String(j.text || '').trim()) add('Journal', j.date, j.text, 'journal', sel(`[data-day="${j.date}"]`));
  for (const w of alive(doc.wishes)) add(w.status === 'bought' ? 'Bought' : 'To buy', w.title, J([w.category, w.why]), `wishlist/${w.id}`);
  for (const p of alive(doc.places)) (p.food || []).forEach((n, i) => n && n.t && add('Trip · food', n.t, p.name, `place/${p.id}`, sel(`[data-lst^="places:${p.id}:food:${i}:"]`)));
  for (const i of alive(doc.income)) add('Income', `${i.source || ''} ${i.description || ''}`.trim(), i.invoiceNumber, 'income', sel(`[data-id="${i.id}"]`));
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
