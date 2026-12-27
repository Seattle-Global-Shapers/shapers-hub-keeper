-- Project impact ("wins"): what each project achieved, with optional figures such as people reached,
-- money raised or volunteer hours. Hub leadership and the project's lead add them on the project page;
-- the Reports page adds the figures up over a period.
--
-- figures is a list like [{"k": "people", "n": 300}, {"k": "money", "n": 5000, "cur": "USD"}, {"k": "custom", "label": "Trees planted", "n": 40}].

create table if not exists public.project_wins (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.current_hub_id() references public.hubs (id) on delete cascade,
  project_id uuid not null,
  date date not null default current_date,
  title text not null check (length(trim(title)) between 1 and 200),
  details text not null default '' check (length(details) <= 3000),
  figures jsonb not null default '[]' check (jsonb_typeof(figures) = 'array' and jsonb_array_length(figures) <= 12 and length(figures::text) <= 4000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, hub_id),
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete cascade
);
create index if not exists project_wins_hub on public.project_wins (hub_id, date);
alter table public.project_wins enable row level security;
grant select, insert, update, delete on public.project_wins to authenticated;
grant select, insert, update, delete on public.project_wins to service_role;

drop policy if exists "Own hub only" on public.project_wins;
create policy "Own hub only" on public.project_wins for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));
-- Project leads: see the hub's wins; add, change and delete them on projects they lead
drop policy if exists "Leads see project wins" on public.project_wins;
create policy "Leads see project wins" on public.project_wins for select to authenticated
  using (hub_id = (select public.lead_hub_id()));
drop policy if exists "Leads change their project wins" on public.project_wins;
create policy "Leads change their project wins" on public.project_wins for all to authenticated
  using (project_id in (select public.lead_project_ids()))
  with check (project_id in (select public.lead_project_ids()) and hub_id = (select public.lead_hub_id()));

-- Recently deleted: a deleted win (or a deleted project's wins) can be brought back
alter table public.trash drop constraint if exists trash_kind_check;
alter table public.trash add constraint trash_kind_check check (kind in ('member', 'project', 'task', 'event', 'folder', 'file', 'win'));
drop trigger if exists zz_trash_delete on public.project_wins;
create trigger zz_trash_delete after delete on public.project_wins for each row execute function public.trash_capture();

create or replace function public.trash_delete(p_kind text, p_ids uuid[], p_hub uuid default null, p_by uuid default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_hub uuid; v_by uuid; v_tbl text; v_name text; v_label text; v_id uuid; n int;
begin
  if current_user = 'service_role' then v_hub := p_hub; v_by := p_by;
  else v_hub := public.current_hub_id(); v_by := auth.uid(); end if;
  if v_hub is null or coalesce(array_length(p_ids, 1), 0) = 0 then return null; end if;
  select x.t, x.n into v_tbl, v_name from (values ('member', 'members', 'name'), ('project', 'projects', 'name'), ('task', 'tasks', 'title'),
    ('event', 'events', 'title'), ('folder', 'folders', 'name'), ('file', 'files', 'name'), ('win', 'project_wins', 'title')) as x(k, t, n) where x.k = p_kind;
  if v_tbl is null then raise exception 'Unknown kind %', p_kind; end if;
  execute format('select case when count(*) > 1 and count(distinct %2$I) = 1 then min(%2$I) || '' ('' || count(*) || '' dates)'' else string_agg(%2$I, '', '' order by %2$I) end
    from public.%1$I where id = any($1) and hub_id = $2', v_tbl, v_name) into v_label using p_ids, v_hub;
  if v_label is null then return null; end if;
  v_id := public._trash_open(v_hub, v_by, p_kind, v_label);
  perform set_config('hubkeeper.trash_id', v_id::text, true);
  execute format('delete from public.%I where id = any($1) and hub_id = $2', v_tbl) using p_ids, v_hub;
  get diagnostics n = row_count;
  perform set_config('hubkeeper.trash_id', '', true);
  if n = 0 then delete from public.trash where id = v_id; return null; end if;
  return v_id;
end $$;

create or replace function public.trash_restore(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rows jsonb; v_kind text; v_main text; x jsonb; tbl text; sets text; ev jsonb := '[]'; failed text;
begin
  select t.rows, t.kind into v_rows, v_kind from public.trash t where t.id = p_id
    and (t.hub_id = public.my_hub_id() or t.deleted_by = auth.uid());
  if v_rows is null then raise exception 'That’s no longer in Recently deleted.' using errcode = 'P0002'; end if;
  v_main := case v_kind when 'member' then 'members' when 'project' then 'projects' when 'task' then 'tasks'
                        when 'event' then 'events' when 'folder' then 'folders' when 'win' then 'project_wins' else 'files' end;
  foreach tbl in array array['members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees', 'project_wins',
                             'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files'] loop
    for x in select e -> 'r' from jsonb_array_elements(v_rows) e where e ->> 't' = tbl and e ? 'r' loop
      if tbl = 'events' and x ->> 'google_event_id' is not null then
        if (x ->> 'date')::date >= current_date then
          ev := ev || jsonb_build_array(jsonb_build_object('id', x ->> 'id', 'series', x ->> 'series_id' is not null,
                                                           'meet', coalesce(x ->> 'meet_url', '') like '%meet.google.com%'));
        end if;
        x := x || '{"google_event_id": null}';
      end if;
      begin
        execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', tbl, tbl) using x;
      exception when foreign_key_violation then
        if tbl = v_main then failed := case v_kind when 'task' then 'Its project was deleted too. Bring that back first.'
          when 'file' then 'Its folder was deleted too. Bring that back first.'
          when 'win' then 'Its project was deleted too. Bring that back first.' else 'Something it belonged to was deleted too. Bring that back first.' end; end if;
      when unique_violation or check_violation then
        if tbl = v_main then failed := 'It can’t come back because something with the same details was added since.'; end if;
      end;
      if failed is not null then raise exception '%', failed using errcode = 'P0001'; end if;
    end loop;
  end loop;
  -- Put back links that were cleared, unless they've been set again since
  for x in select e from jsonb_array_elements(v_rows) e where e ? 'u' loop
    -- A restored project gets a new, empty folder straight away; its original folder takes that place again
    if x ->> 't' = 'folders' and x -> 'u' ? 'project_id' then
      delete from public.folders f where f.project_id = (x -> 'u' ->> 'project_id')::uuid and f.id <> (x ->> 'id')::uuid
        and not exists (select 1 from public.files where folder_id = f.id);
    end if;
    select string_agg(format('%1$I = coalesce(t.%1$I, r.%1$I)', k), ', ') into sets from jsonb_object_keys(x -> 'u') k;
    begin
      execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2', x ->> 't', sets, x ->> 't')
        using x -> 'u', (x ->> 'id')::uuid;
    exception when unique_violation then null; -- taken by something newer: leave that as it is
    end;
  end loop;
  delete from public.trash where id = p_id;
  return jsonb_build_object('kind', v_kind, 'google', ev);
end $$;

-- Backups include wins
create or replace function public.backup_dump() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text; v jsonb; out jsonb := jsonb_build_object('version', 1, 'made_at', now());
begin
  foreach t in array array['hubs', 'admins', 'members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees', 'project_wins',
                           'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files',
                           'conversations', 'conversation_reads', 'messages', 'trash'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', t) into v;
    out := out || jsonb_build_object(t, v);
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
    'email_confirmed_at', u.email_confirmed_at, 'app', u.raw_app_meta_data, 'user', u.raw_user_meta_data)), '[]')
    into v from auth.users u;
  return out || jsonb_build_object('accounts', v);
end $$;

create or replace function public.restore_hub(p_hub uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tbl text; x jsonb; n int; added int; res jsonb := '{}'; skipped int := 0; mine boolean;
begin
  foreach tbl in array array['hubs', 'members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees', 'project_wins',
                             'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files',
                             'conversations', 'conversation_reads', 'messages'] loop
    added := 0;
    for x in select e from jsonb_array_elements(coalesce(p_data -> tbl, '[]')) e loop
      mine := case tbl when 'hubs' then x ->> 'id' = p_hub::text
                       when 'conversations' then p_hub::text in (x ->> 'hub_a', x ->> 'hub_b')
                       when 'messages' then exists (select 1 from public.conversations c where c.id = (x ->> 'conversation_id')::uuid and p_hub in (c.hub_a, c.hub_b))
                       else x ->> 'hub_id' = p_hub::text end;
      if not mine then continue; end if;
      if tbl = 'events' then x := x || '{"google_event_id": null}'; end if;
      -- A project brought back gets a new, empty folder straight away; its original folder takes that place
      if tbl = 'folders' and x ->> 'project_id' is not null and not exists (select 1 from public.folders where id = (x ->> 'id')::uuid) then
        delete from public.folders f where f.project_id = (x ->> 'project_id')::uuid and f.id <> (x ->> 'id')::uuid
          and not exists (select 1 from public.files where folder_id = f.id);
      end if;
      begin
        execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing', tbl, tbl) using x;
        get diagnostics n = row_count; added := added + n;
      exception when others then skipped := skipped + 1;
      end;
    end loop;
    if added > 0 then res := res || jsonb_build_object(tbl, added); end if;
  end loop;
  return jsonb_build_object('added', res, 'skipped', skipped);
end $$;

notify pgrst, 'reload schema';
