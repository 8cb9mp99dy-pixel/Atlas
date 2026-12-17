// Money: formatting (with the eye that hides every amount) and the month maths. Pure apart
// from the hide switch, which the app sets from the settings.

let hidden = false;
export const setHidden = (v) => { hidden = !!v; };
export const isHidden = () => hidden;

const nf = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** €1,234.56 — or ••• when amounts are hidden. Every amount on screen goes through here. */
export function fmtMoney(v, { whole = false, sign = false, force = false } = {}) {
  if (hidden && !force) return '€ •••';
  const n = +v || 0;
  const s = (whole ? nf0 : nf).format(Math.abs(n));
  if (n < 0) return `−${s}`;
  return sign && n > 0 ? `+${s}` : s;
}
export function fmtPct(v) {
  if (v == null || !isFinite(v)) return '–';
  return `${Math.round(v * 100)}%`;
}

/** Reads "12,50", "1.234,56", "€ 12.5", "1,234.56" as a number (European commas first). */
export function parseAmount(text) {
  let s = String(text ?? '').replace(/[€\s]/g, '').replace(/eur/i, '');
  if (!s) return null;
  const neg = /^[-−]/.test(s);
  s = s.replace(/^[-−+]/, '');
  const lastComma = s.lastIndexOf(','); const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  else if (lastComma >= 0) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "1.600" = 1600 (European thousands)
  const n = Number(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

/** French Mac keyboards (AZERTY) give & é " ' ( § è ! ç à on the digit keys without Shift (and
 * § where 6 should be with Caps Lock): money fields read them as the digits they stand for. */
const AZERTY = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '§': '6', 'è': '7', '!': '8', 'ç': '9', 'à': '0' };
export const azertyDigits = (s) => String(s ?? '').replace(/[&é"'(§è!çà]/g, (c) => AZERTY[c]);

/* ---- VAT (BTW): 21 %. A freelance or business payment is typed as the client pays it (VAT
   included); Atlas keeps only what is yours: amount = typed ÷ 1.21. Salaries have no VAT. ---- */
export const VAT_RATE = 0.21;
export const exVat = (gross) => Math.round(((+gross || 0) / (1 + VAT_RATE)) * 100) / 100;
/** { gross, net, vat } for a line with VAT, else null. */
export function incomeVat(i) {
  if (!i || !i.vat) return null;
  const gross = +i.gross || 0; const net = +i.amount || 0;
  return { gross, net, vat: Math.round((gross - net) * 100) / 100 };
}
/** The record change when the typed amount is set: with VAT, gross = typed and amount = typed ÷ 1.21. */
export function incomeAmountPatch(i, typed) {
  if (typed == null) return { amount: null, gross: null };
  return i && i.vat ? { gross: typed, amount: exVat(typed) } : { amount: typed, gross: null };
}
/** Turning VAT on keeps what you typed as the total paid; turning it off puts the total back. */
export function incomeVatToggle(i) {
  if (i.vat) return { vat: false, amount: i.gross ?? i.amount ?? null, gross: null };
  return { vat: true, gross: i.amount ?? null, amount: i.amount == null ? null : exVat(i.amount) };
}
/** New lines: freelance and business have VAT on, salary and other off. */
export const vatByDefault = (section) => section === 'freelance' || section === 'business';

/**
 * The month on the Money pin: received comes from Trackr's In, spent from Trackr's Out.
 * Atlas only adds what is still expected. → { earned, spent, net, rate, expected }
 */
export function monthSummary(trackrMonth, expectedIncome) {
  const earned = trackrMonth ? +trackrMonth.in || 0 : 0;
  const spent = trackrMonth ? +trackrMonth.out || 0 : 0;
  const net = earned - spent;
  const rate = earned > 0 ? net / earned : null;
  const expected = (expectedIncome || []).filter((i) => !i.deletedAt && i.status === 'expected')
    .reduce((s, i) => s + (+i.amount || 0), 0);
  return { earned, spent, net, rate, expected };
}

/** Expected income grouped: overdue (date passed), this month, later. */
export function expectedGroups(income, todayYmd) {
  const open = (income || []).filter((i) => !i.deletedAt && i.status === 'expected')
    .sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));
  const month = todayYmd.slice(0, 7);
  return {
    late: open.filter((i) => i.date && i.date < todayYmd),
    thisMonth: open.filter((i) => i.date && i.date >= todayYmd && i.date.slice(0, 7) === month),
    later: open.filter((i) => !i.date || i.date.slice(0, 7) > month),
    total: open.reduce((s, i) => s + (+i.amount || 0), 0),
  };
}

/** Expected income per client (same name, any case or spacing): late ones first, then the soonest.
 * [{ key, name, total, n, next, late, items }] — `next` is the earliest date, `late` how many are past due. */
export function expectedByPayer(income, todayYmd) {
  const by = new Map();
  for (const i of (income || []).filter((x) => !x.deletedAt && x.status === 'expected')) {
    const name = String(i.source || i.description || 'Income').trim().replace(/\s+/g, ' ');
    const key = name.toLowerCase();
    const g = by.get(key) || { key, name, total: 0, n: 0, next: '', late: 0, items: [] };
    g.total += +i.amount || 0; g.n++; g.items.push(i);
    if (i.date && (!g.next || i.date < g.next)) g.next = i.date;
    if (i.date && i.date < todayYmd) g.late++;
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => (b.late > 0) - (a.late > 0) || String(a.next || '9').localeCompare(String(b.next || '9')) || b.total - a.total);
}

/* ---- Expected income: sections, ways of being paid, payers' logos ---- */
export const INCOME_SECTIONS = [['freelance', 'Freelance', 'briefcase'], ['salary', 'Salary', 'building-2'], ['business', 'Business', 'store'], ['other', 'Other', 'coins']];
export const PAY_METHODS = [['', 'How paid?'], ['bank', 'Bank transfer'], ['paypal', 'PayPal'], ['stripe', 'Stripe'], ['wise', 'Wise'], ['platform', 'Platform (Malt, Upwork…)'], ['cash', 'Cash'], ['card', 'Card / Tikkie'], ['other', 'Other']];
/** The section of an income line: its own, else from the old kind (invoice → freelance, payslip → salary). */
export function incomeSection(i) {
  if (i && INCOME_SECTIONS.some(([k]) => k === i.section)) return i.section;
  return i && i.kind === 'payslip' ? 'salary' : i && i.kind === 'invoice' ? 'freelance' : 'other';
}
/** Expected totals per section, biggest first: [{ key, name, icon, total, count }]. */
export function sectionTotals(income) {
  const open = (income || []).filter((i) => !i.deletedAt && i.status === 'expected');
  return INCOME_SECTIONS.map(([key, name, ic]) => {
    const rows = open.filter((i) => incomeSection(i) === key);
    return { key, name, icon: ic, total: rows.reduce((s, i) => s + (+i.amount || 0), 0), count: rows.length };
  }).filter((x) => x.count).sort((a, b) => b.total - a.total);
}
/** "acme.com", "https://www.acme.com/x" → "acme.com" (or '' if it isn't a web address). */
export function siteDomain(v) {
  const m = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec(String(v || '').trim());
  return m ? m[1].toLowerCase() : '';
}
