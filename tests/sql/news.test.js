// News: parsing rss2json answers and merging topics, on invented headlines.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');

test('newsParse keeps https links, strips HTML, reads dates; newsMerge sorts and drops repeats', async () => {
  const { newsParse, newsMerge } = await import(path.join(ROOT, 'js/modules/news.js'));
  const json = require(path.join(ROOT, 'tests/fixtures/news.json'));
  const a = newsParse(json, 'world');
  assert.strictEqual(a.length, 8);
  assert.ok(!a[0].text.includes('<'));
  assert.strictEqual(a[0].date, '2026-12-05T09:00:00.000Z');
  assert.strictEqual(a[2].image, '');
  assert.strictEqual(newsParse({ status: 'ok', items: [{ title: 'x', link: 'javascript:alert(1)' }] }, 'w').length, 0);
  assert.deepStrictEqual(newsParse({ status: 'error' }, 'w'), []);
  const m = newsMerge([a, newsParse(json, 'tech')]);
  assert.strictEqual(m.length, 8);
  assert.ok(m.every((x) => x.topic === 'world'));
  assert.ok(m[0].date >= m[1].date);
});
