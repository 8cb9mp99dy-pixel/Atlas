import { test, equal, ok } from './harness.js';
import { freeWindows } from '../js/modules/freewindows.js';
import { buildIcs, icsFold, icsEscape, docToIcsItems } from '../js/modules/ics.js';
import { mergeDocs, mergeRecords } from '../js/modules/merge.js';
import { monthSummary, expectedGroups, parseAmount, fmtMoney, setHidden } from '../js/modules/money.js';
import { withDefaults, defaultDoc } from '../js/modules/store.js';
import { datedItems } from '../js/modules/select.js';

test('free windows: avoid busy days and blocked weeks, never overlap', () => {
  const w = freeWindows({ from: '2027-01-01', months: 1, length: 3, busy: [{ start: '2027-01-04', end: '2027-01-08' }], max: 20 });
  ok(w.length > 3);
  for (const x of w) ok(x.end < '2027-01-04' || x.start > '2027-01-08', `overlaps busy: ${x.start}`);
  const sorted = [...w].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < sorted.length; i++) ok(sorted[i].start > sorted[i - 1].end, 'windows overlap');
});
test('free windows: best months come first', () => {
  const w = freeWindows({ from: '2027-01-01', months: 6, length: 4, bestMonths: [5], max: 3 });
  ok(w.every((x) => x.start.slice(5, 7) === '05'), JSON.stringify(w));
  ok(w[0].inBest);
});
test('free windows: nothing free gives nothing', () => {
  equal(freeWindows({ from: '2027-01-01', months: 1, length: 3, busy: [{ start: '2026-12-01', end: '2027-03-01' }] }), []);
});

test('ics: escaping and folding at 75 octets', () => {
  equal(icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const folded = icsFold(`SUMMARY:${'é'.repeat(60)}`);
  const enc = new TextEncoder();
  for (const line of folded.split('\r\n')) ok(enc.encode(line).length <= 75, 'line too long');
  equal(folded.replace(/\r\n /g, ''), `SUMMARY:${'é'.repeat(60)}`);
});
test('ics: all-day end is exclusive, timed events carry a time zone, deleted = cancelled', () => {
  const doc = { events: [
    { id: 'e1', title: 'Trip, Lisbon', start: '2027-05-01', end: '2027-05-04', allDay: true, kind: 'trip', updatedAt: '2027-01-01T00:00:00Z' },
    { id: 'e2', title: 'Exam', start: '2027-01-12', startTime: '14:30', endTime: '17:30', allDay: false, updatedAt: '2027-01-02T00:00:00Z', deletedAt: '2027-01-03T00:00:00Z' },
  ], reminders: [{ id: 'r1', title: 'Pay rent', due: '2027-01-01', updatedAt: '2027-01-01T00:00:00Z' }] };
  const ics = buildIcs(docToIcsItems(doc));
  ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0'));
  ok(ics.includes('DTSTART;VALUE=DATE:20270501\r\nDTEND;VALUE=DATE:20270505'));
  ok(ics.includes('SUMMARY:Trip\\, Lisbon'));
  ok(ics.includes('DTSTART;TZID=Europe/Amsterdam:20270112T143000'));
  ok(/UID:ev-e2@atlas[\s\S]*STATUS:CANCELLED/.test(ics));
  ok(!ics.includes('rem-r1'), 'reminders stay out of the feed');
  ok(ics.endsWith('END:VCALENDAR\r\n'));
  equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
});
test('calendar items: no reminders, a linked calendar keeps its colour', () => {
  const doc = { settings: { calendars: [{ id: 'c1', name: 'Home', color: '#FF9500' }] }, events: [], milestones: [], projects: [], blocked: [],
    reminders: [{ id: 'r1', title: 'Pay rent', due: '2027-01-01' }] };
  const items = datedItems(doc, [{ id: 'x', calId: 'c1', title: 'Dinner', start: '2027-01-02' }, { id: 'y', calId: 'gone', title: 'Old', start: '2027-01-03' }]);
  equal(items.map((i) => [i.kind, i.color]), [['linked', '#FF9500'], ['linked', undefined]]);
});

test('merge: newer record wins on each side, new records from both kept', () => {
  const a = [{ id: '1', t: 'mine', updatedAt: '2026-12-05T10:00:00Z' }, { id: '2', t: 'only here', updatedAt: '2026-12-05T10:00:00Z' }];
  const b = [{ id: '1', t: 'theirs', updatedAt: '2026-12-05T11:00:00Z' }, { id: '3', t: 'only there', updatedAt: '2026-12-05T09:00:00Z' }];
  const m = mergeRecords(a, b);
  equal(m.map((r) => [r.id, r.t]), [['1', 'theirs'], ['2', 'only here'], ['3', 'only there']]);
});
test('merge: a deletion travels, a purge stays purged, settings by time', () => {
  const local = { reminders: [{ id: 'x', updatedAt: '2026-12-05T12:00:00Z', deletedAt: '2026-12-05T12:00:00Z' }], notes: [], purged: { gone: '2026-12-05T12:00:00Z' },
    settings: { updatedAt: '2026-12-05T08:00:00Z', theme: 'dark' }, layout: { updatedAt: '2026-12-05T09:00:00Z', pins: { a: 1 } } };
  const remote = { reminders: [{ id: 'x', updatedAt: '2026-12-05T11:00:00Z', deletedAt: null }], notes: [{ id: 'gone', updatedAt: '2026-12-05T13:00:00Z' }], purged: {},
    settings: { updatedAt: '2026-12-05T10:00:00Z', theme: 'light' }, layout: { updatedAt: '2026-12-05T08:00:00Z', pins: { b: 1 } } };
  const m = mergeDocs(local, remote);
  ok(m.reminders[0].deletedAt, 'deletion lost');
  equal(m.notes, []);
  equal(m.settings.theme, 'light');
  equal(m.layout.pins, { a: 1 });
});
test('store: old documents get new keys without losing theirs', () => {
  const old = { reminders: [{ id: 'r' }], settings: { theme: 'dark' } };
  const d = withDefaults(JSON.parse(JSON.stringify(old)));
  equal(d.reminders, [{ id: 'r' }]);
  equal(d.settings.theme, 'dark');
  equal(d.settings.followUpDays, defaultDoc().settings.followUpDays);
  ok(Array.isArray(d.places));
});

test('money: month from Trackr plus what is still expected', () => {
  const s = monthSummary({ in: 1200, out: 900 }, [
    { amount: 300, status: 'expected' }, { amount: 50, status: 'received' }, { amount: 70, status: 'expected', deletedAt: 'x' }]);
  equal(s, { earned: 1200, spent: 900, net: 300, rate: 0.25, expected: 300 });
  equal(monthSummary(null, []).rate, null);
});
test('money: expected income groups', () => {
  const g = expectedGroups([
    { id: 'a', amount: 10, status: 'expected', date: '2026-12-01' },
    { id: 'b', amount: 20, status: 'expected', date: '2026-12-20' },
    { id: 'c', amount: 30, status: 'expected', date: '2027-01-05' },
    { id: 'd', amount: 40, status: 'expected' },
  ], '2026-12-05');
  equal([g.late.map((i) => i.id), g.thisMonth.map((i) => i.id), g.later.map((i) => i.id), g.total], [['a'], ['b'], ['c', 'd'], 100]);
});
test('money: amounts typed the European way, and the eye', () => {
  equal(parseAmount('1.234,56'), 1234.56);
  equal(parseAmount('€ 12,5'), 12.5);
  equal(parseAmount('1,234.56'), 1234.56);
  equal(parseAmount('-3'), -3);
  equal(parseAmount('abc'), null);
  setHidden(true); equal(fmtMoney(12), '€ •••'); setHidden(false);
  equal(fmtMoney(-1234.5), '−€1,234.50');
});
