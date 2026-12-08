// iCalendar (RFC 5545) for Atlas: events, trips, deadlines, blocked periods. Reminders stay out of
// every calendar (the user's rule, 8 Dec 2026).
// Pure and shared: the browser uses it for "Download .ics", and the atlas-ics Edge Function
// imports the same file for the subscribed feed (tools/dev/copy-shared.js keeps the copy equal).

const pad = (n) => String(n).padStart(2, '0');

/** Escapes text values: backslash, semicolon, comma, new lines. */
export function icsEscape(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets (UTF-8), continuation lines start with one space. */
export function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let curLen = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // continuation lines carry a leading space
    if (curLen + n > limit) { out.push(cur); cur = ''; curLen = 0; }
    cur += ch; curLen += n;
  }
  out.push(cur);
  return out.map((l, i) => (i ? ` ${l}` : l)).join('\r\n');
}

const dateVal = (ymd) => ymd.replace(/-/g, '');
const RRULE = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
function nextDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + 1));
  return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}`;
}
const local = (ymd, hm) => `${dateVal(ymd)}T${(hm || '00:00').replace(':', '')}00`;
function utcStamp(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
/** A stable SEQUENCE from the last edit time, so every edit counts up and calendars refresh. */
const sequence = (iso) => Math.max(0, Math.floor(((Date.parse(iso) || 0) - Date.UTC(2026, 0, 1)) / 1000));

/**
 * items: [{ uid, title, start: 'YYYY-MM-DD', end?: 'YYYY-MM-DD' (inclusive), startTime?, endTime?,
 *   allDay, notes?, location?, category?, updatedAt, cancelled? }]
 */
export function buildIcs(items, { name = 'Atlas', tz = 'Europe/Amsterdam' } = {}) {
  const L = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atlas//Atlas 1.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(name)}`, `X-WR-TIMEZONE:${tz}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M',
  ];
  for (const it of items) {
    if (!it || !it.start) continue;
    L.push('BEGIN:VEVENT');
    L.push(`UID:${it.uid}@atlas`);
    L.push(`DTSTAMP:${utcStamp(it.updatedAt)}`);
    L.push(`SEQUENCE:${sequence(it.updatedAt)}`);
    const end = it.end && it.end >= it.start ? it.end : it.start;
    if (it.allDay || !it.startTime) {
      L.push(`DTSTART;VALUE=DATE:${dateVal(it.start)}`);
      L.push(`DTEND;VALUE=DATE:${nextDay(end)}`); // DTEND is exclusive for whole days
    } else {
      L.push(`DTSTART;TZID=${tz}:${local(it.start, it.startTime)}`);
      let endTime = it.endTime;
      if (!endTime) { const [h, m] = it.startTime.split(':').map(Number); endTime = `${pad(Math.min(23, h + 1))}:${pad(m)}`; }
      L.push(`DTEND;TZID=${tz}:${local(end, endTime)}`);
    }
    L.push(`SUMMARY:${icsEscape(it.title || 'Untitled')}`);
    if (it.notes) L.push(`DESCRIPTION:${icsEscape(it.notes)}`);
    if (it.location) L.push(`LOCATION:${icsEscape(it.location)}`);
    if (it.category) L.push(`CATEGORIES:${icsEscape(it.category)}`);
    if (it.url) L.push(`URL:${String(it.url).replace(/[\r\n]/g, '')}`);
    if (it.repeat && RRULE[it.repeat.freq]) {
      const until = it.repeat.until ? `;UNTIL=${dateVal(it.repeat.until)}${it.allDay || !it.startTime ? '' : 'T235959Z'}` : '';
      L.push(`RRULE:${RRULE[it.repeat.freq]}${until}`);
      for (const x of it.repeat.skip || []) L.push(it.allDay || !it.startTime ? `EXDATE;VALUE=DATE:${dateVal(x)}` : `EXDATE;TZID=${tz}:${local(x, it.startTime)}`);
    }
    L.push(`STATUS:${it.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
    if (it.allDay || !it.startTime) L.push('TRANSP:TRANSPARENT');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}

/** Everything dated in an Atlas document, as calendar items (deleted ones as cancelled). */
export function docToIcsItems(doc) {
  const out = [];
  const cancelled = (r) => !!r.deletedAt;
  for (const e of doc.events || []) {
    out.push({ uid: `ev-${e.id}`, title: e.title, start: e.start, end: e.end, startTime: e.allDay ? null : e.startTime,
      endTime: e.allDay ? null : e.endTime, allDay: !!e.allDay, notes: e.notes, location: e.location, url: e.url, repeat: e.repeat, category: e.kind, updatedAt: e.updatedAt, cancelled: cancelled(e) });
  }
  for (const b of doc.blocked || []) {
    out.push({ uid: `blk-${b.id}`, title: b.label || 'Blocked', start: b.start, end: b.end, allDay: true, category: 'blocked',
      updatedAt: b.updatedAt, cancelled: cancelled(b) });
  }
  for (const m of doc.milestones || []) {
    if (!m.due) continue;
    out.push({ uid: `ms-${m.id}`, title: `Milestone: ${m.title}`, start: m.due, allDay: true, category: 'deadline', updatedAt: m.updatedAt, cancelled: cancelled(m) });
  }
  for (const p of doc.projects || []) {
    if (!p.deadline) continue;
    out.push({ uid: `pj-${p.id}`, title: `Deadline: ${p.title}`, start: p.deadline, allDay: true, category: 'deadline', updatedAt: p.updatedAt, cancelled: cancelled(p) });
  }
  return out;
}
