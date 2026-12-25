// The Edge Functions' shared code: the ics copy is equal, and the summaries work on invented data.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');

test('atlas-ics carries the same ics.js as the app', () => {
  assert.strictEqual(fs.readFileSync(path.join(ROOT, 'supabase/functions/atlas-ics/ics.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'js/modules/ics.js'), 'utf8'));
});

test('Trackr summary: month in/out, day rate, categories, financial net worth, open pockets', async () => {
  const { trackrSummary } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  const data = {
    categories: { expense: [{ id: 'c1', name: 'Groceries', subcategories: [{ id: 'c1a', name: 'Bakery' }] }] },
    budgetTransactions: [
      { type: 'income', date: '2026-12-01', amount: 2000, currency: 'EUR' },
      { type: 'expense', date: '2026-12-02', amount: 50, currency: 'EUR', categoryId: 'c1a' },
      { type: 'expense', date: '2026-12-03', amount: 100, currency: 'CHF', fxDay: { ccy: 'CHF', date: '2026-12-03', rate: 0.5 } },
      { type: 'expense', date: '2026-12-20', amount: 700, currency: 'EUR', nature: 'Fixed' },
      { type: 'transfer', date: '2026-12-02', amount: 999 },
      { type: 'expense', date: '2026-11-10', amount: 30 },
    ],
    history: [{ date: '2026-06-01', netWorth: 1000, pos: {} }, { date: '2026-12-04', netWorth: 5000, pos: { 'b:x': 800, 'a:1': 10 } }],
    accounts: [{ id: 'a', name: 'Bank', currency: 'EUR', pockets: [{ id: 'p1', name: 'Trip', amountSaved: 300, targetAmount: 1000 }, { id: 'p2', name: 'Old', amountSaved: 5, finishedAt: '2026-01-01' }] }],
  };
  const s = trackrSummary({ data, updated_at: 'x' }, '2026-12-05');
  assert.strictEqual(s.month.in, 2000);
  assert.strictEqual(s.month.out, 250);
  assert.deepStrictEqual(s.month.byCategory[0], { name: 'Other', amount: 200 });
  assert.strictEqual(s.months.length, 12);
  assert.strictEqual(s.months[10].out, 30);
  assert.strictEqual(s.netWorth, 4200);
  assert.deepStrictEqual(s.pockets.map((p) => p.name), ['Trip']);
  assert.deepStrictEqual(s.netWorthDaily, [['2026-06-01', 1000], ['2026-12-04', 4200]]);
  assert.deepStrictEqual(s.netWorthPeak, { date: '2026-12-04', value: 4200 });
});

test('Trackr summary: daily net worth over 5 years, peak over all history', async () => {
  const { trackrSummary } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  const history = [
    { date: '2020-01-01', netWorth: 9000.4, pos: {} },
    { date: '2022-03-01', netWorth: 3000.6, pos: { 'b:car': 500 } },
    { date: '2026-12-01', netWorth: 4000, pos: {} },
  ];
  const s = trackrSummary({ history }, '2026-12-05');
  assert.deepStrictEqual(s.netWorthDaily, [['2022-03-01', 2501], ['2026-12-01', 4000]]);
  assert.deepStrictEqual(s.netWorthPeak, { date: '2020-01-01', value: 9000 });
  assert.strictEqual(trackrSummary({ history: [] }, '2026-12-05').netWorthPeak, null);
});

test('Racine summary: rhythm, dormant imports out, birthdays', async () => {
  const { racineSummary } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  const data = { tables: {
    contact: [
      { id: '1', name: 'Ann', circle: 'friends', energy: 'friendly', created_at: '2026-01-01' },
      { id: '2', name: 'Ben', frequency_days: 90 },
      { id: '3', name: 'Cid', imported_from: 'linkedin', created_at: '2025-01-01' },
      { id: '4', name: 'Dee', birthday: '1990-12-09', circle: 'family', created_at: '2026-12-01' },
    ],
    interaction: [{ contact_id: '1', date: '2026-10-01' }, { contact_id: '2', date: '2026-11-20' }, { contact_id: '2', date: '2026-12-30', planned: true }],
  } };
  const s = racineSummary({ data }, '2026-12-05');
  assert.deepStrictEqual(s.followUps.map((p) => p.name), ['Ann']);
  assert.strictEqual(s.followUps[0].every, 45);
  assert.deepStrictEqual(s.birthdays, [{ id: '4', name: 'Dee', date: '2026-12-09', inDays: 4 }]);
});

test('portfolio: types from the last day, best and worst holding between the last two days', async () => {
  const { portfolioSummary } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  const data = { assets: [{ id: 'a1', ticker: 'VWCE', name: 'All-World ETF' }, { id: 'a2', ticker: 'ACME', name: 'Acme Corp' }], assetEntries: [{ id: 'e1', assetId: 'a1' }, { id: 'e2', assetId: 'a1' }, { id: 'e3', assetId: 'a2' }] };
  const hist = [
    { date: '2026-12-03', byType: { ETFs: 900 }, pos: { 'e:e1': 500, 'e:e2': 500, 'e:e3': 200, 'c:BTC@X': 100, 'acc:x': 50 } },
    { date: '2026-12-04', byType: { ETFs: 1010, Stocks: 190, Crypto: 0 }, pos: { 'e:e1': 505, 'e:e2': 505, 'e:e3': 190, 'c:BTC@X': 300, 'acc:x': 80 } },
  ];
  const p = portfolioSummary(data, hist);
  assert.deepStrictEqual(p.byType.map((x) => x.type), ['ETFs', 'Stocks']);
  assert.strictEqual(p.total, 1200);
  assert.strictEqual(p.best.name, 'All-World ETF'); // +1 %; BTC tripled = a quantity change, skipped
  assert.strictEqual(p.best.change, 10);
  assert.strictEqual(p.worst.name, 'Acme Corp');
  assert.strictEqual(portfolioSummary({}, []), null);
});

test('Trackr summary: invested this month follows Trackr (ticked only, broker/exchange out = taken back)', async () => {
  const { trackrSummary, investSign } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  assert.strictEqual(investSign({ type: 'expense', invest: true }), 1);
  assert.strictEqual(investSign({ type: 'transfer', invest: true, from: 'acc:a', to: 'brk:b' }), 1);
  assert.strictEqual(investSign({ type: 'transfer', invest: true, from: 'brk:b', to: 'acc:a' }), -1);
  assert.strictEqual(investSign({ type: 'transfer', invest: true, from: 'brk:b', to: 'cx:kraken' }), 1);
  assert.strictEqual(investSign({ type: 'transfer', invest: false, from: 'acc:a', to: 'brk:b' }), 0);
  assert.strictEqual(investSign({ type: 'income', invest: true }), 0);
  const data = { budgetTransactions: [
    { type: 'transfer', invest: true, date: '2026-12-02', amount: 500, from: 'acc:a', to: 'brk:b' },
    { type: 'expense', invest: true, date: '2026-12-03', amount: 100, currency: 'CHF', fxDay: { ccy: 'CHF', date: '2026-12-03', rate: 0.5 } },
    { type: 'transfer', invest: true, date: '2026-12-04', amount: 50, from: 'cx:kraken', to: 'acc:a' },
    { type: 'transfer', invest: true, date: '2026-12-20', amount: 999, from: 'acc:a', to: 'brk:b' },
    { type: 'transfer', invest: true, date: '2026-12-02', amount: 999, from: 'acc:a', to: 'brk:b', deleted: true },
    { type: 'transfer', invest: true, date: '2026-11-30', amount: 999, from: 'acc:a', to: 'brk:b' },
    { type: 'transfer', date: '2026-12-02', amount: 999, from: 'acc:a', to: 'brk:b' },
  ] };
  const s = trackrSummary({ data }, '2026-12-05');
  assert.strictEqual(s.month.invested, 650);
  assert.strictEqual(s.month.investedCount, 3);
  const none = trackrSummary({ data: { budgetTransactions: [] } }, '2026-12-05');
  assert.strictEqual(none.month.invested, 0);
  assert.strictEqual(none.month.investedCount, 0);
});

test('Trackr summary 2.5: cash per account, pockets, Trackr goals with their pace and status', async () => {
  const { trackrSummary } = await import(path.join(ROOT, 'supabase/functions/atlas-sources/summaries.js'));
  const day = (d, pos, extra = {}) => ({ date: d, netWorth: 1000, pos, ...extra });
  const data = {
    accounts: [
      { id: 'a1', name: 'Main bank', currency: 'EUR', balance: 1200, pockets: [{ id: 'p1', name: 'Holiday', amountSaved: 800, targetAmount: 1000, icon: '🏖', color: '#2F5FA8' }, { id: 'p2', name: 'Old', amountSaved: 50, finishedAt: '2026-01-01' }] },
      { id: 'a2', name: 'Wallet', kind: 'cash', currency: 'EUR', balance: 60, pockets: [] },
      { id: 'a3', name: 'Closed', archived: true, balance: 999 },
    ],
    goals: [
      { id: 'g1', name: 'Holiday', pocket: 'pk:a1:p1', targetDate: '2027-03-01' },
      { id: 'g2', name: 'House', target: 50000, links: ['acc:a1'], targetDate: '2027-01-01' },
      { id: 'g3', name: 'Bike', target: 900, reachedAt: '2026-11-01', reachedAmount: 900 },
      { id: 'g4', name: 'Gone', deleted: true },
    ],
    history: [day('2026-09-10', { 'acc:a1': 1000, 'pk:a1:p1': 200, 'pk:a1:p2': 50 }), day('2026-12-04', { 'acc:a1': 1200, 'pk:a1:p1': 800 })],
    budgetTransactions: [],
  };
  const s = trackrSummary({ data }, '2026-12-05');
  assert.strictEqual(s.cash.total, 2110, 'balances plus every pocket, archived out');
  assert.deepStrictEqual(s.cash.accounts.map((a) => [a.name, a.main, a.pockets, a.total, a.kind]), [['Main bank', 1200, 850, 2050, 'bank'], ['Wallet', 60, 0, 60, 'cash']]);
  assert.deepStrictEqual(s.pockets.map((p) => [p.name, p.saved, p.target, p.icon, p.color]), [['Holiday', 800, 1000, '🏖', '#2F5FA8']]);
  const g = Object.fromEntries(s.goals.map((x) => [x.id, x]));
  assert.ok(!g.g4);
  assert.deepStrictEqual([g.g1.current, g.g1.target, g.g1.pct, g.g1.status], [800, 1000, 80, 'on'], 'a pocket goal: its pocket, on track at its pace');
  assert.strictEqual(g.g2.current, 2050); assert.strictEqual(g.g2.status, 'behind');
  assert.deepStrictEqual([g.g3.status, g.g3.pct], ['done', 100]);
  assert.strictEqual(s.goals.at(-1).id, 'g3', 'reached last');
});
