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
