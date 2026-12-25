// 2.0 Phase 5c: import a list from text, everywhere it helps (never on the board).
// One item per line, fields separated by "|", only the name required. Also: plain lines,
// "- " lists, "[ ]" / "[x]", and .csv (comma or semicolon, quotes). "#" starts a comment.
// European prices (1.234,50) and dates (24/12/2026). Text stays text: nothing is read as HTML.
// Pure: templates, parsing, the preview rows. The window is in views/import.js.
import { parseAmount } from './money.js';
import { normUrl } from './blocks.js';

export const MAX_LINES = 500;

const T = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
/** Every list you can import into. fields[0] is always the name. */
export const IMPORTS = {
  needs: { name: 'Things I need', fields: [T('t', 'Name'), T('qty', 'Quantity', 'number'), T('price', 'Price', 'money'), T('url', 'Link', 'url'), T('note', 'Note')],
    examples: ['Headlamp | 1 | 35 € | https://example.com/headlamp | 200 lumens minimum', 'Trail shoes | 1 | 135 €'] },
  reqs: { name: 'Requirements', fields: [T('t', 'Name'), T('kind', 'Kind', 'choice', { choices: { document: 'doc', doc: 'doc', booking: 'booking', gear: 'gear' } }), T('due', 'Due date', 'date'), T('url', 'Link', 'url')],
    examples: ['Passport valid 6 months | document | 01/03/2027', 'Ryokan, 2 nights | booking | 15/02/2027 | https://example.com/ryokan'] },
  food: { name: 'Food', fields: [T('t', 'Name'), T('kind', 'Kind', 'choice', { choices: { eat: 'eat', 'place to eat': 'eat', dish: 'dish', meal: 'meal', carry: 'carry', 'to carry': 'carry' } }), T('due', 'Day', 'date'), T('url', 'Link', 'url')],
    examples: ['Nishiki market | eat', 'Water 2 L | carry'] },
  wishes: { name: 'To buy', fields: [T('title', 'Name'), T('price', 'Price', 'money'), T('category', 'Category'), T('priority', 'Priority', 'choice', { choices: { high: 'high', normal: 'normal', low: 'low' } }), T('url', 'Link', 'url'), T('why', 'Why')],
    examples: ['Tent for two | 289 € | Gear | high | https://example.com/tent', 'Socks | 15 € | Clothes'] },
  milestones: { name: 'Milestones', fields: [T('title', 'Name'), T('due', 'Due date', 'date')], examples: ['Run 10 km | 15/01/2027', 'Sign up for the race'] },
  cards: { name: 'Project cards', fields: [T('title', 'Name'), T('due', 'Due date', 'date')], examples: ['Write the about page | 10/01/2027', 'Pick a domain name'] },
  reminders: { name: 'Reminders', fields: [T('title', 'Name'), T('due', 'Date', 'date'), T('time', 'Time', 'time'), T('priority', 'Priority', 'choice', { choices: { high: 'high', normal: 'normal', low: 'low' } })],
    examples: ['Call the bike shop | 28/12/2026 | 17:00', 'Renew the passport | 15/01/2027 | | high'] },
  places: { name: 'Places', fields: [T('name', 'Name'), T('city', 'City'), T('country', 'Country'), T('status', 'Status', 'choice', { choices: { wishlist: 'wishlist', planned: 'planned', booked: 'booked', visited: 'visited' } })],
    examples: ['Kyoto | Kyoto | Japan | planned', 'Lofoten | | Norway | wishlist'] },
  learning: { name: 'Learning', fields: [T('title', 'Name'), T('link', 'Link', 'url'), T('progress', 'Progress %', 'number')], examples: ['Spanish B1 | | 35', 'Statistics with R | https://example.com/course'] },
  habits: { name: 'Habits', fields: [T('title', 'Name')], examples: ['Read 20 minutes', 'Stretch'] },
  countdowns: { name: 'Countdowns', fields: [T('title', 'Name'), T('date', 'Date', 'date')], examples: ['Trip to Kyoto | 12/04/2027', 'Exam week | 18/01/2027'] },
  income: { name: 'Expected income', fields: [T('source', 'Who pays'), T('amount', 'Amount', 'money'), T('date', 'Expected on', 'date'), T('description', 'What for')],
    examples: ['Studio Nord | 1.210,00 € | 31/01/2027 | Website, invoice 2027-01', 'Salary | 840 € | 25/01/2027'] },
};

/** The .txt you download: short instructions and two example lines. */
export function templateText(kind) {
  const s = IMPORTS[kind];
  const head = s.fields.map((f) => f.label + (f.type === 'choice' ? ` (${[...new Set(Object.values(f.choices))].join(' / ')})` : '')).join(' | ');
  return [
    `# Atlas · import into: ${s.name}`,
    '# One item per line. Separate the fields with |. Only the first one, the name, is needed.',
    `# Fields: ${head}`,
    '# Prices like 1.234,50 € · dates like 24/12/2026 · a line starting with # is a comment.',
    '# Plain lines, "- " lists, "[ ]" / "[x]" boxes and .csv files work too.',
    '#',
    ...s.examples,
    '',
  ].join('\n');
}

/** "24/12/2026", "24-12-26", "2026-12-24", "24.12.2026" → "2026-12-24"; "" for nothing; null if not a date. */
export function parseDate(s) {
  const v = String(s || '').trim();
  if (!v) return '';
  let y; let m; let d;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (r) [, y, m, d] = r.map(Number);
  else if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(v))) { [, d, m, y] = r.map(Number); if (y < 100) y += 2000; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
/** One CSV line (comma or semicolon), quotes allowed. */
export function csvSplit(line, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** One line → { values, done, error }. */
export function parseLine(raw, kind, { sep = '|' } = {}) {
  const spec = IMPORTS[kind];
  let line = String(raw);
  let done = false;
  const m = /^\s*(?:[-–—*•]\s+|\d{1,4}[.)]\s+)?(\[[ xX]\]\s*)?/.exec(line);
  if (m) { done = /\[[xX]\]/.test(m[1] || ''); line = line.slice(m[0].length); }
  const parts = sep === '|' ? line.split('|').map((x) => x.trim()) : csvSplit(line, sep);
  const values = {}; const problems = [];
  spec.fields.forEach((f, i) => {
    const v = (parts[i] ?? '').trim();
    if (!v) return;
    if (f.type === 'money' || f.type === 'number') {
      const n = parseAmount(v.replace(/€|eur/gi, '').trim());
      if (n == null || !isFinite(n)) problems.push(`${f.label.toLowerCase()} “${v}” is not a number`); else values[f.key] = n;
    } else if (f.type === 'date') {
      const d = parseDate(v);
      if (d === null) problems.push(`${f.label.toLowerCase()} “${v}” is not a date (use 24/12/2026)`); else values[f.key] = d;
    } else if (f.type === 'time') {
      const t = /^(\d{1,2})[:h.](\d{2})$/.exec(v);
      if (!t || +t[1] > 23 || +t[2] > 59) problems.push(`time “${v}” is not understood (use 17:30)`); else values[f.key] = `${t[1].padStart(2, '0')}:${t[2]}`;
    } else if (f.type === 'url') {
      const u = normUrl(v);
      if (!u || !/^https?:/i.test(u)) problems.push(`link “${v}” is not a web address`); else values[f.key] = u;
    } else if (f.type === 'choice') {
      const c = f.choices[fold(v)];
      if (!c) problems.push(`${f.label.toLowerCase()} “${v}”: use ${[...new Set(Object.values(f.choices))].join(', ')}`); else values[f.key] = c;
    } else values[f.key] = v.slice(0, 500);
  });
  if (parts.length > spec.fields.length && parts.slice(spec.fields.length).some(Boolean)) problems.push(`more than ${spec.fields.length} fields`);
  const nameKey = spec.fields[0].key;
  if (!values[nameKey]) return { values, done, error: 'no name' };
  return { values, done, error: problems.join('; ') };
}

/** The whole text → preview rows: [{ n, raw, values, done, error, dup, on }]. existing = names already in the list. */
export function parseImport(text, kind, { existing = [], csv = false } = {}) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let sep = '|';
  const firstReal = lines.find((l) => l.trim() && !l.trim().startsWith('#')) || '';
  if (csv || (!firstReal.includes('|') && /[;,]/.test(firstReal) && lines.filter((l) => l.includes(firstReal.includes(';') ? ';' : ',')).length > 1)) sep = firstReal.includes(';') ? ';' : ',';
  const spec = IMPORTS[kind];
  const seen = new Set(existing.map(fold));
  const rows = [];
  let skippedHeader = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    // A CSV header line (its first cell is a field's name) is not an item.
    if (sep !== '|' && !skippedHeader && !rows.length) {
      const cells = csvSplit(raw, sep).map(fold);
      if (spec.fields.some((f) => fold(f.label) === cells[0] || fold(f.key) === cells[0] || cells[0] === 'name')) { skippedHeader = true; continue; }
    }
    if (rows.length >= MAX_LINES) { rows.push({ n: i + 1, raw, values: {}, done: false, error: `more than ${MAX_LINES} lines: the rest is left out`, dup: false, on: false, stop: true }); break; }
    const p = parseLine(raw, kind, { sep });
    const name = p.values[spec.fields[0].key];
    const dup = !!name && seen.has(fold(name));
    if (name) seen.add(fold(name));
    rows.push({ n: i + 1, raw, ...p, dup, on: !p.error && !dup });
  }
  return rows;
}
