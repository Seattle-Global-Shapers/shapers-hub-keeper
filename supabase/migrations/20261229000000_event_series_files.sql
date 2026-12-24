-- Recurring events, and files attached to events.
-- Safe to run more than once.

/* ---------- Recurring events ---------- */
-- Each date of a recurring event is its own event (with its own attendance); they share a series_id.
-- In Google Calendar they are one recurring event, so guests get a single invite.
alter table public.events add column if not exists series_id uuid;
create index if not exists events_series on public.events (series_id) where series_id is not null;

/* ---------- Files attached to events ---------- */
-- Every file gets a long random code. The link built from it opens the file only while the file is
-- attached to at least one event (checked by the `files` function), so a deck can go out with an invite
-- without guests needing a Hubkeeper account. Removing it from the event (or deleting it) ends the link.
alter table public.files add column if not exists share_token text not null
  default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
create unique index if not exists files_share_token on public.files (share_token);
do $$ begin
  alter table public.files add constraint files_id_hub_id_key unique (id, hub_id);
exception when duplicate_table or duplicate_object then null; end $$;

create table if not exists public.event_files (
  event_id uuid not null,
  file_id uuid not null,
  hub_id uuid not null default public.current_hub_id(),
  created_at timestamptz not null default now(),
  primary key (event_id, file_id),
  foreign key (event_id, hub_id) references public.events (id, hub_id) on delete cascade,
  foreign key (file_id, hub_id) references public.files (id, hub_id) on delete cascade
);
create index if not exists event_files_file on public.event_files (file_id);
alter table public.event_files enable row level security;
grant select, insert, delete on public.event_files to authenticated;
grant select, insert, update, delete on public.event_files to service_role;

drop policy if exists "Own hub only" on public.event_files;
create policy "Own hub only" on public.event_files for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));
-- Project leads: see the files on the hub's events; attach and remove only on their own project's
-- meetings, and only files from their own project folder
drop policy if exists "Leads see event files" on public.event_files;
create policy "Leads see event files" on public.event_files for select to authenticated
  using (hub_id = (select public.lead_hub_id()));
drop policy if exists "Leads attach to their meetings" on public.event_files;
create policy "Leads attach to their meetings" on public.event_files for insert to authenticated
  with check (event_id in (select public.lead_event_ids())
    and file_id in (select f.id from public.files f where f.folder_id in (select public.lead_folder_ids(true))));
drop policy if exists "Leads remove from their meetings" on public.event_files;
create policy "Leads remove from their meetings" on public.event_files for delete to authenticated
  using (event_id in (select public.lead_event_ids()));
