// Habits and countdowns: pure maths (tested in Node).
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Days in a row done, ending today (or yesterday, if today isn't ticked yet). */
export function habitStreak(done = {}, today) {
  let d = done[today] ? today : addDays(today, -1);
  let n = 0;
  while (done[d]) { n++; d = addDays(d, -1); }
  return n;
}
/** The last n days, oldest first, ending today. */
export function lastDays(today, n = 7) {
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
}
/** Share of the last 30 days done, 0..1. */
export function habitRate(done = {}, today, n = 30) {
  return lastDays(today, n).filter((d) => done[d]).length / n;
}
/** Whole days from today to a date (negative = past). */
export function daysUntil(date, today) {
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
}
