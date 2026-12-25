-- 2.0 Phase 7: push notifications for reminders and events (Web Push), one subscription per device.
-- The browser (Atlas secret) adds or removes its own subscription; the atlas-push Edge Function
-- (service role) reads what is due every minute and remembers what each device got, so nothing
-- is sent twice, even after a retry. Safe to run again.

create table if not exists public.atlas_push_subs (
  id uuid primary key default gen_random_uuid(),
  owner text not null,                 -- sha256(Atlas secret), hex
  endpoint text not null unique,       -- the browser's push address (https)
  p256dh text not null,
  auth text not null,
  label text not null default '',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  fails int not null default 0
);
create index if not exists atlas_push_subs_owner on public.atlas_push_subs (owner);
create table if not exists public.atlas_push_sent (
  sub_id uuid not null references public.atlas_push_subs (id) on delete cascade,
  key text not null,                   -- what was sent, e.g. rem:<id>:2026-12-24T17:00
  sent_at timestamptz not null default now(),
  primary key (sub_id, key)
);
alter table public.atlas_push_subs enable row level security;
alter table public.atlas_push_sent enable row level security;
revoke all on public.atlas_push_subs from anon, authenticated;
revoke all on public.atlas_push_sent from anon, authenticated;

-- This device's subscription (a new address for the same device replaces nothing: each is its own).
create or replace function public.atlas_push_subscribe(secret text, endpoint text, p256dh text, auth text, label text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare k text := public.atlas_owner(secret); sid uuid;
begin
  if atlas_push_subscribe.endpoint is null or atlas_push_subscribe.endpoint !~ '^https://' or length(atlas_push_subscribe.endpoint) > 1000 then raise exception 'Not a push address.' using errcode = '22023'; end if;
  if coalesce(atlas_push_subscribe.p256dh, '') !~ '^[A-Za-z0-9_-]{40,200}$' or coalesce(atlas_push_subscribe.auth, '') !~ '^[A-Za-z0-9_-]{10,100}$' then raise exception 'Not a push key.' using errcode = '22023'; end if;
  insert into public.atlas_push_subs (owner, endpoint, p256dh, auth, label)
  values (k, atlas_push_subscribe.endpoint, atlas_push_subscribe.p256dh, atlas_push_subscribe.auth, left(coalesce(atlas_push_subscribe.label, ''), 80))
  on conflict (endpoint) do update set owner = excluded.owner, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label, fails = 0
  returning id into sid;
  return jsonb_build_object('ok', true, 'id', sid);
end;
$$;
create or replace function public.atlas_push_unsubscribe(secret text, endpoint text)
returns jsonb language sql security definer set search_path = '' as $$
  with d as (delete from public.atlas_push_subs s where s.owner = public.atlas_owner(secret) and s.endpoint = atlas_push_unsubscribe.endpoint returning 1)
  select jsonb_build_object('ok', true, 'removed', (select count(*) from d));
$$;
create or replace function public.atlas_push_devices(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'createdAt', created_at, 'lastOkAt', last_ok_at, 'host', split_part(split_part(endpoint, '://', 2), '/', 1)) order by created_at), '[]'::jsonb)
    from public.atlas_push_subs where owner = public.atlas_owner(secret);
$$;
create or replace function public.atlas_push_remove(secret text, sub uuid)
returns jsonb language sql security definer set search_path = '' as $$
  with d as (delete from public.atlas_push_subs s where s.owner = public.atlas_owner(secret) and s.id = sub returning 1)
  select jsonb_build_object('ok', true, 'removed', (select count(*) from d));
$$;

-- For the Edge Function: every Atlas with at least one device, with what it needs to plan.
-- Only reminders, events and the settings that matter; never money or the journal.
create or replace function public.atlas_push_work()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  delete from public.atlas_push_sent where sent_at < now() - interval '10 days';
  select coalesce(jsonb_agg(jsonb_build_object(
      'owner', o.owner,
      'doc', jsonb_build_object('reminders', coalesce(d.data->'reminders', '[]'::jsonb), 'events', coalesce(d.data->'events', '[]'::jsonb)),
      'settings', jsonb_build_object('timeZone', d.data->'settings'->'timeZone', 'pushLead', d.data->'settings'->'pushLead', 'pushApple', d.data->'settings'->'pushApple', 'pushOff', d.data->'settings'->'pushOff'),
      'apple', coalesce((select jsonb_agg(a.rid) from public.atlas_apple_sent a where a.owner = o.owner), '[]'::jsonb),
      'subs', (select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
                 'sent', coalesce((select jsonb_agg(x.key) from public.atlas_push_sent x where x.sub_id = s.id and x.sent_at > now() - interval '3 days'), '[]'::jsonb)))
               from public.atlas_push_subs s where s.owner = o.owner))), '[]'::jsonb)
    into out
    from (select distinct owner from public.atlas_push_subs) o
    join public.atlas_data d on d.id = o.owner;
  return out;
end;
$$;
-- A device got these (or failed): remembered once each; a gone device is removed.
create or replace function public.atlas_push_mark(sub uuid, keys text[], ok boolean default true, gone boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if gone then delete from public.atlas_push_subs where id = sub; return; end if;
  if ok then
    insert into public.atlas_push_sent (sub_id, key) select sub, k from unnest(keys) k on conflict do nothing;
    update public.atlas_push_subs set last_ok_at = now(), fails = 0 where id = sub;
  else
    update public.atlas_push_subs set fails = fails + 1 where id = sub;
    delete from public.atlas_push_subs where id = sub and fails >= 20;
  end if;
end;
$$;
-- "Send a test": the devices of this Atlas (for the Edge Function, which got the secret).
create or replace function public.atlas_push_subs_of(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    from public.atlas_push_subs where owner = public.atlas_owner(secret);
$$;

revoke all on function public.atlas_push_subscribe(text, text, text, text, text) from public;
revoke all on function public.atlas_push_unsubscribe(text, text) from public;
revoke all on function public.atlas_push_devices(text) from public;
revoke all on function public.atlas_push_remove(text, uuid) from public;
grant execute on function public.atlas_push_subscribe(text, text, text, text, text) to anon, authenticated;
grant execute on function public.atlas_push_unsubscribe(text, text) to anon, authenticated;
grant execute on function public.atlas_push_devices(text) to anon, authenticated;
grant execute on function public.atlas_push_remove(text, uuid) to anon, authenticated;
revoke all on function public.atlas_push_work() from public, anon, authenticated;
revoke all on function public.atlas_push_mark(uuid, text[], boolean, boolean) from public, anon, authenticated;
revoke all on function public.atlas_push_subs_of(text) from public, anon, authenticated;
grant execute on function public.atlas_push_work() to service_role;
grant execute on function public.atlas_push_mark(uuid, text[], boolean, boolean) to service_role;
grant execute on function public.atlas_push_subs_of(text) to service_role;
