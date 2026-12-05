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
  const n = Number(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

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
