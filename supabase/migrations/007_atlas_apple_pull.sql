-- Atlas → Apple Reminders, automatically (1.9.6). A web app can't write into Reminders, but the
-- iPhone already runs a Shortcut on its own (Reminders closed, times of day). That Shortcut calls
-- atlas_apple_pull with the same write-only key (kind 'apple'): it gets the open Atlas reminders not
-- sent yet, adds them to Reminders with no window, and they are remembered as sent here.
-- Only when the user turned it on in Atlas (settings.appleAutoSync = true). Safe to run again.

create table if not exists public.atlas_apple_sent (
  owner text not null,            -- sha256(Atlas secret), hex
  rid text not null,              -- the Atlas reminder id
  sent_at timestamptz default now(),
  primary key (owner, rid)
);
alter table public.atlas_apple_sent enable row level security;
revoke all on public.atlas_apple_sent from anon, authenticated;

-- { "token": "…" } → { ok, reminders: [{ id, title, notes, due: 'YYYY-MM-DD HH:MM' | '', list }] }.
-- due is local wall time (Shortcuts reads it in the phone's time zone); a date alone is 09:00.
-- At most 25 per call, oldest first; the rest come at the next run. Never raises.
create or replace function public.atlas_apple_pull(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text; d jsonb; base text; lst text; out jsonb;
begin
  if token is null or length(token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'Unknown token.');
  end if;
  select owner into k from public.atlas_keys
   where kind = 'apple' and key_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if k is null then return jsonb_build_object('ok', false, 'error', 'Unknown token.'); end if;
  select data into d from public.atlas_data where id = k;
  if d is null or coalesce((d->'settings'->>'appleAutoSync')::boolean, false) is not true then
    return jsonb_build_object('ok', true, 'reminders', '[]'::jsonb, 'off', true);
  end if;
  base := coalesce(d->'settings'->>'atlasUrl', '');
  lst := left(coalesce(d->'settings'->>'appleList', ''), 100);
  with todo as (
    select r from jsonb_array_elements(case when jsonb_typeof(d->'reminders') = 'array' then d->'reminders' else '[]'::jsonb end) r
     where r->>'status' = 'open' and r->>'deletedAt' is null and r->>'appleSentAt' is null
       and coalesce(r->>'id', '') <> '' and btrim(coalesce(r->>'title', '')) <> ''
       and not exists (select 1 from public.atlas_apple_sent s where s.owner = k and s.rid = r->>'id')
     order by r->>'createdAt' nulls first
     limit 25
  ), ins as (
    insert into public.atlas_apple_sent (owner, rid) select k, r->>'id' from todo
    on conflict do nothing returning rid
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r->>'id',
      'title', left(regexp_replace(btrim(r->>'title'), '\s+', ' ', 'g'), 250),
      'notes', btrim(concat_ws(E'\n', nullif(left(coalesce(r->>'notes', ''), 1500), ''),
                 case when base ~ '^https://' then base || '#/reminders/' || (r->>'id') end)),
      'due', case when coalesce(r->>'due', '') ~ '^\d{4}-\d{2}-\d{2}$'
                  then (r->>'due') || ' ' || case when coalesce(r->>'time', '') ~ '^\d{1,2}:\d{2}$' then r->>'time' else '09:00' end
                  else '' end,
      'list', lst)), '[]'::jsonb)
    into out from todo;
  return jsonb_build_object('ok', true, 'reminders', out);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'Could not read Atlas.');
end;
$$;

-- atlas-sources: the latest Apple list of this Atlas, plus which Atlas reminders went to Apple.
create or replace function public.atlas_apple_get(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.atlas_apple where owner = public.atlas_owner(secret))
               or exists (select 1 from public.atlas_apple_sent where owner = public.atlas_owner(secret))
  then jsonb_build_object(
    'payload', (select payload from public.atlas_apple where owner = public.atlas_owner(secret)),
    'updated_at', (select updated_at from public.atlas_apple where owner = public.atlas_owner(secret)),
    'sent', coalesce((select jsonb_agg(rid) from public.atlas_apple_sent where owner = public.atlas_owner(secret)), '[]'::jsonb),
    'pulledAt', (select max(sent_at) from public.atlas_apple_sent where owner = public.atlas_owner(secret))) end;
$$;

revoke all on function public.atlas_apple_pull(text) from public;
grant execute on function public.atlas_apple_pull(text) to anon, authenticated;
revoke all on function public.atlas_apple_get(text) from public, anon, authenticated;
grant execute on function public.atlas_apple_get(text) to service_role;
