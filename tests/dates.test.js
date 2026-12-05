import { test, equal } from './harness.js';
import { parseCapture, nextOccurrence, startOfWeek, ymd, fmtDate, daysBetween, addMonths } from '../js/modules/dates.js';

// Saturday 5 Dec 2026, 14:00.
const NOW = new Date(2026, 11, 5, 14, 0);
const p = (s) => parseCapture(s, NOW);

test('capture: French "demain 18h"', () => equal(p('Appeler maman demain 18h'), { title: 'Appeler maman', date: '2026-12-06', time: '18:00' }));
test('capture: English "tomorrow at 6pm"', () => equal(p('Call mum tomorrow at 6pm'), { title: 'Call mum', date: '2026-12-06', time: '18:00' }));
test('capture: "next friday 9am"', () => equal(p('Dentist next friday 9am'), { title: 'Dentist', date: '2026-12-11', time: '09:00' }));
test('capture: "vendredi prochain"', () => equal(p('Dentiste vendredi prochain'), { title: 'Dentiste', date: '2026-12-11', time: null }));
test('capture: "le 12/01" rolls to next year', () => equal(p('Pay rent le 12/01'), { title: 'Pay rent', date: '2027-01-12', time: null }));
test('capture: "12/01/2027 14:30"', () => equal(p('Exam 12/01/2027 14:30'), { title: 'Exam', date: '2027-01-12', time: '14:30' }));
test('capture: "3 janvier"', () => equal(p('Anniversaire Léa 3 janvier'), { title: 'Anniversaire Léa', date: '2027-01-03', time: null }));
test('capture: "jan 20th"', () => equal(p('Flight jan 20th'), { title: 'Flight', date: '2027-01-20', time: null }));
test('capture: "dans 3 jours" / "in 2 weeks"', () => {
  equal(p('Relancer Tom dans 3 jours').date, '2026-12-08');
  equal(p('Review in 2 weeks').date, '2026-12-19');
});
test('capture: "today", "aujourd\'hui", "après-demain"', () => {
  equal(p('Gym today').date, '2026-12-05');
  equal(p("Courses aujourd'hui").date, '2026-12-05');
  equal(p('Laundry après-demain').title, 'Laundry');
  equal(p('Laundry après-demain').date, '2026-12-07');
});
test('capture: a time alone is today if still ahead, else tomorrow', () => {
  equal(p('Call 18h').date, '2026-12-05');
  equal(p('Call 9h').date, '2026-12-06');
});
test('capture: "à midi", "next week", "monday"', () => {
  equal(p('Lunch à midi'), { title: 'Lunch', date: '2026-12-06', time: '12:00' }); // noon has passed
  equal(p('Plan next week').date, '2026-12-07');
  equal(p('Standup monday').date, '2026-12-07');
  equal(p('Standup saturday').date, '2026-12-12'); // today is Saturday: the next one
});
test('capture: nothing to read keeps the text', () => equal(p('Buy a 2nd bike lock'), { title: 'Buy a 2nd bike lock', date: null, time: null }));
test('capture: invalid date is not read', () => equal(p('Code 31/02').date, null));

test('dates: Monday weeks, formats, month ends', () => {
  equal(ymd(startOfWeek(new Date(2026, 11, 6))), '2026-11-30'); // Sunday → Monday before
  equal(ymd(startOfWeek(new Date(2026, 11, 7))), '2026-12-07');
  equal(fmtDate('2027-01-02'), '02/01/2027');
  equal(daysBetween(new Date(2027, 2, 27), new Date(2027, 2, 29)), 2); // over a DST change
  equal(ymd(addMonths(new Date(2027, 0, 31), 1)), '2027-02-28');
});
test('dates: repeating reminders', () => {
  equal(nextOccurrence('2026-12-05', { freq: 'daily', interval: 2 }), '2026-12-07');
  equal(nextOccurrence('2026-12-05', { freq: 'weekly', interval: 1 }), '2026-12-12');
  equal(nextOccurrence('2027-01-31', { freq: 'monthly', interval: 1 }), '2027-02-28');
  equal(nextOccurrence('2028-02-29', { freq: 'yearly', interval: 1 }), '2029-02-28');
  equal(nextOccurrence('2026-12-05', { freq: 'none' }), null);
});
