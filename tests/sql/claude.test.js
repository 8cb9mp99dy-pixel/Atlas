// Claude in Atlas, the pure part: tool checks, the board summary, the small Markdown, history trimming.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const mod = () => import(path.join(ROOT, 'js/modules/claude.js'));

test('checkToolInput keeps good input and refuses bad dates, unknown fields and missing titles', async () => {
  const { checkToolInput, CLAUDE_TOOLS } = await mod();
  assert.ok(CLAUDE_TOOLS.every((t) => t.input_schema.additionalProperties === false));
  assert.deepStrictEqual(checkToolInput('add_reminder', { title: ' Call Test ', due: '2026-12-06', time: '10:00' }), { ok: true, input: { title: 'Call Test', due: '2026-12-06', time: '10:00' } });
  assert.ok(checkToolInput('add_reminder', { title: '' }).error);
  assert.ok(checkToolInput('add_event', { title: 'x', date: '06/12/2026' }).error);
  assert.ok(checkToolInput('add_event', { title: 'x', date: '2026-12-06', start_time: '25:00' }).error);
  assert.ok(checkToolInput('add_note', { text: 'x', colour: 'red' }).error);
  assert.ok(checkToolInput('nope', {}).error);
  assert.ok(checkToolInput('add_note', null).error);
});

test('boardContext lists open reminders and events, and leaves money out while hidden', async () => {
  const { boardContext } = await mod();
  const doc = {
    reminders: [{ id: 'r1', title: 'Buy bread', due: '2026-12-06', status: 'open' }, { id: 'r2', title: 'Old', status: 'done' }, { id: 'r3', title: 'Gone', status: 'open', deletedAt: 'x' }],
    events: [{ title: 'Dinner', start: '2026-12-07', end: '2026-12-07', startTime: '20:00' }, { title: 'Past', start: '2026-11-01', end: '2026-11-01' }],
    goals: [], projects: [], habits: [{ title: 'Read', done: { '2026-12-05': true } }], countdowns: [], places: [], notes: [],
  };
  const sources = { trackr: { month: { in: 2000, out: 450.4, byCategory: [{ name: 'Food', amount: 200 }] }, netWorth: 12345 } };
  const shown = boardContext(doc, { today: '2026-12-05', ext: [{ title: 'Gym', start: '2026-12-08', end: '2026-12-08', calName: 'Personal' }], sources });
  assert.match(shown, /\[r1\] Buy bread · due 2026-12-06/);
  assert.doesNotMatch(shown, /Old|Gone|Past/);
  assert.match(shown, /2026-12-07 20:00 Dinner \(Atlas\)/);
  assert.match(shown, /2026-12-08 Gym \(Personal\)/);
  assert.match(shown, /Read \(done today\)/);
  assert.match(shown, /out 450/);
  const hidden = boardContext(doc, { today: '2026-12-05', sources, hideAmounts: true });
  assert.doesNotMatch(hidden, /2000|450|12345/);
});

test('mdLite escapes HTML and reads bold and lists; trimHistory starts on a typed question', async () => {
  const { mdLite, trimHistory } = await mod();
  assert.strictEqual(mdLite('<img src=x> **hi**'), '<p>&lt;img src=x&gt; <b>hi</b></p>');
  assert.strictEqual(mdLite('Two:\n- a\n- b'), '<p>Two:</p><ul><li>a</li><li>b</li></ul>');
  const m = [{ role: 'user', content: 'q1' }, { role: 'assistant', content: [] }, { role: 'user', content: [{ type: 'tool_result' }] }, { role: 'assistant', content: [] }, { role: 'user', content: 'q2' }, { role: 'assistant', content: [] }];
  assert.deepStrictEqual(trimHistory(m, 3).map((x) => x.content), ['q2', []]);
  assert.strictEqual(trimHistory(m, 10).length, 6);
});
