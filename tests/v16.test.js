import { test, equal, ok } from './harness.js';
import { occurrences } from '../js/modules/select.js';
import { worldStats, countriesByYear, flag, COUNTRIES } from '../js/modules/world.js';
import { buildIcs } from '../js/modules/ics.js';

test('repeat: weekly until a day, a skipped day left out', () => {
  const o = occurrences({ start: '2026-12-01', end: '2026-12-01', repeat: { freq: 'weekly', until: '2026-12-29', skip: ['2026-12-15'] } });
  equal(o.map((x) => x.start), ['2026-12-01', '2026-12-08', '2026-12-22', '2026-12-29']);
});
test('repeat: weekdays skip the weekend, monthly skips months without the day', () => {
  equal(occurrences({ start: '2026-12-04', repeat: { freq: 'weekdays', until: '2026-12-08' } }).map((x) => x.start), ['2026-12-04', '2026-12-07', '2026-12-08']);
  equal(occurrences({ start: '2027-01-31', repeat: { freq: 'monthly', until: '2027-05-31' } }).map((x) => x.start), ['2027-01-31', '2027-03-31', '2027-05-31']);
});
test('repeat: no repeat is one day; a 3-day event keeps its length', () => {
  equal(occurrences({ start: '2026-12-01' }).length, 1);
  equal(occurrences({ start: '2026-12-01', end: '2026-12-03', repeat: { freq: 'yearly', until: '2027-12-31' } })[1], { start: '2027-12-01', end: '2027-12-03', first: false });
});
test('ics: a repeating event carries its RRULE with UNTIL', () => {
  const s = buildIcs([{ uid: 'a', title: 'Gym', start: '2026-12-01', startTime: '18:00', endTime: '19:00', repeat: { freq: 'weekly', until: '2027-01-31' } }], { name: 'T' });
  ok(/RRULE:FREQ=WEEKLY;UNTIL=20270131/.test(s), s);
});
test('world: Luxembourg is there, lived counts as visited unless turned off', () => {
  ok(COUNTRIES.LU && COUNTRIES.LU.area < 3000);
  equal(flag('LU').length, 4);
  const rows = [{ code: 'FR', status: 'lived', years: '2001' }, { code: 'LU', status: 'visited', years: '2019, 2024' }, { code: 'JP', status: 'wishlist' }];
  equal(worldStats(rows).worldBeen, 2);
  equal(worldStats(rows, { livedCounts: false }).worldBeen, 1);
  equal(countriesByYear(rows), [{ year: 2001, n: 1 }, { year: 2019, n: 1 }]);
});
