-- A cover photo for each hub's Home page, and where the hub is on the map.
--
-- The cover photo is resized in the browser before it's saved (like the logo).
-- The map position is looked up from the hub's city the first time its Home page opens, and
-- looked up again when the city or country changes. It powers the weather on Home and the
-- world map of hubs.

alter table public.hubs
  add column cover text not null default '' check (length(cover) <= 1400000),
  add column lat double precision check (lat between -90 and 90),
  add column lon double precision check (lon between -180 and 180);

grant update (cover, lat, lon) on public.hubs to authenticated;

-- Show the new world map box on every hub's Home page (hubs can still remove it with Customise)
update public.hubs set home_layout = home_layout || '{map}'::text[] where not ('map' = any (home_layout));
alter table public.hubs alter column home_layout set default '{upcoming,members,attendance,projects,tasks,docs,messages,map}';

-- The hub list now includes where each hub is, for the map
drop function public.hub_directory();
create function public.hub_directory()
  returns table (id uuid, name text, city text, country text, email text, timezone text, lat double precision, lon double precision)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.city, h.country, h.email, h.timezone, h.lat, h.lon from public.hubs h
  where h.status = 'approved' and (public.my_hub_id() is not null or public.is_admin())
  order by h.name
$$;
revoke execute on function public.hub_directory() from public, anon;
grant execute on function public.hub_directory() to authenticated;
