-- Atlas links: keys that let two outside things reach one Atlas, without its secret.
--   mcp    → the user's claude.ai chat, through the custom connector (Edge Function atlas-mcp).
--   hybrid → the Hybrid training app on the Mac, which pushes a weekly summary (atlas_hybrid_push).
-- Only the SHA-256 of each key is kept. Everything is named atlas_*; nothing touches the other
-- apps' tables. Safe to run again.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.atlas_keys (
  owner text not null,                       -- sha256(Atlas secret), hex = atlas_data.id
  kind text not null check (kind in ('mcp', 'hybrid')),
  key_hash text not null unique,             -- sha256(key), hex
  created_at timestamptz default now(),
  primary key (owner, kind)
);

create table if not exists public.atlas_hybrid (
  owner text primary key,                    -- sha256(Atlas secret), hex
  payload jsonb not null,
  updated_at timestamptz default now()
);

alter table public.atlas_keys enable row level security;
alter table public.atlas_hybrid enable row level security;
revoke all on public.atlas_keys from anon, authenticated;
revoke all on public.atlas_hybrid from anon, authenticated;

-- Make, replace or remove (key_hash null or '') one key of this Atlas. false = no such Atlas.
create or replace function public.atlas_set_key(secret text, kind text, key_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare k text := public.atlas_owner(secret);
begin
  if kind is null or kind not in ('mcp', 'hybrid') then
    raise exception 'The key kind must be mcp or hybrid.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.atlas_data d where d.id = k) then return false; end if;
  if key_hash is null or key_hash = '' then
    delete from public.atlas_keys t where t.owner = k and t.kind = kind;
    if kind = 'hybrid' then delete from public.atlas_hybrid h where h.owner = k; end if;
    return true;
  end if;
  if key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'The key hash must be 64 lowercase hex characters.' using errcode = '22023';
  end if;
  insert into public.atlas_keys as t (owner, kind, key_hash, created_at)
  values (k, kind, key_hash, now())
  on conflict on constraint atlas_keys_pkey do update set key_hash = excluded.key_hash, created_at = now();
  return true;
end;
$$;

-- Which links are on: { mcp: made at | null, hybrid: made at | null, hybridUpdatedAt: last push | null }.
create or replace function public.atlas_key_status(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mcp', (select created_at from public.atlas_keys where owner = public.atlas_owner(secret) and kind = 'mcp'),
    'hybrid', (select created_at from public.atlas_keys where owner = public.atlas_owner(secret) and kind = 'hybrid'),
    'hybridUpdatedAt', (select updated_at from public.atlas_hybrid where owner = public.atlas_owner(secret)));
$$;

-- Hybrid's push: its token (hashed like the Atlas secret) → the owner; keeps the latest payload.
-- Never raises: always { ok: true } or { ok: false, error }.
create or replace function public.atlas_hybrid_push(token text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if token is null or length(token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'Unknown token.');
  end if;
  select owner into k from public.atlas_keys
   where kind = 'hybrid' and key_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if k is null then return jsonb_build_object('ok', false, 'error', 'Unknown token.'); end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'The payload must be a JSON object.');
  end if;
  if octet_length(payload::text) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'The payload is over 200 kB.');
  end if;
  insert into public.atlas_hybrid (owner, payload, updated_at) values (k, payload, now())
  on conflict (owner) do update set payload = excluded.payload, updated_at = now();
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'Could not store it.');
end;
$$;

/* ---------- Server only (Edge Functions with the service role) ---------- */

-- atlas-mcp: a connector key's hash → { owner, data, updated_at } of its Atlas, or null.
create or replace function public.atlas_server_open(kind text, key_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', d.id, 'data', d.data, 'updated_at', d.updated_at)
    from public.atlas_keys k join public.atlas_data d on d.id = k.owner
   where k.kind = atlas_server_open.kind and k.key_hash = atlas_server_open.key_hash;
$$;

-- atlas-mcp: writes only if the row still has the version read (like atlas_set), and bumps
-- updated_at so every device fetches and merges it.
create or replace function public.atlas_server_write(owner text, new_data jsonb, expected timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare stamp timestamptz := clock_timestamp(); n int;
begin
  if new_data is null or jsonb_typeof(new_data) <> 'object' then
    raise exception 'The document must be a JSON object.' using errcode = '22023';
  end if;
  if octet_length(new_data::text) > 5000000 then
    raise exception 'The document is over 5 MB.' using errcode = '22023';
  end if;
  update public.atlas_data set data = new_data, updated_at = stamp
   where id = atlas_server_write.owner and updated_at = expected;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'updated_at', stamp);
end;
$$;

-- atlas-sources: the latest Hybrid payload of this Atlas, or null.
create or replace function public.atlas_hybrid_get(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('payload', payload, 'updated_at', updated_at)
    from public.atlas_hybrid where owner = public.atlas_owner(secret);
$$;

revoke all on function public.atlas_set_key(text, text, text) from public;
revoke all on function public.atlas_key_status(text) from public;
revoke all on function public.atlas_hybrid_push(text, jsonb) from public;
grant execute on function public.atlas_set_key(text, text, text) to anon, authenticated;
grant execute on function public.atlas_key_status(text) to anon, authenticated;
grant execute on function public.atlas_hybrid_push(text, jsonb) to anon, authenticated;

revoke all on function public.atlas_server_open(text, text) from public, anon, authenticated;
revoke all on function public.atlas_server_write(text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.atlas_hybrid_get(text) from public, anon, authenticated;
grant execute on function public.atlas_server_open(text, text) to service_role;
grant execute on function public.atlas_server_write(text, jsonb, timestamptz) to service_role;
grant execute on function public.atlas_hybrid_get(text) to service_role;
