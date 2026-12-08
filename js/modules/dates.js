// Date maths and the quick-capture date reader. Pure: no DOM, no data. Weeks start on Monday,
// dates read dd/mm/yyyy, times 24 h. Dates are kept as local 'YYYY-MM-DD' strings and times as
// 'HH:MM', so nothing shifts with time zones.

const pad = (n) => String(n).padStart(2, '0');

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** The local day of a stored time ("2026-12-07T23:30:00Z" → "2026-12-08" in Amsterdam); a plain day stays. */
export function localDay(iso) {
  const s = String(iso || '');
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d) ? s.slice(0, 10) : ymd(d);
}
export function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
export function addDays(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return x;
}
export function addMonths(d, n) {
  const day = d.getDate();
  const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return x;
}
/** Whole days from a to b (dates only, DST-safe). */
export function daysBetween(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}
/** Monday of the week holding d. */
export function startOfWeek(d) {
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return addDays(d, -dow);
}
export const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export { DOW_SHORT, MONTH_SHORT, MONTH_LONG };

/** 12/01/2027 */
export function fmtDate(s) {
  const d = typeof s === 'string' ? parseYmd(s) : s;
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}
/** Fri 12 Jan (with the year only when it isn't this year's). */
export function fmtDay(s, now = new Date()) {
  const d = typeof s === 'string' ? parseYmd(s) : s;
  if (!d) return '';
  const base = `${DOW_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}
/** Today, Tomorrow, Yesterday, in 3 days, 2 days ago, else the day. */
export function fmtRelDay(s, now = today()) {
  const d = typeof s === 'string' ? parseYmd(s) : s;
  if (!d) return '';
  const n = daysBetween(now, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return `${DOW_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}`;
  return fmtDay(d, now);
}
export function monthKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
export function fmtMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_LONG[m - 1]} ${y}`;
}

/** The next due date of a repeating reminder after `fromYmd`. rec = { freq, interval }. */
export function nextOccurrence(fromYmd, rec) {
  const d = parseYmd(fromYmd);
  if (!d || !rec || !rec.freq || rec.freq === 'none') return null;
  const n = Math.max(1, Math.round(+rec.interval || 1));
  if (rec.freq === 'daily') return ymd(addDays(d, n));
  if (rec.freq === 'weekly') return ymd(addDays(d, 7 * n));
  // Months keep the reminder's own day (rec.day): 31 Jan → 28 Feb → 31 Mar, not 28 Mar.
  const months = rec.freq === 'monthly' ? n : rec.freq === 'yearly' ? 12 * n : 0;
  if (months) {
    const want = +rec.day || d.getDate();
    const first = new Date(d.getFullYear(), d.getMonth() + months, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return ymd(new Date(first.getFullYear(), first.getMonth(), Math.min(want, last)));
  }
  return null;
}

/* ---- Quick capture: "Call mum demain 18h", "Dentist next friday 9am", "Pay rent le 01/02" ---- */

const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const WEEKDAYS = [
  ['monday', 'mon', 'lundi'], ['tuesday', 'tue', 'tues', 'mardi'], ['wednesday', 'wed', 'mercredi'],
  ['thursday', 'thu', 'thur', 'thurs', 'jeudi'], ['friday', 'fri', 'vendredi'],
  ['saturday', 'sat', 'samedi'], ['sunday', 'sun', 'dimanche'],
];
const MONTHS = [
  ['january', 'jan', 'janvier', 'janv'], ['february', 'feb', 'fevrier', 'fev', 'fevr'], ['march', 'mar', 'mars'],
  ['april', 'apr', 'avril', 'avr'], ['may', 'mai'], ['june', 'jun', 'juin'], ['july', 'jul', 'juillet', 'juil'],
  ['august', 'aug', 'aout'], ['september', 'sep', 'sept', 'septembre'], ['october', 'oct', 'octobre'],
  ['november', 'nov', 'novembre'], ['december', 'dec', 'decembre'],
];
const wdIndex = (w) => WEEKDAYS.findIndex((names) => names.includes(w));
const monIndex = (w) => MONTHS.findIndex((names) => names.includes(w));
const WD = WEEKDAYS.flat().sort((a, b) => b.length - a.length).join('|');
const MO = MONTHS.flat().sort((a, b) => b.length - a.length).join('|');

/**
 * Reads a date and a time out of a short phrase (French or English).
 * → { title, date: 'YYYY-MM-DD' | null, time: 'HH:MM' | null }
 */
export function parseCapture(text, now = new Date()) {
  const original = String(text || '');
  let s = strip(original);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let date = null;
  let time = null;
  // Spans of the original text that held the date or time, cut out of the title at the end.
  const cuts = [];
  const take = (re, fn) => {
    if (date && time) return;
    const m = re.exec(s);
    if (!m) return;
    if (fn(m) === false) return;
    cuts.push([m.index, m.index + m[0].length]);
    s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
  };
  const setDate = (d) => { if (!date) date = ymd(d); };

  // Time first, so "18h" in "le 12/01 18h" isn't read as a day.
  const setTime = (h, m) => {
    if (time || h > 23 || m > 59) return false;
    time = `${pad(h)}:${pad(m)}`;
    return true;
  };
  take(/(?:^|\s)(?:at\s+|a\s+|@\s*)?(\d{1,2})(?::|\.)?(\d{2})?\s*(am|pm)(?=\s|$|[,.!?])/, (m) => {
    let h = +m[1]; const mi = +(m[2] || 0);
    if (h > 12) return false;
    if (m[3] === 'pm' && h < 12) h += 12;
    if (m[3] === 'am' && h === 12) h = 0;
    return setTime(h, mi);
  });
  take(/(?:^|\s)(?:a\s+|at\s+|vers\s+)?(\d{1,2})\s*h\s*(\d{2})?(?=\s|$|[,.!?])/, (m) => setTime(+m[1], +(m[2] || 0)));
  take(/(?:^|\s)(?:a\s+|at\s+|vers\s+)?(\d{1,2}):(\d{2})(?=\s|$|[,.!?])/, (m) => setTime(+m[1], +m[2]));
  take(/(?:^|\s)(?:a\s+|at\s+)?(midi|noon)(?=\s|$|[,.!?])/, () => setTime(12, 0));
  take(/(?:^|\s)(?:a\s+|at\s+)?(minuit|midnight)(?=\s|$|[,.!?])/, () => setTime(0, 0));
  take(/(?:^|\s)at\s+(\d{1,2})(?=\s|$|[,.!?])/, (m) => setTime(+m[1], 0));

  // Relative words.
  take(/(?:^|\s)(apres[- ]demain|day after tomorrow)(?=\s|$|[,.!?])/, () => setDate(addDays(base, 2)));
  take(/(?:^|\s)(aujourd'?hui|auj|today|tonight|ce soir)(?=\s|$|[,.!?])/, (m) => {
    setDate(base);
    if (/tonight|ce soir/.test(m[1]) && !time) time = '20:00';
  });
  take(/(?:^|\s)(demain|tomorrow|tmrw)(?=\s|$|[,.!?])/, () => setDate(addDays(base, 1)));
  take(/(?:^|\s)(?:in|dans)\s+(\d{1,3})\s*(days?|jours?|j|weeks?|semaines?|sem|months?|mois)(?=\s|$|[,.!?])/, (m) => {
    const n = +m[1];
    if (/^(d|j)/.test(m[2])) setDate(addDays(base, n));
    else if (/^(w|sem)/.test(m[2])) setDate(addDays(base, 7 * n));
    else setDate(addMonths(base, n));
  });
  take(/(?:^|\s)(next week|la semaine prochaine|semaine prochaine)(?=\s|$|[,.!?])/, () => setDate(addDays(startOfWeek(base), 7)));
  take(/(?:^|\s)(next month|le mois prochain|mois prochain)(?=\s|$|[,.!?])/, () => setDate(new Date(base.getFullYear(), base.getMonth() + 1, 1)));
  take(new RegExp(`(?:^|\\s)(?:next\\s+|this\\s+|on\\s+|ce\\s+)?(${WD})(?:\\s+(?:prochain|prochaine))?(?=\\s|$|[,.!?])`), (m) => {
    const target = wdIndex(m[1]);
    if (target < 0) return false;
    // "mon", "sun", "sat"… alone are ordinary words ("appeler mon frère", "sun cream"): only with next/this/on.
    if (m[1].length <= 5 && !/^(lundi|mardi|jeudi)$/.test(m[1]) && !/(next|this|on|ce)\s/.test(m[0])) return false;
    const dow = (base.getDay() + 6) % 7;
    let diff = (target - dow + 7) % 7;
    if (diff === 0) diff = 7;
    setDate(addDays(base, diff));
  });

  // Dates written out: 12/01, 12/01/2027, 12.01, 12 janvier, jan 12, January 12th.
  const fixYear = (d, explicitYear) => {
    if (!explicitYear && d < base) d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
    return d;
  };
  const valid = (y, mo, d) => mo >= 0 && mo < 12 && d >= 1 && d <= new Date(y, mo + 1, 0).getDate();
  take(/(?:^|\s)(?:le\s+|on\s+)?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?=\s|$|[,!?])/, (m) => {
    const d = +m[1]; const mo = +m[2] - 1;
    let y = m[3] ? +m[3] : base.getFullYear();
    if (y < 100) y += 2000;
    if (!valid(y, mo, d)) return false;
    setDate(fixYear(new Date(y, mo, d), !!m[3]));
  });
  take(new RegExp(`(?:^|\\s)(?:le\\s+|on\\s+|the\\s+)?(\\d{1,2})(?:st|nd|rd|th|er)?(?:\\s+of)?\\s+(${MO})\\.?(?:\\s+(\\d{4}))?(?=\\s|$|[,.!?])`), (m) => {
    const mo = monIndex(m[2]); const d = +m[1]; const y = m[3] ? +m[3] : base.getFullYear();
    if (!valid(y, mo, d)) return false;
    setDate(fixYear(new Date(y, mo, d), !!m[3]));
  });
  take(new RegExp(`(?:^|\\s)(?:on\\s+)?(${MO})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s|$|[,.!?])`), (m) => {
    const mo = monIndex(m[1]); const d = +m[2]; const y = m[3] ? +m[3] : base.getFullYear();
    if (!valid(y, mo, d)) return false;
    setDate(fixYear(new Date(y, mo, d), !!m[3]));
  });

  // A time alone means the next time that hour comes: today, or tomorrow if it has passed.
  if (time && !date) {
    const [h, mi] = time.split(':').map(Number);
    const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, mi);
    date = ymd(at > now ? base : addDays(base, 1));
  }

  // Title = the original text without the date words (same positions: strip() keeps lengths
  // for Latin text, and anything else is only trimmed).
  let title = original;
  if (strip(original).length === original.length) {
    cuts.sort((a, b) => b[0] - a[0]).forEach(([a, b]) => { title = title.slice(0, a) + ' ' + title.slice(b); });
  }
  title = title.replace(/\s+/g, ' ').trim().replace(/[\s,;:-]+$/, '').replace(/\s+(?:at|a|à|le|on|the|pour|for)$/i, '').trim();
  return { title, date, time };
}
