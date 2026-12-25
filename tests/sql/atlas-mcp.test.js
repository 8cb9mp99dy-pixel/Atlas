// The atlas-mcp Edge Function (Claude chat connector), run in Node against an in-memory stand-in
// for its two database functions: MCP handshake, input checks, every write tool, the retry when
// a device saved at the same moment, and get_board with no money figures.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load() {
  const src = fs.readFileSync(path.join(__dirname, '../../supabase/functions/atlas-mcp/index.ts'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext(src, { module, crypto: globalThis.crypto, Request, Response, URL, TextEncoder, Intl, Date, JSON, Math, Number, String, Object, Array, RegExp, Error, Promise });
  return module.exports;
}
const KEY = 'k'.repeat(43);
const HASH = crypto.createHash('sha256').update(KEY).digest('hex');

function backend(data) {
  const db = { row: { owner: 'o', data, updated_at: 't0' }, n: 0, busy: 0 };
  db.fetch = async (u, o) => {
    const fn = u.split('/').pop(); const b = JSON.parse(o.body);
    let out = null;
    if (fn === 'atlas_server_open') out = b.key_hash === HASH ? JSON.parse(JSON.stringify(db.row)) : null;
    if (fn === 'atlas_server_write') {
      if (db.busy > 0) { db.busy--; out = { ok: false }; } else if (b.expected === db.row.updated_at) { db.row = { ...db.row, data: b.new_data, updated_at: `t${++db.n}` }; out = { ok: true }; } else out = { ok: false };
    }
    return new Response(JSON.stringify(out), { status: 200 });
  };
  return db;
}
async function rpcCall(handle, db, method, params, key = KEY) {
  const r = await handle(new Request(`http://x/functions/v1/atlas-mcp/${key}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), { url: 'http://x', service: 's', fetch: db.fetch });
  return r.status === 200 ? r.json() : r.status;
}

test('handshake, tool list, unknown key and notifications', async () => {
  const { handle, TOOLS } = load();
  const db = backend({});
  const init = await rpcCall(handle, db, 'initialize', { protocolVersion: '2025-06-18' });
  assert.strictEqual(init.result.protocolVersion, '2025-06-18');
  assert.match(init.result.instructions, /get_board/);
  const list = await rpcCall(handle, db, 'tools/list');
  assert.deepStrictEqual(list.result.tools.map((t) => t.name), JSON.parse(JSON.stringify(TOOLS.map((t) => t.name))));
  for (const t of TOOLS) assert.strictEqual(t.inputSchema.additionalProperties, false, t.name);
  assert.strictEqual(await rpcCall(handle, db, 'initialize', {}, 'z'.repeat(40)), 404);
  assert.strictEqual(await rpcCall(handle, db, 'initialize', {}, 'short'), 404);
  const r = await handle(new Request(`http://x/f/atlas-mcp/${KEY}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), { url: 'http://x', service: 's', fetch: db.fetch });
  assert.strictEqual(r.status, 202);
});

test('write tools add records with the browser defaults, inputs are checked, a busy row is retried', async () => {
  const { handle } = load();
  const db = backend({ reminders: [], habits: [] });
  const tool = async (name, args) => { const r = await rpcCall(handle, db, 'tools/call', { name, arguments: args }); return r.result ? r.result : r.error; };
  db.busy = 2;
  const add = await tool('add_reminder', { title: 'Buy milk', due: '2026-12-08' });
  assert.match(add.content[0].text, /^Added reminder 'Buy milk' for 2026-12-08/);
  const rem = db.row.data.reminders[0];
  assert.strictEqual(rem.status, 'open'); assert.strictEqual(rem.priority, 'normal'); assert.strictEqual(rem.deletedAt, null);
  assert.ok(rem.id && rem.createdAt && rem.updatedAt);
  assert.strictEqual((await tool('add_reminder', { title: 'x', due: '8/12' })).isError, true);
  assert.strictEqual((await tool('add_reminder', { title: 'x', other: 1 })).isError, true);
  assert.strictEqual((await tool('add_event', { title: 'x', date: '2026-12-10', end_date: '2026-12-01' })).isError, true);
  await tool('add_goal', { title: 'Run', metric_unit: 'km', metric_target: 500 });
  await tool('add_goal', { title: 'Read' });
  const [run, read] = db.row.data.goals;
  assert.deepStrictEqual([run.mode, run.unit, run.target, run.current, run.startValue], ['numeric', 'km', 500, 0, 0]);
  assert.deepStrictEqual([read.mode, read.percent, read.pinned, read.area], ['manual', 0, true, 'personal']);
  assert.strictEqual((await tool('update_goal', { id: read.id, current: 3 })).isError, true);
  await tool('update_goal', { id: run.id, current: 42 });
  assert.strictEqual(db.row.data.goals[0].current, 42);
  await tool('add_habit', { title: 'Stretch' });
  await tool('log_habit', { id: db.row.data.habits[0].id, date: '2026-01-02' });
  assert.strictEqual(db.row.data.habits[0].done['2026-01-02'], true);
  await tool('add_learning', { title: 'Dutch', kind: 'language', progress: 10 });
  assert.deepStrictEqual([...Object.keys(db.row.data.learning[0])].filter((k) => !['id', 'createdAt', 'updatedAt', 'deletedAt'].includes(k)).sort(), ['kind', 'lastAt', 'link', 'notes', 'progress', 'title']);
  await tool('add_journal', { date: '2026-01-02', mood: 4, text: 'Good' });
  await tool('add_journal', { date: '2026-01-02', mood: 5 });
  assert.strictEqual(db.row.data.journal.length, 1);
  assert.strictEqual(db.row.data.journal[0].mood, 5);
  assert.strictEqual((await tool('add_journal', { mood: 9 })).isError, true);
  await tool('add_place', { name: 'Lisbon', country: 'Portugal' });
  assert.deepStrictEqual([db.row.data.places[0].status, db.row.data.places[0].lat], ['wishlist', null]);
  db.row.data.reminders[0].recurrence = { freq: 'monthly', interval: 1 };
  assert.match((await tool('complete_reminder', { id: rem.id })).content[0].text, /comes back on 2027-01-08/);
});

test('get_board leaves out money goals figures and finished reminders', async () => {
  const { board } = load();
  const doc = {
    reminders: [{ id: 'r1', title: 'Open', status: 'open' }, { id: 'r2', title: 'Done', status: 'done' }, { id: 'r3', title: 'Gone', status: 'open', deletedAt: 'x' }],
    goals: [{ id: 'g1', title: 'Save', mode: 'numeric', unit: '€', current: 500, target: 1000 }],
    events: [{ id: 'e1', title: 'Soon', start: '2026-12-10', end: '2026-12-10' }, { id: 'e2', title: 'Far', start: '2027-06-01', end: '2027-06-01' }],
  };
  const b = board(doc, '2026-12-06');
  assert.deepStrictEqual(b.reminders.map((r) => r.id), ['r1']);
  assert.deepStrictEqual(b.events.map((e) => e.id), ['e1']);
  assert.strictEqual(b.goals[0].progress, '50%');
  assert.ok(!JSON.stringify(b.goals).includes('1000'));
});

test('2.0 tools: read one item, add to its lists, to buy, attach a chat, news interests; nothing deletes', async () => {
  const { handle, TOOLS } = load();
  const t0 = '2026-12-01T00:00:00Z';
  const db = backend({ goals: [{ id: 'g1', title: 'Trail', mode: 'milestones', needs: [{ t: 'Headlamp', done: false }], links: [], deletedAt: null, updatedAt: t0 }],
    milestones: [{ id: 'm1', goalId: 'g1', title: 'Run 10 km', done: true, order: 1, deletedAt: null }],
    places: [{ id: 'p1', name: 'Kyoto', needs: [{ t: 'Passport', done: true, kind: 'doc' }], deletedAt: null }], notes: [{ id: 'n1', text: 'Gifts\n[ ] Book', deletedAt: null }],
    settings: { updatedAt: t0 }, wishes: [] });
  const tool = async (name, args) => { const r = await rpcCall(handle, db, 'tools/call', { name, arguments: args }); return r.result ? r.result : r.error; };
  const txt = (r) => r.content[0].text;
  const g = JSON.parse(txt(await tool('get_item', { kind: 'goal', id: 'g1' })));
  assert.deepStrictEqual([g.title, g.milestones[0].title, g.needs[0].text], ['Trail', 'Run 10 km', 'Headlamp']);
  assert.strictEqual(JSON.parse(txt(await tool('get_item', { kind: 'trip', id: 'p1' }))).requirements[0].kind, 'doc');
  assert.match(JSON.parse(txt(await tool('get_item', { kind: 'note', id: 'n1' }))).text, /\[ \] Book/);
  assert.strictEqual((await tool('get_item', { kind: 'goal', id: 'nope' })).isError, true);
  assert.match(txt(await tool('add_list_items', { kind: 'goal', id: 'g1', list: 'needs', items: ['headlamp', 'Gels', 'Poles'] })), /Added 2 .*1 already there/);
  assert.deepStrictEqual(db.row.data.goals[0].needs.map((x) => x.t), ['Headlamp', 'Gels', 'Poles']);
  await tool('add_list_items', { kind: 'goal', id: 'g1', list: 'milestones', items: ['Run 21 km'] });
  assert.deepStrictEqual(db.row.data.milestones.map((m) => [m.title, m.order]), [['Run 10 km', 1], ['Run 21 km', 2]]);
  await tool('add_list_items', { kind: 'trip', id: 'p1', list: 'food', items: ['Nishiki market'] });
  assert.strictEqual(db.row.data.places[0].food[0].t, 'Nishiki market');
  assert.strictEqual((await tool('add_list_items', { kind: 'trip', id: 'p1', list: 'needs', items: ['x'] })).isError, true);
  assert.strictEqual((await tool('add_list_items', { kind: 'goal', id: 'g1', list: 'needs', items: [] })).isError, true);
  await tool('add_wish', { title: 'Tent', price: 289, category: 'Gear' });
  assert.deepStrictEqual([db.row.data.wishes[0].title, db.row.data.wishes[0].status], ['Tent', 'want']);
  assert.strictEqual((await tool('add_wish', { title: 'x', url: 'javascript:alert(1)' })).isError, true);
  assert.strictEqual((await tool('add_chat_link', { kind: 'goal', id: 'g1', url: 'https://evil.com/chat/abcdefgh' })).isError, true);
  await tool('add_chat_link', { kind: 'goal', id: 'g1', url: 'https://claude.ai/chat/abcdef12-3456', name: 'Training plan' });
  assert.deepStrictEqual(db.row.data.goals[0].chats, [{ name: 'Training plan', url: 'https://claude.ai/chat/abcdef12-3456' }]);
  await tool('set_news_interests', { interests: [{ term: 'Climate', level: 'more' }, { term: 'climate', level: 'less' }, { term: 'Celebrities', level: 'hide' }] });
  assert.deepStrictEqual(db.row.data.settings.newsInterests, [{ term: 'Climate', level: 'more' }, { term: 'Celebrities', level: 'hide' }]);
  assert.notStrictEqual(db.row.data.settings.updatedAt, t0, 'settings stamped, so devices take it');
  assert.strictEqual(JSON.parse(txt(await tool('get_news_interests', {}))).interests.length, 2);
  assert.strictEqual((await tool('set_news_interests', { interests: [{ term: 'x', level: 'loads' }] })).isError, true);
  assert.ok(!TOOLS.some((t) => /delete|remove/.test(t.name)) && TOOLS.every((t) => t.annotations.destructiveHint === false), 'no tool deletes');
  const s = JSON.parse(txt(await tool('search', { query: 'tent' })));
  assert.ok(s.results.some((r) => r.kind === 'to buy'));
});
