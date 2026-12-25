// 2.0 Phase 7: which notifications are due (pure). Used by the atlas-push Edge Function every
// minute, and tested in Node (tests/sql/atlas-push.test.js). Reminders and Atlas events only.
// - A reminder notifies at its day and time, or at 09:00 when it only has a day.
// - An event notifies `lead` minutes before it starts (30 by default); an all-day event at 09:00.
// - Quiet hours 22:00–08:00: what falls inside waits until 08:00.
// - Reminders already sent to Apple Reminders notify there: skipped unless the user asks.
// - Events from linked calendars are not in the document: never notified.
// - Done, deleted or past items never notify. Each { key } is sent once per device (the caller
//   keeps the keys sent); a changed time makes a new key, so it notifies again.
// The text holds the title and the time only, never amounts.

const pad = (n) => String(n).padStart(2, '0');
/** The wall time in a time zone → the instant (ms). Handles both clock changes. */
export function zonedToUtc(ymd, hm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = hm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  let t = guess - off(guess);
  t = guess - off(t);
  return t;
}
/** An instant → { ymd, hm } in a time zone. */
export function localParts(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
/** Quiet hours: a time from 22:00 to 07:59 waits until 08:00 (the same morning or the next). */
export function afterQuiet(ms, tz, { from = 22, to = 8 } = {}) {
  const { ymd, hm } = localParts(ms, tz);
  const h = +hm.slice(0, 2);
  if (h >= from) return zonedToUtc(addDays(ymd, 1), `${pad(to)}:00`, tz);
  if (h < to) return zonedToUtc(ymd, `${pad(to)}:00`, tz);
  return ms;
}

const alive = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && !r.deletedAt);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{1,2}:\d{2}$/;
const hmOf = (t) => (TIME.test(t || '') ? `${pad(+t.split(':')[0])}:${t.split(':')[1]}` : '');

/** Days an event happens on, among `days` (YYYY-MM-DD), following its repeat (as in Atlas). */
function eventDays(e, days) {
  const f = e.repeat && e.repeat.freq;
  const skip = new Set((e.repeat && e.repeat.skip) || []);
  if (!f || f === 'none') return days.filter((d) => d === e.start);
  return days.filter((d) => {
    if (d < e.start || skip.has(d) || (e.repeat.until && d > e.repeat.until)) return false;
    const a = new Date(`${e.start}T12:00:00Z`); const b = new Date(`${d}T12:00:00Z`);
    const diff = Math.round((b - a) / 86400000);
    if (f === 'daily') return true;
    if (f === 'weekdays') return b.getUTCDay() !== 0 && b.getUTCDay() !== 6;
    if (f === 'weekly') return diff % 7 === 0;
    if (f === 'biweekly') return diff % 14 === 0;
    if (f === 'monthly') return a.getUTCDate() === b.getUTCDate();
    if (f === 'yearly') return a.getUTCDate() === b.getUTCDate() && a.getUTCMonth() === b.getUTCMonth();
    return false;
  });
}

/**
 * doc → notifications due now: [{ key, title, body, url, at }].
 * opts: { now (ms), tz, lead (minutes), appleSent: Set of reminder ids, pushApple, window (ms) }
 * "Due now" = its (quiet-adjusted) time is in (now − window, now]: a missed minute is caught up.
 */
export function dueNotifications(doc, { now = Date.now(), tz = 'Europe/Amsterdam', lead = 30, appleSent = new Set(), pushApple = false, window = 6 * 3600000 } = {}) {
  const out = [];
  const today = localParts(now, tz).ymd;
  const days = [addDays(today, -1), today, addDays(today, 1)];
  const push = (key, title, body, url, at) => { if (at <= now && at > now - window) out.push({ key, title: String(title).slice(0, 120), body, url, at }); };
  for (const r of alive(doc.reminders)) {
    if (r.status === 'done' || !DATE.test(r.due || '')) continue;
    if (!pushApple && (appleSent.has(r.id) || r.appleSentAt)) continue;
    const hm = hmOf(r.time) || '09:00';
    const at = afterQuiet(zonedToUtc(r.due, hm, tz), tz);
    push(`rem:${r.id}:${r.due}T${hm}`, r.title || 'Reminder', r.time ? `Reminder · ${hm}` : 'Reminder · today', `#/reminders/${r.id}`, at);
  }
  for (const e of alive(doc.events)) {
    if (!DATE.test(e.start || '')) continue;
    const timed = !e.allDay && hmOf(e.startTime);
    for (const d of eventDays(e, days)) {
      const start = timed ? zonedToUtc(d, hmOf(e.startTime), tz) : zonedToUtc(d, '09:00', tz);
      const at = afterQuiet(timed ? start - Math.max(0, lead) * 60000 : start, tz);
      push(`ev:${e.id}:${d}T${timed ? hmOf(e.startTime) : 'day'}:${timed ? lead : 0}`, e.title || 'Event', timed ? `${hmOf(e.startTime)}${e.endTime ? `–${hmOf(e.endTime)}` : ''}${e.location ? ` · ${String(e.location).slice(0, 60)}` : ''}` : 'Today', `#/calendar/${d}`, at);
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
