// Reads a calendar (.ics) from Apple Calendar, Google or Outlook into Atlas items. Pure: runs in
// the atlas-sources Edge Function (a copy, kept equal by tests) and in Node tests.
// Handles all-day and timed events, UTC or local times, and the usual repeats (RRULE daily /
// weekly with BYDAY / monthly / yearly, INTERVAL, COUNT, UNTIL, EXDATE).

const pad = (n) => String(n).padStart(2, '0');
const ymdUTC = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDaysYmd = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return ymdUTC(d); };
const dayIndex = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
const DOW = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/** Unfolds lines and splits "NAME;PARAM=x:value". */
export function icsLines(text) {
  const raw = String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  return raw.filter(Boolean).map((l) => {
    const i = l.indexOf(':');
    if (i < 0) return null;
    const head = l.slice(0, i).split(';');
    const params = {};
    for (const p of head.slice(1)) { const [k, v = ''] = p.split('='); params[k.toUpperCase()] = v.replace(/^"|"$/g, ''); }
    return { name: head[0].toUpperCase(), params, value: l.slice(i + 1) };
  }).filter(Boolean);
}
const unescape = (s) => String(s || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

/** A DTSTART-like value → { ymd, time|null } in time zone tz ('Z' times are converted). */
export function icsTime(value, params = {}, tz = 'Europe/Amsterdam') {
  const v = String(value || '');
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
  if (!m) return null;
  if (params.VALUE === 'DATE' || !m[4]) return { ymd: `${m[1]}-${m[2]}-${m[3]}`, time: null };
  if (m[7]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
      return { ymd: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
    } catch { return { ymd: ymdUTC(d), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` }; }
  }
  return { ymd: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

/** Events touching [from, to] (YYYY-MM-DD) → [{ id, title, start, end, startTime, endTime, allDay, where }]. */
export function icsEvents(text, { from, to, tz = 'Europe/Amsterdam', cal = '', max = 400 } = {}) {
  const lines = icsLines(text);
  const out = [];
  let ev = null;
  const overrides = new Map(); // UID → Set of RECURRENCE-ID days (moved occurrences come as their own VEVENT)
  const vevents = [];
  for (const l of lines) {
    if (l.name === 'BEGIN' && l.value === 'VEVENT') ev = { exdates: new Set() };
    else if (l.name === 'END' && l.value === 'VEVENT') { if (ev) vevents.push(ev); ev = null; }
    else if (ev) {
      if (l.name === 'SUMMARY') ev.title = unescape(l.value);
      else if (l.name === 'LOCATION') ev.where = unescape(l.value);
      else if (l.name === 'UID') ev.uid = l.value;
      else if (l.name === 'STATUS') ev.status = l.value;
      else if (l.name === 'DTSTART') ev.start = icsTime(l.value, l.params, tz);
      else if (l.name === 'DTEND') ev.end = icsTime(l.value, l.params, tz);
      else if (l.name === 'RRULE') ev.rrule = Object.fromEntries(l.value.split(';').map((kv) => kv.split('=')));
      else if (l.name === 'EXDATE') for (const x of l.value.split(',')) { const t = icsTime(x, l.params, tz); if (t) ev.exdates.add(t.ymd); }
      else if (l.name === 'RECURRENCE-ID') { const t = icsTime(l.value, l.params, tz); if (t) ev.recId = t.ymd; }
    }
  }
  for (const e of vevents) if (e.recId && e.uid) { if (!overrides.has(e.uid)) overrides.set(e.uid, new Set()); overrides.get(e.uid).add(e.recId); }
  for (const e of vevents) {
    if (!e.start || e.status === 'CANCELLED') continue;
    const allDay = !e.start.time;
    // All-day DTEND is exclusive; timed end keeps its day.
    let endYmd = e.end ? (allDay ? addDaysYmd(e.end.ymd, -1) : e.end.ymd) : e.start.ymd;
    if (endYmd < e.start.ymd) endYmd = e.start.ymd;
    const span = Math.round((Date.parse(`${endYmd}T12:00:00Z`) - Date.parse(`${e.start.ymd}T12:00:00Z`)) / 86400000);
    const push = (day) => {
      const end = addDaysYmd(day, span);
      if (end < from || day > to) return;
      out.push({ id: `ext-${cal}-${e.uid || e.title}-${day}`, title: e.title || '(no title)', start: day, end, startTime: e.start.time, endTime: e.end ? e.end.time : null, allDay, where: e.where || '' });
    };
    const skip = (day) => e.exdates.has(day) || (!e.recId && overrides.get(e.uid)?.has(day));
    if (!e.rrule || e.recId) { push(e.start.ymd); continue; }
    const r = e.rrule;
    const freq = r.FREQ; const interval = Math.max(1, +r.INTERVAL || 1);
    const count = r.COUNT ? +r.COUNT : Infinity;
    const until = r.UNTIL ? icsTime(r.UNTIL, {}, tz)?.ymd : null;
    const byday = (r.BYDAY || '').split(',').filter(Boolean).map((d) => DOW[d.slice(-2)]).filter((d) => d != null);
    let n = 0; let guard = 0;
    const startDay = e.start.ymd;
    const hit = (day) => { if (until && day > until) return false; n++; if (!skip(day)) push(day); return n < count; };
    if (freq === 'WEEKLY') {
      const days = byday.length ? byday : [dayIndex(startDay)];
      let week = addDaysYmd(startDay, -dayIndex(startDay)); // Sunday of the first week
      outer: while (guard++ < 3000) {
        for (const dw of [...days].sort()) {
          const day = addDaysYmd(week, dw);
          if (day < startDay) continue;
          if (day > to || (until && day > until)) break outer;
          if (!hit(day)) break outer;
        }
        week = addDaysYmd(week, 7 * interval);
      }
    } else if (freq === 'DAILY' || freq === 'MONTHLY' || freq === 'YEARLY') {
      let i = 0;
      while (guard++ < 5000) {
        let day;
        if (freq === 'DAILY') day = addDaysYmd(startDay, i * interval);
        else {
          const d = new Date(`${startDay}T12:00:00Z`);
          if (freq === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + i * interval); else d.setUTCFullYear(d.getUTCFullYear() + i * interval);
          day = ymdUTC(d);
          if (day.slice(8) !== startDay.slice(8)) { i++; continue; } // 31st in a short month: skipped, like Calendar does
        }
        i++;
        if (day > to || (until && day > until)) break;
        if (!hit(day)) break;
      }
    } else push(startDay);
    if (out.length > max) break;
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || String(a.startTime || '').localeCompare(String(b.startTime || ''))).slice(0, max);
}

/** Any public https calendar link (iCloud, Google, Outlook, Proton, a school or work timetable, a club…).
 * webcal:// → https://. Never an address on a private network, so the server is no way into one; the
 * server only returns the events it parsed, never the page, so it is no open proxy either. */
export function calendarUrl(u) {
  const s = String(u || '').trim().replace(/^webcals?:\/\//i, 'https://').replace(/^http:\/\//i, 'https://');
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const url = new URL(s);
    const h = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.username || url.password || (url.port && url.port !== '443')) return null;
    if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return null; // no bare names, no IP addresses
    if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)$/.test(h)) return null;
    return url.toString();
  } catch { return null; }
}
/** True when a body looks like an iCalendar file. */
export function looksLikeIcs(text) { return /^\s*(\uFEFF)?BEGIN:VCALENDAR/i.test(String(text || '').slice(0, 2000)); }
