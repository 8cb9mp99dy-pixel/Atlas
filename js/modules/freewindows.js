// "When could I go?": free windows of N days in the coming months that avoid what's already in
// the calendar and blocked periods (exam weeks), ranked by how well they fit. Pure.
import { parseYmd, ymd, addDays, addMonths, daysBetween } from './dates.js';

/**
 * opts = {
 *   from: 'YYYY-MM-DD' (first day you could leave), months: 3 | 6 | 12, length: days,
 *   busy: [{ start, end }] inclusive 'YYYY-MM-DD' (events, blocked periods, other trips),
 *   bestMonths: [1..12], max: how many windows (default 8)
 * }
 * → [{ start, end, score, inBest, reasons[] }] best first, never overlapping each other.
 */
export function freeWindows({ from, months = 6, length = 3, busy = [], bestMonths = [], max = 8 }) {
  const start = parseYmd(from);
  const len = Math.max(1, Math.round(length));
  if (!start) return [];
  const horizon = addMonths(start, months);
  const total = daysBetween(start, horizon);
  // Busy days as a set of day numbers from `start`.
  const taken = new Uint8Array(total + len + 1);
  for (const b of busy) {
    const s = parseYmd(b.start); const e = parseYmd(b.end || b.start);
    if (!s || !e) continue;
    for (let i = Math.max(0, daysBetween(start, s)); i <= Math.min(taken.length - 1, daysBetween(start, e)); i++) taken[i] = 1;
  }
  const best = new Set(bestMonths.map(Number));
  const candidates = [];
  for (let i = 0; i + len - 1 < total; i++) {
    let free = true;
    for (let k = 0; k < len; k++) if (taken[i + k]) { free = false; break; }
    if (!free) continue;
    const s = addDays(start, i); const e = addDays(start, i + len - 1);
    let inBestDays = 0; let weekendDays = 0;
    for (let k = 0; k < len; k++) {
      const d = addDays(s, k);
      if (best.has(d.getMonth() + 1)) inBestDays++;
      if (d.getDay() === 0 || d.getDay() === 6) weekendDays++;
    }
    const bestShare = best.size ? inBestDays / len : 0;
    // Best months weigh most, then using weekends (fewer days off), then sooner rather than later.
    const score = bestShare * 60 + (weekendDays / len) * 15 + (1 - i / total) * 25;
    const reasons = [];
    if (best.size && bestShare === 1) reasons.push('best season');
    else if (best.size && bestShare > 0) reasons.push('partly in best season');
    if (weekendDays) reasons.push(`${weekendDays} weekend day${weekendDays > 1 ? 's' : ''}`);
    candidates.push({ start: ymd(s), end: ymd(e), i, score: Math.round(score * 10) / 10, inBest: bestShare === 1, reasons });
  }
  candidates.sort((a, b) => b.score - a.score || a.i - b.i);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= max) break;
    if (picked.some((p) => !(c.i + len - 1 < p.i || c.i > p.i + len - 1))) continue;
    picked.push(c);
  }
  return picked.map(({ i, ...rest }) => rest);
}
