// Runs supabase/migrations/001_atlas.sql for real in PGlite (Postgres in Node) and checks the
// functions: ownership by secret, the stale-write guard, pictures, the feed token.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

async function db() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec(`create schema if not exists extensions; create role anon; create role authenticated;`);
  const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/001_atlas.sql'), 'utf8');
  await pg.exec(sql);
  await pg.exec(sql); // safe to run again
  return pg;
}
const S1 = 'a'.repeat(40), S2 = 'b'.repeat(40);
const one = async (pg, q, p) => (await pg.query(q, p)).rows[0];

test('first write, read back, stale write refused, then accepted with the right version', async () => {
  const pg = await db();
  const w1 = (await one(pg, 'select public.atlas_set($1, $2::jsonb, null) r', [S1, { n: 1 }])).r;
  assert.equal(w1.ok, true);
  const got = (await one(pg, 'select public.atlas_get($1) r', [S1])).r;
  assert.deepEqual(got.data, { n: 1 });
  const stale = (await one(pg, 'select public.atlas_set($1, $2::jsonb, null) r', [S1, { n: 2 }])).r;
  assert.equal(stale.ok, false);
  assert.deepEqual(stale.data, { n: 1 });
  const w2 = (await one(pg, 'select public.atlas_set($1, $2::jsonb, $3::timestamptz) r', [S1, { n: 2 }, stale.updated_at])).r;
  assert.equal(w2.ok, true);
  assert.deepEqual((await one(pg, 'select public.atlas_get($1) r', [S1])).r.data, { n: 2 });
});

test('another secret sees nothing, a short secret is refused', async () => {
  const pg = await db();
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S1, { mine: true }]);
  assert.equal((await one(pg, 'select public.atlas_get($1) r', [S2])).r, null);
  assert.equal((await one(pg, 'select public.atlas_version($1) r', [S2])).r, null);
  await assert.rejects(pg.query('select public.atlas_get($1)', ['short']));
});

test('pictures belong to their secret', async () => {
  const pg = await db();
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S1, {}]);
  await pg.query('select public.atlas_put_image($1, $2, $3, $4, $5)', [S1, 'p1', 'image/webp', 'data:x', 'data:t']);
  await assert.rejects(pg.query('select public.atlas_put_image($1, $2, $3, $4, $5)', [S2, 'p1', 'image/webp', 'd', 't']));
  await assert.rejects(pg.query('select public.atlas_put_image($1, $2, $3, $4, $5)', [S1, 'p2', 'text/html', 'd', 't']));
  assert.deepEqual(Object.keys((await one(pg, 'select public.atlas_list_images($1) r', [S1])).r), ['p1']);
  assert.deepEqual((await one(pg, 'select public.atlas_list_images($1) r', [S2])).r, {});
  assert.equal((await one(pg, "select public.atlas_get_images($1, array['p1']) r", [S1])).r.p1.data, 'data:x');
  await pg.query('select public.atlas_delete_image($1, $2)', [S1, 'p1']);
  assert.deepEqual((await one(pg, 'select public.atlas_list_images($1) r', [S1])).r, {});
});

test('the feed token is kept as a hash only', async () => {
  const pg = await db();
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S1, {}]);
  const tok = 't'.repeat(40);
  await pg.query('select public.atlas_set_ics_token($1, $2)', [S1, tok]);
  const row = await one(pg, 'select ics_token_hash from public.atlas_data');
  assert.notEqual(row.ics_token_hash, tok);
  assert.equal(row.ics_token_hash.length, 64);
  await assert.rejects(pg.query('select public.atlas_set_ics_token($1, $2)', [S1, 'short']));
});
