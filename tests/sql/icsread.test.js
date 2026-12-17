// Reading linked calendars (.ics): invented events only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const mod = () => import(path.join(ROOT, 'js/modules/icsread.js'));
const cal = (...evs) => ['BEGIN:VCALENDAR', ...evs.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

test('atlas-sources carries the same icsread.js as the app', () => {
  assert.strictEqual(fs.readFileSync(path.join(ROOT, 'supabase/functions/atlas-sources/icsread.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'js/modules/icsread.js'), 'utf8'));
});

test('calendarUrl: webcal to https, any public host, never a private one', async () => {
  const { calendarUrl, looksLikeIcs } = await mod();
  assert.strictEqual(calendarUrl('webcal://p01-caldav.icloud.com/published/2/abc'), 'https://p01-caldav.icloud.com/published/2/abc');
  assert.ok(calendarUrl('https://calendar.google.com/calendar/ical/x/basic.ics'));
  assert.ok(calendarUrl('https://timetable.example.org/feed/abc.ics'));
  assert.strictEqual(calendarUrl('http://example.org/a.ics'), 'https://example.org/a.ics');
  for (const bad of ['https://localhost/a.ics', 'https://127.0.0.1/a', 'https://0x7f.1/a', 'https://[::1]/a', 'https://10.0.0.5/a', 'https://printer.local/a', 'https://intranet/a', 'https://a.example.org:8080/a', 'https://u:p@example.org/a', 'ftp://example.org/a', 'javascript:alert(1)', '']) {
    assert.strictEqual(calendarUrl(bad), null, bad);
  }
  assert.ok(looksLikeIcs('\uFEFFBEGIN:VCALENDAR\r\nEND:VCALENDAR'));
  assert.ok(!looksLikeIcs('<!doctype html><html>'));
});

test('all-day, UTC to local, folded lines, cancelled', async () => {
  const { icsEvents } = await mod();
  const t = cal(
    ['UID:a', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261213'],
    ['UID:b', 'SUMMARY:Call with', ' Test Person', 'DTSTART:20261208T090000Z', 'DTEND:20261208T100000Z', 'LOCATION:Room\\, 2'],
    ['UID:c', 'SUMMARY:Gone', 'STATUS:CANCELLED', 'DTSTART;VALUE=DATE:20261209'],
  );
  const ev = icsEvents(t, { from: '2026-12-01', to: '2026-12-31', tz: 'Europe/Amsterdam', cal: 'k' });
  assert.strictEqual(ev.length, 2);
  assert.deepStrictEqual([ev[0].title, ev[0].startTime, ev[0].endTime, ev[0].where], ['Call withTest Person', '10:00', '11:00', 'Room, 2']);
  assert.deepStrictEqual([ev[1].start, ev[1].end, ev[1].allDay], ['2026-12-10', '2026-12-12', true]);
});

test('weekly BYDAY with EXDATE and a moved occurrence', async () => {
  const { icsEvents } = await mod();
  const t = cal(
    ['UID:w', 'SUMMARY:Gym', 'DTSTART;TZID=Europe/Amsterdam:20261130T180000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=Europe/Amsterdam:20261202T180000'],
    ['UID:w', 'SUMMARY:Gym (moved)', 'RECURRENCE-ID;TZID=Europe/Amsterdam:20261207T180000', 'DTSTART;TZID=Europe/Amsterdam:20261208T190000'],
  );
  const ev = icsEvents(t, { from: '2026-11-30', to: '2026-12-13' });
  assert.deepStrictEqual(ev.map((e) => `${e.start} ${e.title}`), ['2026-11-30 Gym', '2026-12-08 Gym (moved)', '2026-12-09 Gym']);
});

test('COUNT, UNTIL, monthly on the 31st, yearly', async () => {
  const { icsEvents } = await mod();
  const range = { from: '2026-01-01', to: '2027-12-31' };
  assert.strictEqual(icsEvents(cal(['UID:d', 'SUMMARY:x', 'DTSTART;VALUE=DATE:20260105', 'RRULE:FREQ=DAILY;COUNT=3']), range).length, 3);
  assert.strictEqual(icsEvents(cal(['UID:u', 'SUMMARY:x', 'DTSTART;VALUE=DATE:20260105', 'RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20260111']), range).length, 4);
  const m = icsEvents(cal(['UID:m', 'SUMMARY:x', 'DTSTART;VALUE=DATE:20260131', 'RRULE:FREQ=MONTHLY;COUNT=4']), range);
  assert.deepStrictEqual(m.map((e) => e.start), ['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31']);
  const y = icsEvents(cal(['UID:y', 'SUMMARY:Birthday', 'DTSTART;VALUE=DATE:20200315', 'RRULE:FREQ=YEARLY']), range);
  assert.deepStrictEqual(y.map((e) => e.start), ['2026-03-15', '2027-03-15']);
});
