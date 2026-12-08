// Runs supabase/migrations/005_atlas_backups.sql (after 001) in PGlite: a change keeps the day's
// previous version, list/get only see your own copies, "back up now" overwrites today's copy.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const MIG = (f) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');

test('atlas backups: a daily copy before changes, by secret only', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const pg = new PGlite({ extensions: { pgcrypto } });
  await pg.exec('create schema if not exists extensions; create role anon; create role authenticated; create role service_role;');
  await pg.exec(MIG('001_atlas.sql'));
  await pg.exec(MIG('005_atlas_backups.sql'));
  await pg.exec(MIG('005_atlas_backups.sql'));
  const S = 'a'.repeat(40), O = 'b'.repeat(40);
  const set = async (s, d) => {
    const v = (await pg.query('select public.atlas_version($1) v', [s])).rows[0].v;
    return (await pg.query('select public.atlas_set($1, $2::jsonb, $3) r', [s, d, v])).rows[0].r;
  };
  await set(S, { reminders: [{ id: 'r1', title: 'First' }] });
  await set(S, { reminders: [{ id: 'r1', title: 'Second' }, { id: 'r2', title: 'Two' }] });
  await set(S, { reminders: [] });
  const list = (await pg.query('select public.atlas_list_backups($1) l', [S])).rows[0].l;
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].records, 1);
  const day = list[0].day;
  const got = (await pg.query('select public.atlas_get_backup($1, $2::date) d', [S, day])).rows[0].d;
  assert.strictEqual(got.reminders[0].title, 'First');
  assert.deepStrictEqual((await pg.query('select public.atlas_list_backups($1) l', [O])).rows[0].l, []);
  assert.strictEqual((await pg.query('select public.atlas_get_backup($1, $2::date) d', [O, day])).rows[0].d, null);
  const now = (await pg.query('select public.atlas_backup_now($1) r', [S])).rows[0].r;
  assert.strictEqual(now.ok, true);
  assert.deepStrictEqual((await pg.query('select public.atlas_get_backup($1, $2::date) d', [S, day])).rows[0].d, { reminders: [] });
  const can = async (role, fn) => (await pg.query(`select has_function_privilege('${role}', '${fn}', 'execute') r`)).rows[0].r;
  assert.strictEqual(await can('anon', 'public.atlas_list_backups(text)'), true);
  assert.strictEqual(await can('anon', 'public.atlas_backup_trigger()'), false);
});
