// Runs supabase/migrations/002_atlas_links.sql (after 001) for real in PGlite and checks the
// links: connector / Hybrid keys kept as hashes, their status, Hybrid's push, the server-only parts.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIG = (f) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');

async function db() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  await pg.exec(MIG('001_atlas.sql'));
  await pg.exec(MIG('002_atlas_links.sql'));
  await pg.exec(MIG('002_atlas_links.sql')); // safe to run again
  return pg;
}
const S1 = 'a'.repeat(40), S2 = 'b'.repeat(40);
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const one = async (pg, q, p) => (await pg.query(q, p)).rows[0];
const TOKEN = 'h'.repeat(43);

async function withAtlas() {
  const pg = await db();
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S1, { reminders: [] }]);
  return pg;
}

test('002 runs twice and makes its tables', async () => {
  const pg = await db();
  const t = await pg.query("select table_name from information_schema.tables where table_name in ('atlas_keys', 'atlas_hybrid') order by 1");
  assert.deepStrictEqual(t.rows.map((r) => r.table_name), ['atlas_hybrid', 'atlas_keys']);
});

test('set_key: only for an Atlas that exists, hash checked, replace and remove', async () => {
  const pg = await withAtlas();
  assert.strictEqual((await one(pg, 'select public.atlas_set_key($1, $2, $3) r', [S2, 'mcp', sha('x')])).r, false);
  await assert.rejects(pg.query('select public.atlas_set_key($1, $2, $3)', [S1, 'mcp', 'not-hex']));
  await assert.rejects(pg.query('select public.atlas_set_key($1, $2, $3)', [S1, 'other', sha('x')]));
  assert.strictEqual((await one(pg, 'select public.atlas_set_key($1, $2, $3) r', [S1, 'mcp', sha('k1')])).r, true);
  assert.strictEqual((await one(pg, 'select public.atlas_set_key($1, $2, $3) r', [S1, 'mcp', sha('k2')])).r, true);
  const rows = (await pg.query('select owner, kind, key_hash from public.atlas_keys')).rows;
  assert.deepStrictEqual(rows, [{ owner: sha(S1), kind: 'mcp', key_hash: sha('k2') }]);
  const st = (await one(pg, 'select public.atlas_key_status($1) r', [S1])).r;
  assert.ok(st.mcp);
  assert.strictEqual(st.hybrid, null);
  assert.strictEqual(st.hybridUpdatedAt, null);
  assert.strictEqual((await one(pg, 'select public.atlas_set_key($1, $2, $3) r', [S1, 'mcp', null])).r, true);
  assert.strictEqual((await one(pg, 'select count(*)::int n from public.atlas_keys')).n, 0);
});

test('hybrid_push: bad token refused, good one stored, too big or not an object refused, never raises', async () => {
  const pg = await withAtlas();
  const push = async (tok, payload) => (await one(pg, 'select public.atlas_hybrid_push($1, $2::jsonb) r', [tok, payload])).r;
  assert.strictEqual((await push(TOKEN, { week: {} })).ok, false); // no key yet
  await pg.query('select public.atlas_set_key($1, $2, $3)', [S1, 'hybrid', sha(TOKEN)]);
  assert.strictEqual((await push('short', { week: {} })).ok, false);
  assert.strictEqual((await push('z'.repeat(43), { week: {} })).ok, false);
  assert.strictEqual((await push(null, { week: {} })).ok, false);
  const good = await push(TOKEN, { week: { done: 2, planned: 4, km: 12.5, hours: 3 } });
  assert.deepStrictEqual(good, { ok: true });
  assert.strictEqual((await push(TOKEN, [1, 2])).ok, false);
  assert.strictEqual((await push(TOKEN, null)).ok, false);
  const big = await push(TOKEN, { blob: 'x'.repeat(210000) });
  assert.strictEqual(big.ok, false);
  assert.match(big.error, /200 kB/);
  const row = await one(pg, 'select owner, payload from public.atlas_hybrid');
  assert.strictEqual(row.owner, sha(S1));
  assert.strictEqual(row.payload.week.done, 2);
  const st = (await one(pg, 'select public.atlas_key_status($1) r', [S1])).r;
  assert.ok(st.hybrid && st.hybridUpdatedAt);
  assert.strictEqual((await one(pg, 'select public.atlas_hybrid_get($1) r', [S1])).r.payload.week.km, 12.5);
  // Turning Hybrid off removes what it sent.
  await pg.query('select public.atlas_set_key($1, $2, $3)', [S1, 'hybrid', '']);
  assert.strictEqual((await one(pg, 'select count(*)::int n from public.atlas_hybrid')).n, 0);
  assert.strictEqual((await push(TOKEN, { week: {} })).ok, false);
});

test('server_open finds the Atlas by key hash; server_write refuses a stale version', async () => {
  const pg = await withAtlas();
  await pg.query('select public.atlas_set_key($1, $2, $3)', [S1, 'mcp', sha('connector-key')]);
  assert.strictEqual((await one(pg, 'select public.atlas_server_open($1, $2) r', ['mcp', sha('nope')])).r, null);
  assert.strictEqual((await one(pg, 'select public.atlas_server_open($1, $2) r', ['hybrid', sha('connector-key')])).r, null);
  const o = (await one(pg, 'select public.atlas_server_open($1, $2) r', ['mcp', sha('connector-key')])).r;
  assert.strictEqual(o.owner, sha(S1));
  assert.deepStrictEqual(o.data, { reminders: [] });
  const w = (await one(pg, 'select public.atlas_server_write($1, $2::jsonb, $3::timestamptz) r', [o.owner, { reminders: [{ id: 'r1' }] }, o.updated_at])).r;
  assert.strictEqual(w.ok, true);
  const stale = (await one(pg, 'select public.atlas_server_write($1, $2::jsonb, $3::timestamptz) r', [o.owner, { reminders: [] }, o.updated_at])).r;
  assert.strictEqual(stale.ok, false);
  assert.deepStrictEqual((await one(pg, 'select public.atlas_get($1) r', [S1])).r.data, { reminders: [{ id: 'r1' }] });
});

test('the server-only functions are not granted to anon', async () => {
  const pg = await db();
  for (const fn of ['atlas_server_open(text,text)', 'atlas_server_write(text,jsonb,timestamptz)', 'atlas_hybrid_get(text)']) {
    assert.strictEqual((await one(pg, `select has_function_privilege('anon', 'public.${fn}', 'execute') r`)).r, false, fn);
    assert.strictEqual((await one(pg, `select has_function_privilege('service_role', 'public.${fn}', 'execute') r`)).r, true, fn);
  }
  assert.strictEqual((await one(pg, "select has_function_privilege('anon', 'public.atlas_hybrid_push(text,jsonb)', 'execute') r")).r, true);
});
