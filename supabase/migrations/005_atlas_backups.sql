-- Atlas backups (1.7): one copy of the whole document per day, kept 90 days, made by the
-- database itself. Before the first change of each day, the version being replaced is kept, so
-- a bad sync or a wrong delete can always be undone from Settings → Data. Safe to run again.
-- Same rules as 001: RLS on, no policies, no grants; only the functions below, by secret.

create table if not exists public.atlas_backups (
  owner text not null,                       -- sha256(secret), hex (= atlas_data.id)
  day date not null,
  data jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (owner, day)
);
alter table public.atlas_backups enable row level security;
revoke all on public.atlas_backups from anon, authenticated;

-- Keeps the version about to be replaced as that day's copy (the first one of the day wins).
create or replace function public.atlas_backup_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.data is distinct from new.data then
    insert into public.atlas_backups (owner, day, data) values (old.id, (now() at time zone 'Europe/Amsterdam')::date, old.data)
      on conflict (owner, day) do nothing;
    delete from public.atlas_backups where owner = old.id and day < (now() at time zone 'Europe/Amsterdam')::date - 90;
  end if;
  return new;
end;
$$;
drop trigger if exists atlas_data_backup on public.atlas_data;
create trigger atlas_data_backup before update on public.atlas_data
  for each row execute function public.atlas_backup_trigger();

-- The list: day, size and how many records each copy holds.
create or replace function public.atlas_list_backups(secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'day', b.day, 'saved_at', b.saved_at, 'bytes', octet_length(b.data::text),
      'records', (select coalesce(sum(jsonb_array_length(v)), 0) from jsonb_each(b.data) e(k, v) where jsonb_typeof(v) = 'array'))
    order by b.day desc), '[]'::jsonb)
  from public.atlas_backups b where b.owner = public.atlas_owner(secret);
$$;

create or replace function public.atlas_get_backup(secret text, backup_day date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select data from public.atlas_backups where owner = public.atlas_owner(secret) and day = backup_day;
$$;

-- "Back up now": today's copy becomes the document as it is now.
create or replace function public.atlas_backup_now(secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text := public.atlas_owner(secret); d jsonb; t date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  select data into d from public.atlas_data where id = k;
  if d is null then return jsonb_build_object('ok', false); end if;
  insert into public.atlas_backups (owner, day, data, saved_at) values (k, t, d, now())
    on conflict (owner, day) do update set data = excluded.data, saved_at = excluded.saved_at;
  return jsonb_build_object('ok', true, 'day', t);
end;
$$;

revoke all on function public.atlas_backup_trigger() from public, anon, authenticated;
revoke all on function public.atlas_list_backups(text) from public;
revoke all on function public.atlas_get_backup(text, date) from public;
revoke all on function public.atlas_backup_now(text) from public;
grant execute on function public.atlas_list_backups(text) to anon, authenticated;
grant execute on function public.atlas_get_backup(text, date) to anon, authenticated;
grant execute on function public.atlas_backup_now(text) to anon, authenticated;
