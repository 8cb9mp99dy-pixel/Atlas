// Runs 006_atlas_apple_reminders.sql (after 001, 002) in PGlite: an 'apple' key is kept as a hash,
// the Shortcut's push stores the latest list, only the server reads it back.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIG = (f) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

test('apple reminders: write-only key, latest list kept, server-only read', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  await pg.exec(MIG('001_atlas.sql'));
  await pg.exec(MIG('002_atlas_links.sql'));
  await pg.exec(MIG('006_atlas_apple_reminders.sql'));
  await pg.exec(MIG('006_atlas_apple_reminders.sql'));
  const S = 'a'.repeat(40), T = 'p'.repeat(43);
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S, { reminders: [] }]);
  assert.strictEqual((await pg.query('select public.atlas_set_key($1, $2, $3) r', [S, 'apple', sha(T)])).rows[0].r, true);
  const push = async (t, p) => (await pg.query('select public.atlas_apple_push($1, $2::jsonb) r', [t, p])).rows[0].r;
  assert.deepStrictEqual(await push('x'.repeat(40), { text: 'a' }), { ok: false, error: 'Unknown token.' });
  assert.deepStrictEqual(await push(T, { text: 'Buy milk | 2026-12-09 18:00 | Home' }), { ok: true });
  assert.deepStrictEqual(await push(T, { text: 'Call Sam' }), { ok: true });
  const got = (await pg.query('select public.atlas_apple_get($1) g', [S])).rows[0].g;
  assert.strictEqual(got.payload.text, 'Call Sam');
  const st = (await pg.query('select public.atlas_key_status($1) s', [S])).rows[0].s;
  assert.ok(st.apple && st.appleUpdatedAt);
  const can = async (role, fn) => (await pg.query(`select has_function_privilege('${role}', '${fn}', 'execute') r`)).rows[0].r;
  assert.strictEqual(await can('anon', 'public.atlas_apple_push(text, jsonb)'), true);
  assert.strictEqual(await can('anon', 'public.atlas_apple_get(text)'), false);
  await pg.query('select public.atlas_set_key($1, $2, $3)', [S, 'apple', '']);
  assert.strictEqual((await pg.query('select public.atlas_apple_get($1) g', [S])).rows[0].g, null);
});
