-- Recently deleted (undo for 30 days) and nightly backups.
--
-- Deleting a member, project, task, event, folder or file goes through trash_delete(). It keeps a
-- copy of every row that goes with it (attendance, task assignees, files in a folder…) and of the
-- links that were cleared (a deleted member was leading a project…), so trash_restore() can put
-- everything back as it was. Copies are kept for 30 days, then purge_trash() removes them, and the
-- stored files they held are deleted from storage by the files function's nightly run.

/* ---------- Recently deleted ---------- */
create table public.trash (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references public.hubs(id) on delete cascade,
  kind text not null check (kind in ('member', 'project', 'task', 'event', 'folder', 'file')),
  label text not null,
  rows jsonb not null default '[]',
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);
create index trash_hub_idx on public.trash (hub_id, deleted_at desc);
alter table public.trash enable row level security;
-- Hub leadership sees everything deleted in its hub; a project lead sees what they deleted themselves
create policy "Hub sees its recently deleted" on public.trash for select to authenticated
  using (hub_id = (select public.my_hub_id()) or deleted_by = (select auth.uid()));
grant select on public.trash to authenticated;
grant select, insert, update, delete on public.trash to service_role;

-- Stored files to remove from R2 once their 30 days are up (the files function empties this)
create table public.storage_purge (storage_key text primary key, added_at timestamptz not null default now());
alter table public.storage_purge enable row level security;
grant select, insert, delete on public.storage_purge to service_role;

create function public._trash_open(p_hub uuid, p_by uuid, p_kind text, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' and (p_hub is distinct from public.current_hub_id() or p_by is distinct from auth.uid()) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  insert into public.trash (hub_id, deleted_by, kind, label) values (p_hub, p_by, p_kind, left(p_label, 300)) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public._trash_open(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public._trash_open(uuid, uuid, text, text) to authenticated, service_role;

-- Records each row removed (and each link cleared) while trash_delete() is running
create function public.trash_capture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text := current_setting('hubkeeper.trash_id', true); d jsonb;
begin
  if coalesce(v, '') = '' then return null; end if;
  if tg_op = 'DELETE' then
    update public.trash set rows = rows || jsonb_build_array(jsonb_build_object('t', tg_table_name, 'r', to_jsonb(old))) where id = v::uuid and hub_id = (to_jsonb(old) ->> 'hub_id')::uuid;
  else
    select jsonb_object_agg(o.key, o.value) into d from jsonb_each(to_jsonb(old)) o
      where o.value <> 'null'::jsonb and to_jsonb(new) -> o.key = 'null'::jsonb;
    if d is not null then
      update public.trash set rows = rows || jsonb_build_array(jsonb_build_object('t', tg_table_name, 'id', to_jsonb(old) -> 'id', 'u', d)) where id = v::uuid and hub_id = (to_jsonb(old) ->> 'hub_id')::uuid;
    end if;
  end if;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees',
                           'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files'] loop
    execute format('create trigger zz_trash_delete after delete on public.%I for each row execute function public.trash_capture()', t);
  end loop;
  -- Links that are cleared (set to empty) when what they point to is deleted
  foreach t in array array['projects', 'tasks', 'events', 'folders'] loop
    execute format('create trigger zz_trash_update after update on public.%I for each row execute function public.trash_capture()', t);
  end loop;
end $$;

-- Delete something and keep a copy for 30 days. Runs with the caller's own permissions, so it can
-- delete only what they could delete anyway. Returns the copy's id (for Undo), or null if nothing
-- was deleted. The files function, which checks the caller itself, passes the hub and person.
create function public.trash_delete(p_kind text, p_ids uuid[], p_hub uuid default null, p_by uuid default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_hub uuid; v_by uuid; v_tbl text; v_name text; v_label text; v_id uuid; n int;
begin
  if current_user = 'service_role' then v_hub := p_hub; v_by := p_by;
  else v_hub := public.current_hub_id(); v_by := auth.uid(); end if;
  if v_hub is null or coalesce(array_length(p_ids, 1), 0) = 0 then return null; end if;
  select x.t, x.n into v_tbl, v_name from (values ('member', 'members', 'name'), ('project', 'projects', 'name'), ('task', 'tasks', 'title'),
    ('event', 'events', 'title'), ('folder', 'folders', 'name'), ('file', 'files', 'name')) as x(k, t, n) where x.k = p_kind;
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
grant execute on function public.trash_delete(text, uuid[], uuid, uuid) to authenticated, service_role;

-- Put a deleted item back, with everything that went with it. Only the hub it was deleted from, or
-- the person who deleted it, can (every copied row is from that hub, checked as it was recorded). Events come back without their Google Calendar link (Google was told they were
-- cancelled); the app sends upcoming one-off events to Google again, listed under "google".
create function public.trash_restore(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rows jsonb; v_kind text; v_main text; x jsonb; tbl text; sets text; ev jsonb := '[]'; failed text;
begin
  select t.rows, t.kind into v_rows, v_kind from public.trash t where t.id = p_id
    and (t.hub_id = public.my_hub_id() or t.deleted_by = auth.uid());
  if v_rows is null then raise exception 'That’s no longer in Recently deleted.' using errcode = 'P0002'; end if;
  v_main := case v_kind when 'member' then 'members' when 'project' then 'projects' when 'task' then 'tasks'
                        when 'event' then 'events' when 'folder' then 'folders' else 'files' end;
  foreach tbl in array array['members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees',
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
          when 'file' then 'Its folder was deleted too. Bring that back first.' else 'Something it belonged to was deleted too. Bring that back first.' end; end if;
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
revoke execute on function public.trash_restore(uuid) from public, anon;
grant execute on function public.trash_restore(uuid) to authenticated;

-- "Delete for good" from Recently deleted, before the 30 days are up
create function public.trash_forget(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.trash t where t.id = p_id and (t.hub_id = public.my_hub_id() or t.deleted_by = auth.uid())) then
    raise exception 'That’s no longer in Recently deleted.' using errcode = 'P0002';
  end if;
  insert into public.storage_purge (storage_key)
    select distinct e -> 'r' ->> 'storage_key' from public.trash t, jsonb_array_elements(t.rows) e
    where t.id = p_id and e ->> 't' = 'files' and e -> 'r' ->> 'storage_key' is not null
      and not exists (select 1 from public.files f where f.storage_key = e -> 'r' ->> 'storage_key')
    on conflict do nothing;
  delete from public.trash where id = p_id;
end $$;
revoke execute on function public.trash_forget(uuid) from public, anon;
grant execute on function public.trash_forget(uuid) to authenticated;

-- After 30 days, copies are removed for good, and their stored files are queued for deletion
-- (unless a file has been brought back some other way and still uses it).
create function public.purge_trash() returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.storage_purge (storage_key)
    select distinct e -> 'r' ->> 'storage_key' from public.trash t, jsonb_array_elements(t.rows) e
    where t.deleted_at < now() - interval '30 days' and e ->> 't' = 'files' and e -> 'r' ->> 'storage_key' is not null
      and not exists (select 1 from public.files f where f.storage_key = e -> 'r' ->> 'storage_key')
    on conflict do nothing;
  delete from public.trash where deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.purge_trash() from public, anon, authenticated;

/* ---------- Nightly backups ----------
   Every night the files function copies the whole database into the private R2 bucket
   (backups/…json.gz) and records it here. Global admins see when the last one ran, not what's in it. */
create table public.backups (
  key text primary key,
  made_at timestamptz not null default now(),
  size bigint not null,
  counts jsonb not null default '{}'
);
alter table public.backups enable row level security;
create policy "Admins see backups" on public.backups for select to authenticated using ((select public.is_admin()));
grant select on public.backups to authenticated;
grant select, insert, update, delete on public.backups to service_role;

-- Everything, as one document: every table, plus the accounts (no passwords: after a full restore,
-- people reset theirs or use Google). Google connections are left out on purpose, so a copied backup
-- can't be used to send email as a hub; after a full restore, hubs reconnect Google.
create function public.backup_dump() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text; v jsonb; out jsonb := jsonb_build_object('version', 1, 'made_at', now());
begin
  foreach t in array array['hubs', 'admins', 'members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees',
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
revoke execute on function public.backup_dump() from public, anon, authenticated;
grant execute on function public.backup_dump() to service_role;

-- Bring back one hub's records from a backup, adding only what's missing (nothing is overwritten).
-- The files function reads the backup and passes that hub's rows; a global admin asks for it.
create function public.restore_hub(p_hub uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare tbl text; x jsonb; n int; added int; res jsonb := '{}'; skipped int := 0; mine boolean;
begin
  foreach tbl in array array['hubs', 'members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees',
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
revoke execute on function public.restore_hub(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.restore_hub(uuid, jsonb) to service_role;

-- Each night: empty Recently deleted of anything over 30 days old, then ask the files function to
-- delete those stored files and make the backup. Uses the same Vault entries as the task reminders.
create function public.nightly() returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  perform public.purge_trash();
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'hubkeeper_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'hubkeeper_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := regexp_replace(v_url, '/google/?$', '/files'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hubkeeper-cron', v_secret),
    body := '{"action": "nightly"}'::jsonb,
    timeout_milliseconds := 120000
  );
end $$;
revoke execute on function public.nightly() from public, anon, authenticated;

select cron.schedule('hubkeeper-nightly', '40 2 * * *', $$select public.nightly()$$);
