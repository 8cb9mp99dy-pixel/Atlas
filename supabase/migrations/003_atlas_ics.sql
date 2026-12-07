-- Atlas 003: the calendar feed reads its board through a server-only function.
-- atlas-ics read the table directly and was refused (the server role has no table rights here),
-- so every subscribed calendar got "Not found". Safe to run again.

create or replace function public.atlas_ics_get(token_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select data from public.atlas_data
   where token_hash ~ '^[0-9a-f]{64}$' and ics_token_hash = token_hash
   limit 1;
$$;

revoke all on function public.atlas_ics_get(text) from public, anon, authenticated;
grant execute on function public.atlas_ics_get(text) to service_role;
