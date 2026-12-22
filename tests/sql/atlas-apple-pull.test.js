// Runs 007_atlas_apple_pull.sql (after 001, 002, 006) in PGlite: the iPhone Shortcut pulls the open
// Atlas reminders once each, only when the user turned it on, and only with the apple key.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIG = (f) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

test('apple pull: opt-in, open reminders once each, local due text, link in notes', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  for (const f of ['001_atlas.sql', '002_atlas_links.sql', '006_atlas_apple_reminders.sql', '007_atlas_apple_pull.sql', '007_atlas_apple_pull.sql']) await pg.exec(MIG(f));
  const S = 'a'.repeat(40), T = 'p'.repeat(43);
  const rem = (id, extra) => ({ id, title: `Rem ${id}`, status: 'open', deletedAt: null, createdAt: `2026-12-0${id}T10:00:00Z`, due: null, time: null, notes: '', ...extra });
  const doc = (settings) => ({ settings, reminders: [
    rem('1', { title: '  Appeler   Zoé 🎉 ', due: '2026-12-23', time: '18:30', notes: 'ligne' }),
    rem('2', { due: '2026-12-24' }),
    rem('3', { status: 'done' }),
    rem('4', { deletedAt: '2026-12-20T00:00:00Z' }),
    rem('5', { appleSentAt: '2026-12-20T00:00:00Z' }),
    rem('6', { title: '   ' }),
  ] });
  await pg.query('select public.atlas_set($1, $2::jsonb, null)', [S, doc({})]);
  await pg.query('select public.atlas_set_key($1, $2, $3)', [S, 'apple', sha(T)]);
  const pull = async (t) => (await pg.query('select public.atlas_apple_pull($1) r', [t])).rows[0].r;
  assert.deepStrictEqual(await pull('x'.repeat(40)), { ok: false, error: 'Unknown token.' });
  assert.deepStrictEqual(await pull(T), { ok: true, reminders: [], off: true });
  const cur = (await pg.query('select updated_at from public.atlas_data')).rows[0].updated_at;
  await pg.query('select public.atlas_set($1, $2::jsonb, $3)', [S, doc({ appleAutoSync: true, atlasUrl: 'https://example.org/Atlas/', appleList: 'Perso' }), cur]);
  const r = await pull(T);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.reminders.map((x) => x.id), ['1', '2']);
  assert.deepStrictEqual(r.reminders[0], { id: '1', title: 'Appeler Zoé 🎉', notes: 'ligne\nhttps://example.org/Atlas/#/reminders/1', due: '2026-12-23 18:30', list: 'Perso' });
  assert.strictEqual(r.reminders[1].due, '2026-12-24 09:00');
  assert.deepStrictEqual((await pull(T)).reminders, []);
  const got = (await pg.query('select public.atlas_apple_get($1) g', [S])).rows[0].g;
  assert.deepStrictEqual(got.sent.sort(), ['1', '2']);
  const can = async (role, fn) => (await pg.query(`select has_function_privilege('${role}', '${fn}', 'execute') r`)).rows[0].r;
  assert.strictEqual(await can('anon', 'public.atlas_apple_pull(text)'), true);
  assert.strictEqual(await can('anon', 'public.atlas_apple_get(text)'), false);
});
