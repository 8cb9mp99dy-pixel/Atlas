import { test, equal, ok } from './harness.js';
import { parseAmount, azertyDigits, exVat, incomeAmountPatch, incomeVatToggle, incomeVat, vatByDefault } from '../js/modules/money.js';
import { appleReminders, readDue } from '../js/modules/applerem.js';
import { rollbackTo } from '../js/modules/merge.js';
import { nextOccurrence, parseCapture, localDay } from '../js/modules/dates.js';
import { occurrences } from '../js/modules/select.js';

test('amounts: French keys without Shift become digits; 1.600 is 1600', () => {
  equal(azertyDigits('1§00'), '1600');
  equal(azertyDigits('&é"\'(§è!çà'), '1234567890');
  equal(parseAmount(azertyDigits('§§§,§')), 666.6);
  equal(parseAmount('1.600'), 1600);
  equal(parseAmount('1.5'), 1.5);
  equal(parseAmount('1.234,56'), 1234.56);
});
test('VAT 21 %: typed with VAT, kept without; salary has none', () => {
  equal(exVat(1210), 1000);
  equal(exVat(10), 8.26);
  equal(incomeAmountPatch({ vat: true }, 121), { gross: 121, amount: 100 });
  equal(incomeAmountPatch({ vat: false }, 121), { amount: 121, gross: null });
  equal(incomeVatToggle({ vat: false, amount: 1210 }), { vat: true, gross: 1210, amount: 1000 });
  equal(incomeVatToggle({ vat: true, amount: 1000, gross: 1210 }), { vat: false, amount: 1210, gross: null });
  equal(incomeVat({ vat: true, amount: 1000, gross: 1210 }), { gross: 1210, net: 1000, vat: 210 });
  ok(vatByDefault('freelance') && vatByDefault('business') && !vatByDefault('salary'));
});
test('Apple Reminders: lines read, soonest first, empty dates last', () => {
  const r = appleReminders({ text: 'B | 2026-12-09 | Home\nA | 08/12/2026 18:30 | Work\n\nC | | Home\nA | 08/12/2026 18:30 | Work' });
  equal(r.map((x) => [x.title, x.due, x.time]), [['A', '2026-12-08', '18:30'], ['B', '2026-12-09', null], ['C', null, null]]);
  equal(readDue('2026-12-09T18:00:00+01:00'), { due: '2026-12-09', time: '18:00' });
  equal(appleReminders({ reminders: [{ title: 'X', due: '2026-12-10 09:00' }] })[0].time, '09:00');
});
test('backups: going back restores old versions, trashes what came since', () => {
  const backup = { reminders: [{ id: 'a', title: 'Old', updatedAt: '2026-12-01T00:00:00Z' }], notes: [], layout: { pins: {}, updatedAt: 'x' } };
  const cur = { purged: {}, reminders: [{ id: 'a', title: 'New', updatedAt: '2026-12-08T00:00:00Z' }, { id: 'b', title: 'Since', updatedAt: '2026-12-08T00:00:00Z' }], notes: [] };
  const { doc, changed } = rollbackTo(cur, backup, '2026-12-08T12:00:00Z');
  equal(changed, 2);
  equal(doc.reminders[0].title, 'Old');
  equal(doc.reminders[0].updatedAt, '2026-12-08T12:00:00Z');
  equal(doc.reminders[1].deletedAt, '2026-12-08T12:00:00Z');
});
test('monthly reminders keep their day; old repeating events still show today', () => {
  equal(nextOccurrence('2027-01-31', { freq: 'monthly', interval: 1, day: 31 }), '2027-02-28');
  equal(nextOccurrence('2027-02-28', { freq: 'monthly', interval: 1, day: 31 }), '2027-03-31');
  const bday = occurrences({ start: '1995-05-12', repeat: { freq: 'yearly' } }, { now: new Date(2026, 11, 8) });
  ok(bday.some((o) => o.start === '2027-05-12'));
  const weekly = occurrences({ start: '2020-01-06', repeat: { freq: 'weekly' } }, { now: new Date(2026, 11, 8) });
  ok(weekly.some((o) => o.start === '2026-12-07'));
});
test('quick add: "mon" and "sun" are words unless "next mon"; local day of a time', () => {
  equal(parseCapture('Appeler mon frère', new Date(2026, 11, 8)).date, null);
  equal(parseCapture('gym next mon', new Date(2026, 11, 8)).date, '2026-12-14');
  equal(localDay('2026-12-08'), '2026-12-08');
  equal(localDay(''), '');
});
