// Phase 7: which notifications are due (supabase/functions/atlas-push/plan.js), both clock changes,
// quiet hours, Apple Reminders skipped, done / deleted / linked never notified.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const load = () => import(path.join(ROOT, 'supabase/functions/atlas-push/plan.js'));
const TZ = 'Europe/Amsterdam';

test('time zone: wall time to instant, in winter, summer and on both clock changes', async () => {
  const { zonedToUtc, localParts } = await load();
  assert.strictEqual(new Date(zonedToUtc('2026-12-24', '09:00', TZ)).toISOString(), '2026-12-24T08:00:00.000Z');
  assert.strictEqual(new Date(zonedToUtc('2026-07-01', '09:00', TZ)).toISOString(), '2026-07-01T07:00:00.000Z');
  // Spring forward (29 Mar 2026, 02:00 → 03:00) and fall back (25 Oct 2026, 03:00 → 02:00).
  assert.strictEqual(new Date(zonedToUtc('2026-03-29', '09:00', TZ)).toISOString(), '2026-03-29T07:00:00.000Z');
  assert.strictEqual(new Date(zonedToUtc('2026-03-28', '09:00', TZ)).toISOString(), '2026-03-28T08:00:00.000Z');
  assert.strictEqual(new Date(zonedToUtc('2026-10-25', '09:00', TZ)).toISOString(), '2026-10-25T08:00:00.000Z');
  assert.strictEqual(new Date(zonedToUtc('2026-10-24', '09:00', TZ)).toISOString(), '2026-10-24T07:00:00.000Z');
  assert.deepStrictEqual(localParts(Date.parse('2026-12-24T08:00:00Z'), TZ), { ymd: '2026-12-24', hm: '09:00' });
  assert.strictEqual(new Date(zonedToUtc('2026-12-24', '09:00', 'America/New_York')).toISOString(), '2026-12-24T14:00:00.000Z');
});

test('due now: reminders at their time or 09:00, events 30 min before, all-day 09:00, quiet hours, skips', async () => {
  const { dueNotifications } = await load();
  const doc = {
    reminders: [
      { id: 'r1', title: 'Call Tom', due: '2026-12-24', time: '17:00', status: 'open' },
      { id: 'r2', title: 'Pay rent', due: '2026-12-24', status: 'open' },
      { id: 'r3', title: 'Done one', due: '2026-12-24', time: '17:00', status: 'done' },
      { id: 'r4', title: 'Deleted', due: '2026-12-24', time: '17:00', status: 'open', deletedAt: 'x' },
      { id: 'r5', title: 'In Apple', due: '2026-12-24', time: '17:00', status: 'open' },
      { id: 'r6', title: 'Late night', due: '2026-12-24', time: '23:30', status: 'open' },
      { id: 'r7', title: 'No date', status: 'open' },
    ],
    events: [
      { id: 'e1', title: 'Dinner', start: '2026-12-24', startTime: '17:20', endTime: '19:00', location: 'Home' },
      { id: 'e2', title: 'Christmas', start: '2026-12-25', allDay: true },
      { id: 'e3', title: 'Run', start: '2026-12-01', startTime: '17:15', repeat: { freq: 'weekly' } }, // Tuesdays: 24 Dec 2026 is a Thursday
      { id: 'e4', title: 'Daily standup', start: '2026-12-01', startTime: '17:25', repeat: { freq: 'daily', skip: [] } },
    ],
  };
  const at = (iso) => Date.parse(iso);
  const opts = { tz: TZ, appleSent: new Set(['r5']) };
  const keys = (now, o = {}) => dueNotifications(doc, { ...opts, ...o, now: at(now), window: 2 * 60000 }).map((n) => n.key);
  // 17:00 local = 16:00 UTC in winter.
  assert.deepStrictEqual(keys('2026-12-24T16:00:30Z'), ['rem:r1:2026-12-24T17:00']);
  assert.deepStrictEqual(keys('2026-12-24T16:00:30Z', { pushApple: true }).sort(), ['rem:r1:2026-12-24T17:00', 'rem:r5:2026-12-24T17:00']);
  assert.deepStrictEqual(keys('2026-12-24T08:00:30Z'), ['rem:r2:2026-12-24T09:00'], 'a day only: 09:00');
  assert.deepStrictEqual(keys('2026-12-24T15:50:30Z'), ['ev:e1:2026-12-24T17:20:30'], 'event 30 min before');
  assert.deepStrictEqual(keys('2026-12-24T16:05:30Z', { lead: 15 }), ['ev:e1:2026-12-24T17:20:15'], 'my own lead time');
  assert.deepStrictEqual(keys('2026-12-25T08:00:30Z'), ['ev:e2:2026-12-25Tday:0'], 'all day: 09:00');
  assert.deepStrictEqual(keys('2026-12-24T15:55:30Z'), ['ev:e4:2026-12-24T17:25:30'], 'a repeating event on its day; the weekly one is not today');
  assert.deepStrictEqual(keys('2026-12-24T22:30:30Z'), [], 'quiet hours: nothing at 23:30');
  assert.deepStrictEqual(keys('2026-12-25T07:00:30Z'), ['rem:r6:2026-12-24T23:30'], 'held until 08:00');
  const n = dueNotifications(doc, { ...opts, now: at('2026-12-24T16:00:30Z') }).find((x) => x.key.startsWith('rem:r1'));
  assert.deepStrictEqual([n.title, n.body, n.url], ['Call Tom', 'Reminder · 17:00', '#/reminders/r1']);
  assert.ok(!JSON.stringify(dueNotifications({ reminders: [{ id: 'x', title: 'Pay 1.200 €', due: '2026-12-24', time: '17:00', status: 'open', amount: 1200 }] }, { tz: TZ, now: at('2026-12-24T16:00:30Z') })).includes('"amount"'), 'only title and time');
});

test('push SQL: a device subscribes with the secret; the function plans; each key once; gone devices go', async () => {
  const fs = require('fs');
  const MIG = (f) => fs.readFileSync(path.join(ROOT, 'supabase/migrations', f), 'utf8');
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  for (const f of ['001_atlas.sql', '002_atlas_links.sql', '006_atlas_apple_reminders.sql', '007_atlas_apple_pull.sql', '008_atlas_push.sql', '008_atlas_push.sql']) await pg.exec(MIG(f));
  const S = 'a'.repeat(40); const S2 = 'b'.repeat(40);
  const one = async (q, a) => (await pg.query(q, a)).rows[0].r;
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S, { reminders: [{ id: 'r1', title: 'Call' }], events: [], settings: { timeZone: 'Europe/Amsterdam' }, income: [{ amount: 900 }], journal: [{ text: 'private' }] }]);
  const P = 'B'.repeat(87); const A = 'c'.repeat(22);
  const sub = await one('select public.atlas_push_subscribe($1, $2, $3, $4, $5) r', [S, 'https://push.example.com/abc', P, A, 'Mac Safari']);
  assert.ok(sub.ok && sub.id);
  await assert.rejects(pg.query('select public.atlas_push_subscribe($1, $2, $3, $4)', [S, 'http://push.example.com/x', P, A]));
  await assert.rejects(pg.query('select public.atlas_push_subscribe($1, $2, $3, $4)', [S, 'https://push.example.com/y', '<script>', A]));
  assert.strictEqual((await one('select public.atlas_push_devices($1) r', [S])).length, 1);
  assert.strictEqual((await one('select public.atlas_push_devices($1) r', [S2])).length, 0, 'another Atlas sees nothing');
  const work = await one('select public.atlas_push_work() r');
  assert.strictEqual(work.length, 1);
  assert.deepStrictEqual(Object.keys(work[0].doc).sort(), ['events', 'reminders'], 'no money, no journal');
  assert.ok(!JSON.stringify(work).includes('private') && !JSON.stringify(work).includes('900'));
  await pg.query('select public.atlas_push_mark($1, $2, true)', [sub.id, ['rem:r1:x', 'rem:r1:x']]);
  await pg.query('select public.atlas_push_mark($1, $2, true)', [sub.id, ['rem:r1:x']]);
  assert.deepStrictEqual((await one('select public.atlas_push_work() r'))[0].subs[0].sent, ['rem:r1:x'], 'once');
  await pg.query('select public.atlas_push_mark($1, $2, false, true)', [sub.id, []]);
  assert.strictEqual((await one('select public.atlas_push_devices($1) r', [S])).length, 0, 'a gone device is removed');
  await one('select public.atlas_push_subscribe($1, $2, $3, $4, $5) r', [S, 'https://push.example.com/abc', P, A, 'again']);
  assert.strictEqual((await one('select public.atlas_push_unsubscribe($1, $2) r', [S2, 'https://push.example.com/abc'])).removed, 0, 'only your own');
  assert.strictEqual((await one('select public.atlas_push_unsubscribe($1, $2) r', [S, 'https://push.example.com/abc'])).removed, 1);
  await pg.exec('set role anon');
  await assert.rejects(pg.query('select public.atlas_push_work()'), 'anon cannot read the work list');
  await assert.rejects(pg.query('select * from public.atlas_push_subs'));
});
