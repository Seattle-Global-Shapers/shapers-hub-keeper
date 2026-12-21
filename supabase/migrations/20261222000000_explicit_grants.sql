-- Grant signed-in accounts exactly the table access the app needs.
--
-- Supabase projects can be created without automatically exposing new tables to the API, so
-- these grants are spelled out rather than assumed. Row-level security (in the first
-- migration) still decides which rows each account can see and change.

grant usage on schema public to authenticated;

-- Hub data: each hub reads and writes its own rows
grant select, insert, update, delete on
  public.members, public.projects, public.project_team, public.tasks,
  public.events, public.event_people, public.event_hubs,
  public.folders, public.files, public.conversation_reads
  to authenticated;

-- Read only: changed through the app's database functions, or written by the database itself
grant select on public.hubs, public.admins, public.project_history, public.conversations to authenticated;

-- Hubs edit their own details and settings, but never their status or owner
grant update (name, city, country, region, website, about, logo, theme, home_layout, member_cols, notify)
  on public.hubs to authenticated;

-- Messages can be sent, never edited or deleted
grant select, insert on public.messages to authenticated;