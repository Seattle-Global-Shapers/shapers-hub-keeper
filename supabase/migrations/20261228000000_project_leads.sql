-- Project leads: a second, limited way into a hub.
--
-- A project lead signs in with their own email address. They get access to their hub only while
-- that email is on the member profile of the lead of an active (not Completed) project. Change the
-- lead, the email, or complete the project, and the access ends at once: it's checked on every
-- request, not stored.
--
-- A lead can:  see all the hub's projects, tasks and calendar; edit their own projects, tasks,
--              team and meetings; see members' names and emails only; open their project's folder
--              (and upload to it) and folders the hub marks "Open to project leads".
-- A lead can't: see members' other details, attendance, messages or the Account page; create or
--              delete projects; change who leads a project; see other folders.

/* ---------- Who is a lead ---------- */

-- The member and hub the signed-in person leads for, or nothing. Hub accounts are never leads.
create function public.lead_member() returns table (member_id uuid, hub_id uuid)
language sql stable security definer set search_path = '' as $$
  select m.id, m.hub_id
  from public.members m
  join public.projects p on p.lead_id = m.id and p.hub_id = m.hub_id and p.status <> 'Completed'
  join public.hubs h on h.id = m.hub_id and h.status = 'approved'
  where coalesce(auth.jwt() ->> 'email', '') <> ''
    and lower(trim(m.email)) = lower(auth.jwt() ->> 'email')
    and not exists (select 1 from public.hubs x where x.user_id = auth.uid())
  order by p.created_at desc
  limit 1
$$;

create function public.lead_hub_id() returns uuid
language sql stable security definer set search_path = '' as $$ select hub_id from public.lead_member() $$;

-- The active projects the signed-in lead leads
create function public.lead_project_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p, public.lead_member() l
  where p.lead_id = l.member_id and p.hub_id = l.hub_id and p.status <> 'Completed'
$$;

-- Events linked to those projects (the meetings a lead can change)
create function public.lead_event_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select e.id from public.events e where e.project_id in (select public.lead_project_ids())
$$;

-- The hub of whoever is signed in: their own hub account, or the hub they lead a project for
create function public.current_hub_id() returns uuid
language sql stable security definer set search_path = '' as $$ select coalesce(public.my_hub_id(), public.lead_hub_id()) $$;

/* ---------- Project folders, and folders open to leads ---------- */

alter table public.folders
  add column project_id uuid,
  add column leads_open boolean not null default false,
  add foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete set null (project_id);
create unique index folders_one_per_project on public.folders (project_id) where project_id is not null;

-- Every project gets its own folder, named after it (kept in step when the project is renamed)
create function public.project_folder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.folders (hub_id, name, position, project_id)
      values (new.hub_id, left(new.name, 120), 1000, new.id) on conflict do nothing;
  elsif new.name is distinct from old.name then
    update public.folders set name = left(new.name, 120) where project_id = new.id;
  end if;
  return new;
end $$;
create trigger projects_folder after insert or update of name on public.projects
  for each row execute function public.project_folder();

-- Folders for the projects that already exist
insert into public.folders (hub_id, name, position, project_id)
  select p.hub_id, left(p.name, 120), 1000, p.id from public.projects p
  where not exists (select 1 from public.folders f where f.project_id = p.id);

-- Folders a lead can see, and the ones they can add files to (their projects' folders)
create function public.lead_folder_ids(p_write boolean) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.folders f
  where f.hub_id = public.lead_hub_id()
    and (f.project_id in (select public.lead_project_ids()) or (not p_write and f.leads_open))
$$;

/* ---------- Leads can't hand a project to someone else ---------- */

create function public.leads_keep_lead() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_hub_id() is null and public.lead_hub_id() is not null and new.lead_id is distinct from old.lead_id then
    raise exception 'Only the hub''s leadership can change who leads a project';
  end if;
  return new;
end $$;
create trigger projects_leads_keep_lead before update of lead_id on public.projects
  for each row execute function public.leads_keep_lead();

/* ---------- What leads can reach (added to each hub's own access) ---------- */

-- New rows from a lead belong to their hub
alter table public.projects alter column hub_id set default public.current_hub_id();
alter table public.project_team alter column hub_id set default public.current_hub_id();
alter table public.tasks alter column hub_id set default public.current_hub_id();
alter table public.events alter column hub_id set default public.current_hub_id();
alter table public.event_people alter column hub_id set default public.current_hub_id();
alter table public.event_hubs alter column hub_id set default public.current_hub_id();

create policy "Leads see their hub" on public.hubs for select to authenticated
  using (id = (select public.lead_hub_id()));

-- Projects: see all of the hub's; change their own (saving uses insert-or-update, so the insert
-- rule only allows rows that are already theirs: leads can't create projects)
create policy "Leads see projects" on public.projects for select to authenticated
  using (hub_id = (select public.lead_hub_id()));
create policy "Leads save their projects" on public.projects for insert to authenticated
  with check (id in (select public.lead_project_ids()));
create policy "Leads update their projects" on public.projects for update to authenticated
  using (id in (select public.lead_project_ids())) with check (hub_id = (select public.lead_hub_id()));

create policy "Leads see project history" on public.project_history for select to authenticated
  using (hub_id = (select public.lead_hub_id()));

-- Teams and tasks: see all; change their own projects'
do $$
declare t text;
begin
  foreach t in array array['project_team', 'tasks'] loop
    execute format('create policy "Leads see %1$s" on public.%1$I for select to authenticated
      using (hub_id = (select public.lead_hub_id()))', t);
    execute format('create policy "Leads change their %1$s" on public.%1$I for all to authenticated
      using (project_id in (select public.lead_project_ids()))
      with check (project_id in (select public.lead_project_ids()) and hub_id = (select public.lead_hub_id()))', t);
  end loop;
end $$;

-- Calendar: see the whole hub calendar; change their projects' meetings
create policy "Leads see events" on public.events for select to authenticated
  using (hub_id = (select public.lead_hub_id()));
create policy "Leads change their meetings" on public.events for all to authenticated
  using (project_id in (select public.lead_project_ids()))
  with check (project_id in (select public.lead_project_ids()) and hub_id = (select public.lead_hub_id()));
do $$
declare t text;
begin
  foreach t in array array['event_people', 'event_hubs'] loop
    execute format('create policy "Leads see %1$s" on public.%1$I for select to authenticated
      using (hub_id = (select public.lead_hub_id()))', t);
    execute format('create policy "Leads change their meetings'' %1$s" on public.%1$I for all to authenticated
      using (event_id in (select public.lead_event_ids()))
      with check (event_id in (select public.lead_event_ids()) and hub_id = (select public.lead_hub_id()))', t);
  end loop;
end $$;

-- Documents: their project folders and open folders (files are added and removed by the files function)
create policy "Leads see their folders" on public.folders for select to authenticated
  using (id in (select public.lead_folder_ids(false)));
create policy "Leads see files in their folders" on public.files for select to authenticated
  using (folder_id in (select public.lead_folder_ids(false)));
create policy "Leads rename files in their project folders" on public.files for update to authenticated
  using (folder_id in (select public.lead_folder_ids(true)))
  with check (folder_id in (select public.lead_folder_ids(true)));

-- Members: names and emails only, never the members table itself
create function public.lead_people() returns table (id uuid, name text, email text, status text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.email, m.status from public.members m
  where m.hub_id = public.lead_hub_id() order by m.name
$$;

-- What the app needs to know at sign-in: is this person a lead, and of what
create function public.lead_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hub_id', l.hub_id, 'member_id', l.member_id,
    'projects', coalesce((select jsonb_agg(x) from public.lead_project_ids() x), '[]'::jsonb))
  from public.lead_member() l
  union all
  -- Someone who has led a project in a hub before, but doesn't now
  select jsonb_build_object('inactive', true) where not exists (select 1 from public.lead_member())
    and coalesce(auth.jwt() ->> 'email', '') <> ''
    and not exists (select 1 from public.hubs x where x.user_id = auth.uid())
    and exists (select 1 from public.members m join public.projects p on p.lead_id = m.id and p.hub_id = m.hub_id
                where lower(trim(m.email)) = lower(auth.jwt() ->> 'email'))
  limit 1
$$;

-- Leads can invite other hubs to their meetings, so they see the hub list too
create or replace function public.hub_directory()
  returns table (id uuid, name text, city text, country text, email text, timezone text, lat double precision, lon double precision)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.city, h.country, h.email, h.timezone, h.lat, h.lon from public.hubs h
  where h.status = 'approved' and (public.current_hub_id() is not null or public.is_admin())
  order by h.name
$$;

-- Leadership marks folders open to leads
grant update (leads_open) on public.folders to authenticated;

revoke execute on function public.lead_member(), public.lead_hub_id(), public.lead_project_ids(), public.lead_event_ids(),
  public.current_hub_id(), public.lead_folder_ids(boolean), public.lead_people(), public.lead_info(),
  public.project_folder(), public.leads_keep_lead() from public, anon;
grant execute on function public.lead_member(), public.lead_hub_id(), public.lead_project_ids(), public.lead_event_ids(),
  public.current_hub_id(), public.lead_folder_ids(boolean), public.lead_people(), public.lead_info() to authenticated;
