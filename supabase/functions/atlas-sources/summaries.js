// Pure: turns the full Trackr and Racine documents into the small summaries the board shows.
// Runs in the atlas-sources Edge Function (Deno) and in Node tests. Nothing here writes anywhere.

const ymdOf = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

/** Today in a time zone, as YYYY-MM-DD. */
export function todayIn(tz, now = new Date()) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  } catch { return ymdOf(now); }
}

/* ---------------- Trackr ---------------- */

/** A transaction in euros: the rate of its own day when Trackr has it, else today's rate. */
export function txEUR(t, rates = {}) {
  const amt = Math.abs(Number(t.amount) || 0);
  const ccy = (t.currency || 'EUR').toUpperCase();
  if (ccy === 'EUR') return amt;
  if (t.fxDay && t.fxDay.ccy === ccy && t.fxDay.date === t.date && Number(t.fxDay.rate) > 0) return amt / Number(t.fxDay.rate);
  const r = Number(rates[ccy]);
  return r > 0 ? amt / r : amt;
}

function categoryNames(cats) {
  const names = {};
  for (const kind of Object.keys(cats || {})) {
    for (const c of cats[kind] || []) {
      names[c.id] = c.name;
      for (const s of c.subcategories || c.subs || []) names[s.id] = `${c.name}`;
    }
  }
  return names;
}

/** Trackr's own rule (txInvestSign in its app.js): +1 money put into investing, −1 taken back, 0 not
 * ticked. A ticked expense is +1; a ticked transfer is −1 when it comes out of a broker (brk:) or an
 * exchange (cx:) and doesn't go into another one, else +1. Nothing counts unless "Count as investing" is ticked. */
const investingEnd = (ref) => /^(brk|cx):./.test(String(ref || ''));
export function investSign(t) {
  if (!t || !t.invest) return 0;
  if (t.type === 'expense') return 1;
  if (t.type !== 'transfer') return 0;
  return investingEnd(t.from) && !investingEnd(t.to) ? -1 : 1;
}

/** Trackr data → { month, months, netWorth, netWorthTrend, netWorthDaily, netWorthPeak, pockets }. */
export function trackrSummary(raw, todayYmd) {
  const data = raw && raw.data && !raw.budgetTransactions ? raw.data : raw;
  if (!data || typeof data !== 'object') throw new Error('Trackr sent nothing.');
  const rates = data.fxRates || data.rates || {};
  const ym = todayYmd.slice(0, 7);
  const names = categoryNames(data.categories);
  const byMonth = new Map();
  const cat = new Map();
  for (const t of data.budgetTransactions || []) {
    if (!t || t.deleted || !t.date || (t.type !== 'income' && t.type !== 'expense')) continue;
    if (t.nature === 'Fixed' && t.date > todayYmd) continue; // planned bills not yet paid
    if (t.date > todayYmd) continue;
    const m = t.date.slice(0, 7);
    const row = byMonth.get(m) || { ym: m, in: 0, out: 0 };
    const v = txEUR(t, rates);
    if (t.type === 'income') row.in += v; else row.out += v;
    byMonth.set(m, row);
    if (m === ym && t.type === 'expense') {
      const n = names[t.categoryId] || 'Other';
      cat.set(n, (cat.get(n) || 0) + v);
    }
  }
  const months = [];
  const [y, mo] = ym.split('-').map(Number);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(y, mo - 1 - i, 1));
    const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const r = byMonth.get(k) || { ym: k, in: 0, out: 0 };
    months.push({ ym: k, in: round(r.in), out: round(r.out) });
  }
  // Invested this month (net: put in − taken back), past and today only, deleted ones left out.
  let invested = 0; let investedCount = 0;
  for (const t of data.budgetTransactions || []) {
    if (!t || t.deleted || t.deletedAt || !t.date || t.date > todayYmd || t.date.slice(0, 7) !== ym) continue;
    const k = investSign(t);
    if (!k) continue;
    invested += k * txEUR(t, rates); investedCount++;
  }
  const month = { ...months[months.length - 1], invested: round(invested), investedCount, byCategory: [...cat].map(([name, amount]) => ({ name, amount: round(amount) })).sort((a, b) => b.amount - a.amount) };

  // Financial net worth: Trackr's daily history, minus things you own (pos keys "b:…").
  // The invested loan is never in Trackr's net worth, so nothing to take out for it.
  const fin = (h) => (Number(h.netWorth) || 0) - Object.entries(h.pos || {}).filter(([k]) => k.startsWith('b:')).reduce((s, [, v]) => s + (Number(v) || 0), 0);
  const hist = (data.history || []).filter((h) => h && h.date && h.netWorth != null).sort((a, b) => a.date.localeCompare(b.date));
  const from = ymdOf(new Date(Date.UTC(y - 1, mo - 1, Number(todayYmd.slice(8)))));
  const recent = hist.filter((h) => h.date >= from);
  const step = Math.max(1, Math.ceil(recent.length / 60));
  const netWorthTrend = recent.filter((_, i) => i % step === 0 || i === recent.length - 1).map((h) => ({ date: h.date, value: round(fin(h)) }));
  const netWorth = hist.length ? round(fin(hist[hist.length - 1])) : null;
  // Every day of the last 5 years, compact: [['YYYY-MM-DD', whole euros], ...], and the highest day ever.
  const from5 = ymdOf(new Date(Date.UTC(y - 5, mo - 1, Number(todayYmd.slice(8)))));
  const netWorthDaily = hist.filter((h) => h.date >= from5 && h.date <= todayYmd).map((h) => [h.date, Math.round(fin(h))]);
  let netWorthPeak = null;
  for (const h of hist) { const v = Math.round(fin(h)); if (!netWorthPeak || v > netWorthPeak.value) netWorthPeak = { date: h.date, value: v }; }

  // Every open pocket (not finished, not closed), in euros.
  const pockets = [];
  for (const a of data.accounts || []) {
    if (!a || a.deleted || a.archived) continue;
    for (const p of a.pockets || []) {
      if (!p || p.deleted || p.finishedAt || p.closed) continue;
      const toE = (v) => txEUR({ amount: v, currency: a.currency || 'EUR' }, rates);
      pockets.push({ id: `${a.id}:${p.id}`, name: p.name || 'Pocket', account: a.name || '', saved: round(toE(p.amountSaved || 0)), target: p.targetAmount ? round(toE(p.targetAmount)) : null, icon: String(p.icon || '').slice(0, 8), color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '' });
    }
  }
  return { month, months, netWorth, netWorthTrend, netWorthDaily, netWorthPeak, pockets, cash: cashSummary(data, rates), goals: goalsSummary(data, hist, rates, todayYmd), portfolio: portfolioSummary(data, hist) };
}

/** 2.5 (the user's ask): the money in the bank, per account (main balance + its pockets), in euros. */
export function cashSummary(data, rates = {}) {
  const accounts = [];
  for (const a of data.accounts || []) {
    if (!a || a.deleted || a.archived || a.closed) continue;
    const toE = (v) => txEUR({ amount: v, currency: a.currency || 'EUR' }, rates);
    const inPockets = (a.pockets || []).filter((p) => p && !p.deleted).reduce((t, p) => t + (+p.amountSaved || 0), 0);
    const total = (+a.balance || 0) + inPockets;
    accounts.push({ id: a.id, name: a.name || 'Account', kind: a.kind === 'cash' ? 'cash' : 'bank', currency: a.currency || 'EUR', main: round(toE(+a.balance || 0)), pockets: round(toE(inPockets)), total: round(toE(total)) });
  }
  accounts.sort((x, y) => y.total - x.total);
  return { total: round(accounts.reduce((t, a) => t + a.total, 0)), accounts };
}
/** Trackr's goals (Plan → Goals): saved against the target, the date aimed at, and the pace.
 * The same rules as Trackr's goals.js goalState, read from the data and the daily history. */
export function goalsSummary(data, hist = [], rates = {}, todayYmd = '') {
  const acc = (id) => (data.accounts || []).find((a) => a && a.id === id);
  const eur = (a, v) => txEUR({ amount: +v || 0, currency: (a && a.currency) || 'EUR' }, rates);
  const pocketOf = (ref) => { const [, a, p] = String(ref || '').split(':'); const A = acc(a); const P = A && (A.pockets || []).find((x) => x && x.id === p); return P ? { a: A, p: P } : null; };
  const entriesOf = (kind, x) => (data.assetEntries || []).filter((e) => (kind === 'brk' ? e.broker === x : e.assetId === x)).map((e) => `e:${e.id}`);
  const onDay = (id, h) => {
    if (!h) return null;
    const [kind, x] = id.split(':');
    if (kind === 'nw') return typeof h.netWorth === 'number' ? h.netWorth : null;
    if (kind === 'pf') return typeof h.portfolioValue === 'number' ? h.portfolioValue : null;
    if (!h.pos) return null;
    const sum = (test) => Object.keys(h.pos).filter(test).reduce((t, k) => t + (+h.pos[k] || 0), 0);
    if (kind === 'crypto') return sum((k) => k.startsWith('c:'));
    if (kind === 'acc') return sum((k) => k === `acc:${x}` || k.startsWith(`pk:${x}:`));
    if (kind === 'pk') return +h.pos[id] || 0;
    if (kind === 'main') return +h.pos[`acc:${x}`] || 0;
    if (kind === 'brk') { const ids = entriesOf('brk', x); return sum((k) => ids.includes(k) || k === `bc:${x}`); }
    if (kind === 'a') { const ids = entriesOf('a', x); return sum((k) => ids.includes(k)); }
    if (kind === 'c') return sum((k) => k.startsWith(`c:${x}@`));
    return null;
  };
  const now = (id) => {
    const [kind, x, y] = id.split(':');
    if (kind === 'acc') { const a = acc(x); return a ? eur(a, (+a.balance || 0) + (a.pockets || []).reduce((t, p) => t + (+p.amountSaved || 0), 0)) : 0; }
    if (kind === 'main') { const a = acc(x); return a ? eur(a, a.balance) : 0; }
    if (kind === 'pk') { const pk = pocketOf(`pk:${x}:${y}`); return pk ? eur(pk.a, pk.p.amountSaved) : 0; }
    return onDay(id, hist[hist.length - 1]) || 0;
  };
  const daysTo = (d) => (d && todayYmd ? Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${todayYmd}T12:00:00Z`)) / 86400000) : null);
  const out = [];
  for (const g of data.goals || []) {
    if (!g || g.deleted || g.archived) continue;
    const pk = pocketOf(g.pocket);
    const target = round(pk && +pk.p.targetAmount > 0 ? eur(pk.a, pk.p.targetAmount) : +g.target || 0);
    const links = Array.isArray(g.links) && g.links.length ? g.links : g.pocket ? [g.pocket] : [];
    if (g.reachedAt) { out.push({ id: g.id, name: g.name || 'Goal', icon: String(g.icon || '').slice(0, 8), target, current: round(+g.reachedAmount || target), pct: 100, status: 'done', targetDate: g.targetDate || null, daysLeft: null, reachedAt: g.reachedAt }); continue; }
    const current = round(links.reduce((t, id) => t + now(id), 0));
    // Pace: what the followed money grew per month over about 3 months (Trackr does the same).
    const from = todayYmd ? new Date(Date.parse(`${todayYmd}T12:00:00Z`) - 91 * 86400000).toISOString().slice(0, 10) : '';
    const base = hist.find((h) => h.date >= from && h.date < todayYmd && links.every((id) => onDay(id, h) != null));
    let perMonth = +g.monthly > 0 ? +g.monthly : null;
    if (perMonth == null && base) {
      const days = (Date.parse(`${todayYmd}T12:00:00Z`) - Date.parse(`${base.date}T12:00:00Z`)) / 86400000;
      if (days >= 30) perMonth = (current - links.reduce((t, id) => t + (onDay(id, base) || 0), 0)) / (days / 30.44);
    }
    const left = Math.max(0, target - current);
    const months = left === 0 ? 0 : perMonth > 0 ? left / perMonth : null;
    const dl = daysTo(g.targetDate);
    let status = 'none';
    if (target && current >= target) status = 'done';
    else if (g.targetDate && months != null) status = months * 30.44 <= dl ? 'on' : 'behind';
    else if (g.targetDate && perMonth != null && perMonth <= 0) status = 'behind';
    else if (months != null) status = 'on';
    out.push({ id: g.id, name: g.name || 'Goal', icon: String(g.icon || '').slice(0, 8), target, current, pct: target ? Math.min(100, Math.round((current / target) * 100)) : 0, left: round(left), perMonth: perMonth != null ? round(perMonth) : null, months: months != null ? Math.round(months * 10) / 10 : null, status, targetDate: g.targetDate || null, daysLeft: dl });
  }
  return out.sort((a, b) => (a.status === 'done') - (b.status === 'done') || String(a.targetDate || '9').localeCompare(String(b.targetDate || '9')));
}

/** What the investments are made of (last day's value per type) and the holding that did best
 * between the last two days recorded. A holding whose value jumps more than 40 % in a day is
 * taken as a quantity change (a new buy or a screenshot update), not a price move, and skipped. */
export function portfolioSummary(data, hist) {
  const days = (hist || []).filter((h) => h.byType || h.pos);
  const last = days[days.length - 1];
  if (!last) return null;
  const byType = Object.entries(last.byType || {}).map(([type, value]) => ({ type, value: round(Number(value) || 0) }))
    .filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const total = byType.reduce((s, x) => s + x.value, 0);
  // Holding names: e:<entry> → its asset, c:<SYMBOL>@<exchange> → the coin. Entries of one asset add up.
  const assets = new Map((data.assets || []).map((a) => [a.id, a]));
  const entries = new Map((data.assetEntries || []).map((e) => [e.id, e]));
  const nameOf = (k) => {
    if (k.startsWith('e:')) { const e = entries.get(k.slice(2)); const a = e && assets.get(e.assetId); return a ? { key: `a:${a.id}`, name: a.name || a.ticker || 'Holding', ticker: a.ticker || a.symbol || '' } : null; }
    if (k.startsWith('c:')) { const sym = k.slice(2).split('@')[0]; return { key: `c:${sym}`, name: sym, ticker: sym }; }
    return null;
  };
  const group = (pos) => {
    const m = new Map();
    for (const [k, v] of Object.entries(pos || {})) { const n = nameOf(k); if (!n) continue; const g = m.get(n.key) || { ...n, value: 0 }; g.value += Number(v) || 0; m.set(n.key, g); }
    return m;
  };
  let best = null; let worst = null;
  const prev = days.length > 1 ? days[days.length - 2] : null;
  if (prev && prev.pos && last.pos) {
    const a = group(prev.pos); const b = group(last.pos);
    for (const [k, now] of b) {
      const was = a.get(k);
      if (!was || was.value < 1 || now.value < 1) continue;
      const pct = now.value / was.value - 1;
      if (Math.abs(pct) > 0.4 || Math.abs(pct) < 1e-6) continue;
      const row = { name: now.name, ticker: now.ticker, pct: Math.round(pct * 10000) / 10000, change: round(now.value - was.value), value: round(now.value) };
      if (!best || pct > best.pct) best = row;
      if (!worst || pct < worst.pct) worst = row;
    }
  }
  return { date: last.date, from: prev ? prev.date : null, total: round(total), byType, best, worst: worst && best && worst.name !== best.name ? worst : null };
}
const round = (v) => Math.round(v * 100) / 100;

/* ---------------- Racine ---------------- */
const CIRCLE = { family: 30, love: 7, friends: 45, work: 90, acquaintances: 180 };
const ENERGY = { close: 21, nurture: 30, friendly: 60, professional: 90, casual: 180 };

export function effectiveFrequencyDays(c, fallback = 42) {
  if (Number(c.frequency_days) > 0) return Number(c.frequency_days);
  const a = CIRCLE[c.circle]; const b = ENERGY[c.energy];
  if (a && b) return Math.min(a, b);
  return a || b || fallback;
}
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Racine data → { followUps: [{ id, name, daysSince, every, overdueBy }], birthdays: [...] }. */
export function racineSummary(raw, todayYmd, followUpDays = 42) {
  const data = raw && raw.data ? raw.data : raw;
  const tables = (data && data.tables) || {};
  const contacts = (tables.contact || []).filter((c) => c && !c.deleted);
  const inter = (tables.interaction || []).filter((i) => i && !i.deleted && !i.planned && i.date && String(i.date).slice(0, 10) <= todayYmd);
  const last = new Map();
  for (const i of inter) {
    const d = String(i.date).slice(0, 10);
    if (!last.has(i.contact_id) || last.get(i.contact_id) < d) last.set(i.contact_id, d);
  }
  const followUps = [];
  const birthdays = [];
  for (const c of contacts) {
    const name = c.name || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Someone';
    const bd = c.birthday || c.birth_date || c.birthdate;
    if (bd && !c.deceased) {
      const md = String(bd).slice(-5);
      if (/^\d{2}-\d{2}$/.test(md)) {
        let next = `${todayYmd.slice(0, 4)}-${md}`;
        if (next < todayYmd) next = `${Number(todayYmd.slice(0, 4)) + 1}-${md}`;
        const inDays = dayDiff(todayYmd, next);
        if (inDays <= 30) birthdays.push({ id: c.id, name, date: next, inDays });
      }
    }
    if (c.deceased || c.triage || c.status === 'triage') continue;
    const tags = (c.tags || []).map((t) => String(t).toLowerCase());
    const imported = c.imported_from || tags.includes('imported') || tags.includes('linkedin');
    if (imported && !last.has(c.id)) continue;
    const lastTouch = last.get(c.id) || (c.met_date && String(c.met_date).slice(0, 10)) || (c.created_at && String(c.created_at).slice(0, 10));
    if (!lastTouch) continue;
    const every = effectiveFrequencyDays(c, followUpDays);
    const daysSince = dayDiff(lastTouch, todayYmd);
    if (daysSince >= every) followUps.push({ id: c.id, name, daysSince, every, overdueBy: daysSince - every });
  }
  followUps.sort((a, b) => b.overdueBy / b.every - a.overdueBy / a.every);
  birthdays.sort((a, b) => a.inDays - b.inDays);
  return { followUps: followUps.slice(0, 12), birthdays: birthdays.slice(0, 8) };
}
