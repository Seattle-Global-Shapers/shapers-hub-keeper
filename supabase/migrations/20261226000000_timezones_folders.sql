-- Each hub's time zone, so other hubs see an event's time in their own local time.
-- Set automatically from the hub's browser the first time it signs in, and editable on the Account page.

alter table public.hubs add column timezone text not null default ''
  check (timezone = '' or timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$');

-- Hubs already connected to Google: start from the time zone recorded when they connected
update public.hubs h set timezone = g.timezone from public.google_links g
  where g.hub_id = h.id and h.timezone = '' and g.timezone <> 'UTC';

grant update (timezone) on public.hubs to authenticated;

-- Google Calendar invites use the hub's time zone, so keep the Google connection in step with it
create function public.sync_google_timezone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.timezone <> '' then
    update public.google_links set timezone = new.timezone where hub_id = new.id;
  end if;
  return new;
end $$;
create trigger hubs_sync_google_timezone after update of timezone on public.hubs
  for each row when (new.timezone is distinct from old.timezone) execute function public.sync_google_timezone();
revoke execute on function public.sync_google_timezone() from public, anon, authenticated;

-- The hub list other hubs see now includes the time zone
drop function public.hub_directory();
create function public.hub_directory() returns table (id uuid, name text, city text, country text, email text, timezone text)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.city, h.country, h.email, h.timezone from public.hubs h
  where h.status = 'approved' and (public.my_hub_id() is not null or public.is_admin())
  order by h.name
$$;
revoke execute on function public.hub_directory() from public, anon;
grant execute on function public.hub_directory() to authenticated;
