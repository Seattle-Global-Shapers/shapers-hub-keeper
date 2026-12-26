-- Account deletion. A hub asks on its Account page; it's deleted 7 days later, and until then it can
-- change its mind ("Keep the hub"). The files function sets and clears this (the hub account can't
-- change it directly), emails the hub, and does the deletion in its nightly run: the hub's stored
-- files, its Google connection, then its sign-in, which takes every record of the hub with it.
alter table public.hubs add column if not exists delete_after timestamptz;
