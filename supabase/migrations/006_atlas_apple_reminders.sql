-- Apple Reminders → Atlas (1.7). Apple gives web apps no way to read Reminders, so an iPhone/Mac
-- Shortcut sends the open reminders with its own write-only key (kind 'apple'), like Hybrid.
-- Atlas keeps only the latest list (atlas_apple, one row per Atlas). Safe to run again.

alter table public.atlas_keys drop constraint if exists atlas_keys_kind_check;
alter table public.atlas_keys add constraint atlas_keys_kind_check check (kind in ('mcp', 'hybrid', 'apple'));

create table if not exists public.atlas_apple (
  owner text primary key,                    -- sha256(Atlas secret), hex
  payload jsonb not null,
  updated_at timestamptz default now()
);
alter table public.atlas_apple enable row level security;
revoke all on public.atlas_apple from anon, authenticated;

create or replace function public.atlas_set_key(secret text, kind text, key_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare k text := public.atlas_owner(secret);
begin
  if kind is null or kind not in ('mcp', 'hybrid', 'apple') then
    raise exception 'The key kind must be mcp, hybrid or apple.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.atlas_data d where d.id = k) then return false; end if;
  if key_hash is null or key_hash = '' then
    delete from public.atlas_keys t where t.owner = k and t.kind = kind;
    if kind = 'hybrid' then delete from public.atlas_hybrid h where h.owner = k; end if;
    if kind = 'apple' then delete from public.atlas_apple a where a.owner = k; end if;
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

create or replace function public.atlas_key_status(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mcp', (select created_at from public.atlas_keys where owner = public.atlas_owner(secret) and kind = 'mcp'),
    'hybrid', (select created_at from public.atlas_keys where owner = public.atlas_owner(secret) and kind = 'hybrid'),
    'hybridUpdatedAt', (select updated_at from public.atlas_hybrid where owner = public.atlas_owner(secret)),
    'apple', (select created_at from public.atlas_keys where owner = public.atlas_owner(secret) and kind = 'apple'),
    'appleUpdatedAt', (select updated_at from public.atlas_apple where owner = public.atlas_owner(secret)));
$$;

-- The Shortcut's push: { "token": "…", "payload": { "text": "one reminder per line" } } or
-- { "reminders": [ { "title", "due", "list", "notes" } ] }. Never raises: { ok } or { ok: false, error }.
create or replace function public.atlas_apple_push(token text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if token is null or length(token) < 32 then
    return jsonb_build_object('ok', false, 'error', 'Unknown token.');
  end if;
  select owner into k from public.atlas_keys
   where kind = 'apple' and key_hash = encode(extensions.digest(token, 'sha256'), 'hex');
  if k is null then return jsonb_build_object('ok', false, 'error', 'Unknown token.'); end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'The payload must be a JSON object.');
  end if;
  if octet_length(payload::text) > 300000 then
    return jsonb_build_object('ok', false, 'error', 'The payload is over 300 kB.');
  end if;
  insert into public.atlas_apple (owner, payload, updated_at) values (k, payload, now())
  on conflict (owner) do update set payload = excluded.payload, updated_at = now();
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', 'Could not store it.');
end;
$$;

-- atlas-sources: the latest list of this Atlas, or null (server only).
create or replace function public.atlas_apple_get(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('payload', payload, 'updated_at', updated_at)
    from public.atlas_apple where owner = public.atlas_owner(secret);
$$;

revoke all on function public.atlas_apple_push(text, jsonb) from public;
grant execute on function public.atlas_apple_push(text, jsonb) to anon, authenticated;
revoke all on function public.atlas_apple_get(text) from public, anon, authenticated;
grant execute on function public.atlas_apple_get(text) to service_role;
