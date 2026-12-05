// A tiny test harness for the browser: test(name, fn), and a few checks.
const tests = [];
export const test = (name, fn) => tests.push({ name, fn });

export function equal(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg ? `${msg}: ` : ''}expected ${e}, got ${a}`);
}
export function ok(value, msg) {
  if (!value) throw new Error(msg || `expected a true value, got ${JSON.stringify(value)}`);
}

export async function runAll() {
  const results = [];
  for (const t of tests) {
    try { await t.fn(); results.push({ name: t.name, ok: true }); }
    catch (err) { results.push({ name: t.name, ok: false, error: String(err && err.message || err) }); }
  }
  return results;
}
