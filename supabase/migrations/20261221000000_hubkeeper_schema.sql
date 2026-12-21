-- Hubkeeper: database schema
--
-- One sign-in account per hub (the hub's shared email). Every table that holds hub data has a
-- hub_id, and row-level security limits each signed-in account to its own hub's rows.
-- Hubs are only usable once a global admin approves them. Global admins approve hubs and post
-- announcements, but cannot read inside other hubs' data.

/* ---------- Hubs and admins ---------- */

create table public.hubs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  city text not null default '' check (length(city) <= 120),
  country text not null default '' check (length(country) <= 120),
  region text not null default '' check (length(region) <= 120),
  email text not null,
  website text not null default '' check (length(website) <= 300),
  about text not null default '' check (length(about) <= 2000),
  -- A small image as a data URL until file storage is connected (the app limits uploads to 1 MB)
  logo text not null default '' check (length(logo) <= 1400000),
  theme jsonb not null default '{"name": "Default", "side": "#0f1b4d", "accent": "#1240e0"}',
  home_layout text[] not null default '{upcoming,members,attendance,projects,tasks,docs,messages}',
  member_cols text[] not null default '{status,age,attendance,projects,toplink}',
  notify jsonb not null default '{"added": true, "assigned": true, "reminder": true}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index hubs_name_unique on public.hubs (lower(name)) where status <> 'declined';

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- The approved hub of whoever is signed in, or null
create function public.my_hub_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.hubs where user_id = auth.uid() and status = 'approved'
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

/* ---------- Members ---------- */

create table public.members (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  role text not null default 'Member' check (role in ('Curator', 'Vice-Curator', 'Impact Officer', 'Member', 'Alumni')),
  status text not null default 'Active' check (status in ('Active', 'On leave', 'Inactive', 'Alumni')),
  email text not null default '' check (length(email) <= 320),
  phone text not null default '' check (length(phone) <= 60),
  location text not null default '' check (length(location) <= 200),
  focus text not null default '' check (length(focus) <= 200),
  notes text not null default '' check (length(notes) <= 5000),
  birthday date,
  joined date,
  toplink boolean not null default false,
  alumni_since date,
  auto_alumni boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, hub_id)
);
create index on public.members (hub_id);

/* ---------- Projects and tasks ---------- */
-- Composite keys (id, hub_id) make sure a row can only point at rows of the same hub.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  status text not null default 'Planning' check (status in ('Planning', 'In progress', 'On hold', 'Completed')),
  lead_id uuid,
  due date,
  description text not null default '' check (length(description) <= 5000),
  created_at timestamptz not null default now(),
  unique (id, hub_id),
  foreign key (lead_id, hub_id) references public.members (id, hub_id) on delete set null (lead_id)
);
create index on public.projects (hub_id);

create table public.project_team (
  project_id uuid not null,
  member_id uuid not null,
  hub_id uuid not null default public.my_hub_id(),
  primary key (project_id, member_id),
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete cascade,
  foreign key (member_id, hub_id) references public.members (id, hub_id) on delete cascade
);
create index on public.project_team (hub_id);

create table public.project_history (
  id bigint generated always as identity primary key,
  project_id uuid not null,
  hub_id uuid not null,
  changed_on date not null default current_date,
  from_status text,
  to_status text not null,
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete cascade
);
create index on public.project_history (hub_id);

-- Status history is written by the database, so it can't be skipped or edited
create function public.log_project_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_history (project_id, hub_id, to_status) values (new.id, new.hub_id, new.status);
  elsif new.status is distinct from old.status then
    insert into public.project_history (project_id, hub_id, from_status, to_status) values (new.id, new.hub_id, old.status, new.status);
  end if;
  return new;
end $$;
create trigger projects_status_history after insert or update of status on public.projects
  for each row execute function public.log_project_status();

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id(),
  project_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 2000),
  owner_id uuid,
  due date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete cascade,
  foreign key (owner_id, hub_id) references public.members (id, hub_id) on delete set null (owner_id)
);
create index on public.tasks (hub_id);

/* ---------- Calendar and attendance ---------- */

create table public.events (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  type text not null default 'Monthly meeting' check (type in ('Monthly meeting', 'Project meeting', 'Social', 'Workshop', 'Cross-hub', 'Other')),
  date date not null,
  start_time time not null,
  end_time time not null,
  location text not null default '' check (length(location) <= 300),
  meet_url text not null default '' check (length(meet_url) <= 300),
  project_id uuid,
  extra_guests text not null default '' check (length(extra_guests) <= 2000),
  notes text not null default '' check (length(notes) <= 5000),
  -- Attendance is recorded for past events. True once the event has an attendance register.
  attendance_taken boolean not null default false,
  -- Set once the event is created in the hub's Google Calendar (later milestone)
  google_event_id text,
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (id, hub_id),
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete set null (project_id)
);
create index on public.events (hub_id, date);

-- One row per member who was invited to an event or came to it (walk-ins are not invited)
create table public.event_people (
  event_id uuid not null,
  member_id uuid not null,
  hub_id uuid not null default public.my_hub_id(),
  invited boolean not null default true,
  response text not null default 'none' check (response in ('yes', 'maybe', 'no', 'none')),
  attendance text check (attendance in ('present', 'absent', 'excused')),
  primary key (event_id, member_id),
  foreign key (event_id, hub_id) references public.events (id, hub_id) on delete cascade,
  foreign key (member_id, hub_id) references public.members (id, hub_id) on delete cascade
);
create index on public.event_people (hub_id);

-- Other hubs invited to an event
create table public.event_hubs (
  event_id uuid not null,
  hub_id uuid not null default public.my_hub_id(),
  guest_hub_id uuid not null references public.hubs (id) on delete cascade,
  response text not null default 'none' check (response in ('yes', 'maybe', 'no', 'none')),
  primary key (event_id, guest_hub_id),
  foreign key (event_id, hub_id) references public.events (id, hub_id) on delete cascade
);
create index on public.event_hubs (hub_id);

/* ---------- Documents ---------- */

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, hub_id)
);
create index on public.folders (hub_id);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id(),
  folder_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 255),
  size bigint not null default 0 check (size >= 0),
  -- Where the file lives in Cloudflare R2 (set by the upload service, later milestone)
  storage_key text,
  created_at timestamptz not null default now(),
  foreign key (folder_id, hub_id) references public.folders (id, hub_id) on delete cascade
);
create index on public.files (hub_id);

/* ---------- Messages ---------- */

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'channel')),
  -- For direct conversations, the two hubs (hub_a < hub_b). Null for the announcements channel.
  hub_a uuid references public.hubs (id) on delete cascade,
  hub_b uuid references public.hubs (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'channel' and hub_a is null and hub_b is null) or (kind = 'direct' and hub_a < hub_b)),
  unique (hub_a, hub_b)
);
-- The single "All hubs" announcements channel
insert into public.conversations (id, kind) values ('00000000-0000-0000-0000-000000000001', 'channel');

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  -- The hub that sent it. Announcements show as "Global admin"; sender_hub_id is then the admin's own
  -- hub (if they have one), so hubs can reply privately.
  sender_hub_id uuid references public.hubs (id) on delete set null,
  from_admin boolean not null default false,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.messages (conversation_id, created_at);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, hub_id)
);

/* ---------- Row-level security ---------- */

alter table public.hubs enable row level security;
alter table public.admins enable row level security;
alter table public.members enable row level security;
alter table public.projects enable row level security;
alter table public.project_team enable row level security;
alter table public.project_history enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;
alter table public.event_people enable row level security;
alter table public.event_hubs enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;

-- Nothing is readable without signing in
revoke all on all tables in schema public from anon;

-- Hubs: an account sees its own hub (pending or not); admins see all hubs to review them.
-- Hubs are created and reviewed only through the functions below.
create policy "Own hub, or admins" on public.hubs for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Update own approved hub" on public.hubs for update to authenticated
  using (user_id = (select auth.uid()) and status = 'approved')
  with check (user_id = (select auth.uid()) and status = 'approved');
revoke insert, update, delete on public.hubs from authenticated;
grant update (name, city, country, region, website, about, logo, theme, home_layout, member_cols, notify)
  on public.hubs to authenticated;

create policy "Admins see who is an admin" on public.admins for select to authenticated
  using ((select public.is_admin()));
revoke insert, update, delete on public.admins from authenticated;

-- All hub data: the signed-in hub's own rows only
do $$
declare t text;
begin
  foreach t in array array['members', 'projects', 'project_team', 'tasks', 'events', 'event_people', 'event_hubs', 'folders', 'files']
  loop
    execute format('create policy "Own hub only" on public.%I for all to authenticated
      using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()))', t);
  end loop;
end $$;

create policy "Own hub only" on public.project_history for select to authenticated
  using (hub_id = (select public.my_hub_id()));
revoke insert, update, delete on public.project_history from authenticated;

-- Conversations: the channel is visible to every approved hub and to admins; direct ones to their two hubs.
-- They are created with start_conversation().
create policy "Visible conversations" on public.conversations for select to authenticated
  using (
    (kind = 'channel' and ((select public.my_hub_id()) is not null or (select public.is_admin())))
    or (select public.my_hub_id()) in (hub_a, hub_b)
  );
revoke insert, update, delete on public.conversations from authenticated;

create policy "Messages in visible conversations" on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id));
create policy "Hubs post in their direct conversations" on public.messages for insert to authenticated
  with check (
    not from_admin
    and sender_hub_id = (select public.my_hub_id())
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.kind = 'direct')
  );
create policy "Admins post announcements" on public.messages for insert to authenticated
  with check (
    from_admin and (select public.is_admin())
    and (sender_hub_id is null or sender_hub_id = (select public.my_hub_id()))
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.kind = 'channel')
  );
revoke update, delete on public.messages from authenticated;

create policy "Own read markers" on public.conversation_reads for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));

/* ---------- Functions the app calls ---------- */

-- Register a hub for the signed-in account. It waits for a global admin to approve it.
create function public.register_hub(p_name text, p_city text, p_country text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text := auth.jwt() ->> 'email';
begin
  if auth.uid() is null or v_email is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.hubs where user_id = auth.uid() and status <> 'declined') then
    raise exception 'This account already has a hub';
  end if;
  insert into public.hubs (user_id, name, city, country, email)
    values (auth.uid(), trim(p_name), trim(p_city), p_country, v_email)
    on conflict (user_id) do update set name = excluded.name, city = excluded.city, country = excluded.country,
      status = 'pending', created_at = now(), reviewed_at = null
    returning id into v_id;
  return v_id;
end $$;

-- Global admins approve or decline a hub. Approved hubs get the standard document folders.
create function public.review_hub(p_hub uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only global admins can review hubs'; end if;
  update public.hubs set status = case when p_approve then 'approved' else 'declined' end, reviewed_at = now()
    where id = p_hub and status = 'pending';
  if not found then raise exception 'That hub is not waiting for review'; end if;
  if p_approve then
    insert into public.folders (hub_id, name, position)
      select p_hub, n, i from unnest(array['Onboarding', 'Charter', 'Monthly Meetings', 'Notes', 'Projects', 'Finance', 'Photos'])
        with ordinality as f(n, i);
  end if;
end $$;

-- Approved hubs, for starting conversations and inviting hubs to events
create function public.hub_directory() returns table (id uuid, name text, city text, country text, email text)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.city, h.country, h.email from public.hubs h
  where h.status = 'approved' and (public.my_hub_id() is not null or public.is_admin())
  order by h.name
$$;

-- Start (or reopen) a private conversation with another approved hub
create function public.start_conversation(p_other uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.my_hub_id(); v_id uuid;
begin
  if v_me is null then raise exception 'Your hub is not approved yet'; end if;
  if p_other = v_me or not exists (select 1 from public.hubs where id = p_other and status = 'approved') then
    raise exception 'That hub is not available';
  end if;
  insert into public.conversations (kind, hub_a, hub_b) values ('direct', least(v_me, p_other), greatest(v_me, p_other))
    on conflict (hub_a, hub_b) do update set kind = excluded.kind
    returning id into v_id;
  return v_id;
end $$;

-- Members move to Alumni on their 30th birthday. Leaving earlier is a manual change.
create function public.age_out(p_hub uuid) returns setof text
language sql security definer set search_path = '' as $$
  update public.members
    set status = 'Alumni', role = 'Alumni', alumni_since = (birthday + interval '30 years')::date, auto_alumni = true
    where status <> 'Alumni' and birthday is not null and (birthday + interval '30 years')::date <= current_date
      and (p_hub is null or hub_id = p_hub)
    returning name
$$;

-- The app calls this at sign-in so the hub sees who just moved; a daily job also runs it for every hub
create function public.age_out_my_members() returns setof text
language sql security definer set search_path = '' as $$
  select public.age_out(public.my_hub_id()) where public.my_hub_id() is not null
$$;

-- Supabase grants new functions to anon and authenticated by default, so take that back first,
-- then allow only the functions the app calls. age_out() and the trigger function stay internal.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_hub_id(), public.is_admin(), public.register_hub(text, text, text),
  public.review_hub(uuid, boolean), public.hub_directory(), public.start_conversation(uuid),
  public.age_out_my_members() to authenticated;

/* ---------- Live updates ---------- */
alter publication supabase_realtime add table public.messages;
