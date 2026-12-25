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

test('2.0: news for you: interests rank, explain, hide; sport only when asked; Ask Claude links', async () => {
  const { forYou, withoutHidden, newsTop, newsParse } = await import(path.join(ROOT, 'js/modules/news.js'));
  const now = Date.parse('2026-12-05T12:00:00Z');
  const d = '2026-12-05T09:00:00Z';
  const items = [
    { id: '1', title: 'Climate summit agrees on coal', text: 'Energy ministers…', topic: 'world', date: d },
    { id: '2', title: 'Housing prices in the Netherlands', text: 'climate of the market', topic: 'benelux', date: d },
    { id: '3', title: 'Celebrity wedding', text: 'climate', topic: 'top', date: d },
    { id: '4', title: 'Football: Ajax wins', text: '', topic: 'benelux', date: d, sport: true },
    { id: '5', title: 'Old climate story', text: '', topic: 'world', date: '2026-11-01T00:00:00Z' },
  ];
  const me = [{ term: 'Climate', level: 'more' }, { term: 'Netherlands', level: 'less' }, { term: 'celebrity', level: 'hide' }];
  const r = forYou(items, me, { now });
  assert.deepStrictEqual(r.map((x) => x.id), ['2', '1'], 'two words beat one; hidden and old out');
  assert.deepStrictEqual(r.find((x) => x.id === '2').why, ['Climate', 'Netherlands']);
  assert.deepStrictEqual(forYou(items, [{ term: 'Ajax', level: 'more' }], { now }).length, 0, 'sport stays out');
  assert.deepStrictEqual(forYou(items, [{ term: 'football', level: 'less' }], { now }).map((x) => x.id), ['4'], 'unless asked for');
  assert.deepStrictEqual(forYou(items, [{ level: 'hide' }], { now }), []);
  assert.deepStrictEqual(withoutHidden(items, me).map((x) => x.id), ['1', '2', '4', '5']);
  assert.ok(!newsTop(items, { max: 10, now, topics: ['world', 'benelux', 'top'] }).some((x) => x.sport), 'top stories never show sport');
  const parsed = newsParse({ status: 'ok', items: [{ title: 'Match report: x', link: 'https://e.com/sport/1' }] }, 'w');
  assert.strictEqual(parsed[0].sport, true);
  const { askLinks, questionsFor, isMacComputer } = await import(path.join(ROOT, 'js/modules/askclaude.js'));
  const l = askLinks('Plan “Trail” & go?');
  assert.strictEqual(l.app, 'claude://claude.ai/new?q=Plan%20%E2%80%9CTrail%E2%80%9D%20%26%20go%3F');
  assert.ok(l.web.startsWith('https://claude.ai/new?q='));
  const q = questionsFor('goal', { id: 'g1', title: 'Save €1.200 for a bike 300 €', why: 'secret' });
  assert.ok(q.length >= 3 && q.every(([, t]) => t.includes('id "g1"') && /get_item/.test(t) && /after I say yes/.test(t)));
  assert.ok(q.every(([, t]) => !/1\.200|300|secret/.test(t)), 'no amounts, nothing but the title');
  assert.ok(questionsFor('news')[0][1].includes('set_news_interests'));
  assert.strictEqual(isMacComputer({ platform: 'MacIntel', maxTouchPoints: 0 }), true);
  assert.strictEqual(isMacComputer({ platform: 'MacIntel', maxTouchPoints: 5 }), false, 'an iPad');
  assert.strictEqual(isMacComputer({ platform: 'iPhone' }), false);
});
