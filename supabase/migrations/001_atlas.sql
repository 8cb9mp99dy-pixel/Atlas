-- Atlas: the whole app is one JSON document per device-group secret, plus its pictures.
-- Installed in the Trackr Supabase project beside trackr_* and racine_*; everything here is
-- named atlas_* and nothing touches the other apps' tables. Safe to run again.
--
-- There is no login. The first device makes a long random secret; other devices get it from
-- a pairing link. Nobody reaches the tables directly: RLS is on with no policy and anon has no
-- table rights. The functions below are the only way in, and each one touches only the rows
-- whose id is the SHA-256 of the caller's secret. The raw secret is never stored.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.atlas_data (
  id text primary key,                       -- sha256(secret), hex
  data jsonb not null,
  updated_at timestamptz not null default now(),
  ics_token_hash text unique                 -- sha256 of the calendar feed token
);

create table if not exists public.atlas_images (
  owner text not null,                       -- sha256(secret), hex
  id text not null,
  mime text not null,
  data text not null,                        -- data URL, compressed in the browser (≤ 1600 px WebP)
  thumb text not null,                       -- data URL, 400 px
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);

alter table public.atlas_data enable row level security;
alter table public.atlas_images enable row level security;
revoke all on public.atlas_data from anon, authenticated;
revoke all on public.atlas_images from anon, authenticated;

create or replace function public.atlas_owner(secret text)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if secret is null or length(secret) < 32 then
    raise exception 'The Atlas secret must be at least 32 characters.' using errcode = '22023';
  end if;
  return encode(extensions.digest(secret, 'sha256'), 'hex');
end;
$$;

-- Cheap check, polled every few seconds: when did the cloud copy last change?
create or replace function public.atlas_version(secret text)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select updated_at from public.atlas_data where id = public.atlas_owner(secret);
$$;

create or replace function public.atlas_get(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('data', data, 'updated_at', updated_at)
    from public.atlas_data where id = public.atlas_owner(secret);
$$;

-- Writes only if the cloud still holds the version the caller last saw. Otherwise nothing is
-- written and the cloud's copy comes back: the app merges record by record and tries again.
-- A first write passes null and only succeeds while nothing is stored.
create or replace function public.atlas_set(secret text, new_data jsonb, expected_updated_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text := public.atlas_owner(secret);
  cur public.atlas_data%rowtype;
  stamp timestamptz := clock_timestamp();
begin
  if new_data is null or jsonb_typeof(new_data) <> 'object' then
    raise exception 'The document must be a JSON object.' using errcode = '22023';
  end if;
  if octet_length(new_data::text) > 5000000 then
    raise exception 'The document is over 5 MB.' using errcode = '22023';
  end if;
  select * into cur from public.atlas_data where id = k for update;
  if not found then
    if expected_updated_at is not null then
      return jsonb_build_object('ok', false, 'data', null, 'updated_at', null);
    end if;
    insert into public.atlas_data (id, data, updated_at) values (k, new_data, stamp);
    return jsonb_build_object('ok', true, 'updated_at', stamp);
  end if;
  if expected_updated_at is null or cur.updated_at <> expected_updated_at then
    return jsonb_build_object('ok', false, 'data', cur.data, 'updated_at', cur.updated_at);
  end if;
  update public.atlas_data set data = new_data, updated_at = stamp where id = k;
  return jsonb_build_object('ok', true, 'updated_at', stamp);
end;
$$;

-- The calendar feed token: only its hash is kept. null turns the feed off.
create or replace function public.atlas_set_ics_token(secret text, token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if token is not null and length(token) < 32 then
    raise exception 'The feed token must be at least 32 characters.' using errcode = '22023';
  end if;
  update public.atlas_data
     set ics_token_hash = case when token is null then null else encode(extensions.digest(token, 'sha256'), 'hex') end
   where id = public.atlas_owner(secret);
end;
$$;

-- Pictures: id → { thumb } for every picture (cheap), or the full ones asked for.
create or replace function public.atlas_list_images(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(id, jsonb_build_object('mime', mime, 'thumb', thumb)), '{}'::jsonb)
    from public.atlas_images where owner = public.atlas_owner(secret);
$$;

create or replace function public.atlas_get_images(secret text, ids text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(id, jsonb_build_object('mime', mime, 'data', data, 'thumb', thumb)), '{}'::jsonb)
    from public.atlas_images where owner = public.atlas_owner(secret) and id = any(ids);
$$;

create or replace function public.atlas_put_image(secret text, image_id text, mime text, data text, thumb text)
returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare k text := public.atlas_owner(secret);
begin
  if mime not in ('image/webp', 'image/jpeg', 'image/png') then
    raise exception 'Only WebP, JPEG or PNG pictures.' using errcode = '22023';
  end if;
  if length(data) > 7000000 or length(thumb) > 400000 then
    raise exception 'The picture is over 5 MB.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.atlas_data where id = k) then
    raise exception 'Unknown Atlas.' using errcode = '22023';
  end if;
  insert into public.atlas_images (owner, id, mime, data, thumb, updated_at)
  values (k, image_id, mime, data, thumb, now())
  on conflict (owner, id) do update set mime = excluded.mime, data = excluded.data, thumb = excluded.thumb, updated_at = now();
end;
$$;

create or replace function public.atlas_delete_image(secret text, image_id text)
returns void language sql security definer set search_path = '' as $$
  delete from public.atlas_images where owner = public.atlas_owner(secret) and id = image_id;
$$;

revoke all on function public.atlas_owner(text) from public;
grant execute on function public.atlas_version(text) to anon, authenticated;
grant execute on function public.atlas_get(text) to anon, authenticated;
grant execute on function public.atlas_set(text, jsonb, timestamptz) to anon, authenticated;
grant execute on function public.atlas_set_ics_token(text, text) to anon, authenticated;
grant execute on function public.atlas_list_images(text) to anon, authenticated;
grant execute on function public.atlas_get_images(text, text[]) to anon, authenticated;
grant execute on function public.atlas_put_image(text, text, text, text, text) to anon, authenticated;
grant execute on function public.atlas_delete_image(text, text) to anon, authenticated;
