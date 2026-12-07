// Runs supabase/migrations/003_atlas_ics.sql (after 001) in PGlite: the feed finds its board by
// the token's hash, nothing else, and only the server role may call it.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIG = (f) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

test('atlas_ics_get: finds the board by the feed token hash, server role only', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  await pg.exec(MIG('001_atlas.sql'));
  await pg.exec(MIG('003_atlas_ics.sql'));
  await pg.exec(MIG('003_atlas_ics.sql'));
  const S = 'a'.repeat(40), T = 't'.repeat(43);
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S, { reminders: [{ id: 'r1', title: 'Invented' }] }]);
  await pg.query('select public.atlas_set_ics_token($1, $2)', [S, T]);
  const got = (await pg.query('select public.atlas_ics_get($1) d', [sha(T)])).rows[0].d;
  assert.strictEqual(got.reminders[0].title, 'Invented');
  assert.strictEqual((await pg.query('select public.atlas_ics_get($1) d', [sha('other'.repeat(9))])).rows[0].d, null);
  assert.strictEqual((await pg.query("select public.atlas_ics_get('') d")).rows[0].d, null);
  const can = async (role) => (await pg.query(`select has_function_privilege('${role}', 'public.atlas_ics_get(text)', 'execute') r`)).rows[0].r;
  assert.strictEqual(await can('anon'), false);
  assert.strictEqual(await can('authenticated'), false);
  assert.strictEqual(await can('service_role'), true);
});
