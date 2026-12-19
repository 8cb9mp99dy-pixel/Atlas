// Writing into Apple Reminders (1.9.4). Apple Reminders has no web API, so Atlas asks the
// Shortcuts app to run one shortcut, named exactly "Add Reminder", through its URL scheme
// (shortcuts://x-callback-url/run-shortcut). The shortcut makes the reminder on this device and
// iCloud carries it to the iPhone, iPad and Mac. Nothing goes through a server; nothing is synced
// by Atlas. Shortcuts comes to the front for a moment: it cannot run silently.
// Everything is here; the pure parts (reminderPayload, shortcutUrl, shortcutError) are tested in Node.

export const SHORTCUT_NAME = 'Add Reminder';
// The keys the shortcut reads with "Get Dictionary Value". Keep them equal to Settings → Apple Reminders.
export const KEYS = ['title', 'notes', 'due', 'list', 'priority', 'url'];

const pad = (n) => String(n).padStart(2, '0');
/** Cut by characters (an emoji is never split in half), not by UTF-16 units. */
const cut = (s, n) => { const a = Array.from(String(s)); return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join(''); };

/** An iPhone, iPad (iPadOS says "Macintosh" but has touch) or Mac: where the Shortcuts app exists. */
export function isAppleDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  return /iPhone|iPad|iPod/.test(ua) || /Macintosh|Mac OS X/.test(ua);
}

/** "2026-12-20" + "18:30" → "2026-12-20T18:30:00+01:00" in this device's time zone (the offset of
 * that day, so summer time is right). A date alone takes 09:00: a reminder in Shortcuts needs a time. */
export function localIso(date, time) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());
  if (!m) throw new Error('That date is not valid. Use a real day (for example 20/12/2026).');
  const t = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim()) || (time ? null : [null, '9', '00']);
  if (!t) throw new Error('That time is not valid. Use hours and minutes, like 18:30.');
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], +t[1], +t[2]];
  const local = new Date(y, mo - 1, d, h, mi);
  if (local.getFullYear() !== y || local.getMonth() !== mo - 1 || local.getDate() !== d || h > 23 || mi > 59) {
    throw new Error('That date is not valid. Use a real day (for example 20/12/2026).');
  }
  const off = -local.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:00${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

const PRIORITY = { '': '', none: '', normal: '', low: 'Low', medium: 'Medium', high: 'High' };

/** Checks and cleans what goes to the shortcut. Throws with a message a person can read.
 * { title, notes?, due?: 'YYYY-MM-DD', time?: 'HH:MM', list?, priority?: low|normal|medium|high, url? } */
export function reminderPayload({ title, notes = '', due = '', time = '', list = '', priority = '', url = '' } = {}) {
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  if (!t) throw new Error('A reminder needs a title.');
  const p = PRIORITY[String(priority || '').toLowerCase()];
  const link = /^https?:\/\/\S+$/i.test(String(url || '').trim()) ? String(url).trim() : '';
  return {
    title: cut(t, 250),
    // Notes keep their line breaks; very long notes are cut so the link stays under what Shortcuts takes.
    notes: cut(String(notes || '').replace(/\r\n?/g, '\n').trim(), 1500),
    due: due ? localIso(due, time) : '',
    list: cut(String(list || '').trim(), 100),
    priority: p == null ? '' : p,
    url: link.length <= 1000 ? link : '',
  };
}

/** The link that runs the shortcut with the reminder as one JSON text. returnTo: where Shortcuts
 * comes back to (x-success / x-cancel / x-error get ?apple=added|cancelled|error added). */
export function shortcutUrl(payload, { returnTo = '', name = SHORTCUT_NAME } = {}) {
  const text = encodeURIComponent(JSON.stringify(payload));
  const n = encodeURIComponent(name);
  if (!returnTo) return `shortcuts://run-shortcut?name=${n}&input=text&text=${text}`;
  const back = (v) => encodeURIComponent(`${returnTo}${returnTo.includes('?') ? '&' : '?'}apple=${v}`);
  return `shortcuts://x-callback-url/run-shortcut?name=${n}&input=text&text=${text}&x-success=${back('added')}&x-cancel=${back('cancelled')}&x-error=${back('error')}`;
}

/** What to tell the person when Shortcuts comes back with an error (its errorMessage, any language). */
export function shortcutError(msg) {
  const m = String(msg || '');
  if (/find|found|exist|introuvable|trouv/i.test(m)) return `The shortcut "${SHORTCUT_NAME}" isn't on this device, or it was renamed. Build it once (Settings → Apple Reminders) with exactly that name.`;
  if (/permission|access|allow|autoris|accès|privacy/i.test(m)) return 'Shortcuts may not use Reminders. iPhone: Settings → Apps → Shortcuts → Reminders. Mac: System Settings → Privacy & Security → Reminders → Shortcuts.';
  if (/list|liste/i.test(m)) return 'Reminders has no list with that name. Leave the list empty to use your default list.';
  if (/date/i.test(m)) return 'Shortcuts could not read the date. Check the "Remind Me At" step of the shortcut.';
  return `The shortcut stopped${m ? `: ${cut(m, 160)}` : ''}.`;
}

/** The text copied where Shortcuts doesn't exist (Windows, Android, Linux). */
export function reminderText(p) {
  return [p.title, p.due ? `Due: ${p.due.slice(0, 16).replace('T', ' ')}` : '', p.list ? `List: ${p.list}` : '', p.priority ? `Priority: ${p.priority}` : '', p.notes, p.url].filter(Boolean).join('\n');
}

/**
 * The one function the app calls. On an Apple device it opens Shortcuts, which adds the reminder and
 * comes back to `returnTo`. Elsewhere it copies the reminder as text. Resolves to
 * { opened: true } when the page was left for Shortcuts, { copied: true } for the fallback, and
 * rejects with a readable message (bad input, or Shortcuts didn't open: not installed).
 */
export function addReminder(data, { returnTo = '' } = {}) {
  const p = reminderPayload(data); // throws on a missing title or a bad date
  if (!isAppleDevice()) {
    return navigator.clipboard.writeText(reminderText(p)).then(() => ({ copied: true }), () => { throw new Error('Copy failed: select the text and copy it yourself.'); });
  }
  const url = shortcutUrl(p, { returnTo });
  return new Promise((resolve, reject) => {
    let left = false;
    const onHide = () => { if (document.visibilityState === 'hidden') left = true; };
    const onBlur = () => { left = true; };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', onBlur);
    location.href = url;
    setTimeout(() => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onBlur);
      if (left) resolve({ opened: true });
      else reject(new Error('Shortcuts did not open. Is the Shortcuts app installed on this device? (On a Mac it needs macOS 12 or later.)'));
    }, 2500);
  });
}
