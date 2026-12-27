-- Finances: a hub's income and expenses (bookkeeping), for a profit and loss statement, filing with a
-- fiscal sponsor and tax returns.
--
-- Only the hub's own account (the main hub login) can see or change these. Project leads can't, other
-- hubs can't, and global admins can't: there are no policies for them. They're kept in the nightly
-- backup with everything else; an admin restoring a hub's backup puts missing rows back without seeing them.
--
-- A receipt (photo or PDF) can be attached to an entry. It's stored in the private file storage under
-- the hub's id; only the files function sets the receipt columns, after checking who's asking.

create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null default public.my_hub_id() references public.hubs (id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),               -- income or expense
  date date not null default current_date,
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000000),
  category text not null check (length(trim(category)) between 1 and 80),
  description text not null check (length(trim(description)) between 1 and 300),
  party text not null default '' check (length(party) <= 200),     -- who paid the hub, or who the hub paid
  reference text not null default '' check (length(reference) <= 100), -- invoice, cheque or transfer number
  project_id uuid,
  notes text not null default '' check (length(notes) <= 3000),
  receipt_key text,
  receipt_name text check (length(receipt_name) <= 255),
  receipt_size bigint,
  receipt_type text check (length(receipt_type) <= 200),
  receipt_ok boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, hub_id),
  foreign key (project_id, hub_id) references public.projects (id, hub_id) on delete set null (project_id)
);
create index if not exists money_entries_hub on public.money_entries (hub_id, date);
alter table public.money_entries enable row level security;
grant select, insert, update, delete on public.money_entries to authenticated;
grant select, insert, update, delete on public.money_entries to service_role;
drop policy if exists "Own hub only" on public.money_entries;
create policy "Own hub only" on public.money_entries for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));

-- Receipts are set only by the files function (it checks the file and who's asking), never by a
-- signed-in person directly. The database's own restore functions, which run as their owner, can put one back.
create or replace function public.money_receipt_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and (
     (tg_op = 'INSERT' and (new.receipt_key is not null or new.receipt_name is not null or new.receipt_size is not null or new.receipt_ok))
     or (tg_op = 'UPDATE' and (new.receipt_key is distinct from old.receipt_key or new.receipt_name is distinct from old.receipt_name
                               or new.receipt_size is distinct from old.receipt_size or new.receipt_type is distinct from old.receipt_type
                               or new.receipt_ok is distinct from old.receipt_ok))) then
    raise exception 'Receipts are attached through file storage.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists money_receipt_guard on public.money_entries;
create trigger money_receipt_guard before insert or update on public.money_entries for each row execute function public.money_receipt_guard();

-- Each hub's settings: currency, when its financial year starts, an opening balance, its categories
create table if not exists public.finance_settings (
  hub_id uuid primary key default public.my_hub_id() references public.hubs (id) on delete cascade,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  year_start int not null default 1 check (year_start between 1 and 12),
  opening_balance numeric(14, 2) check (abs(opening_balance) < 1000000000000),
  opening_date date,
  categories jsonb check (categories is null or (jsonb_typeof(categories) = 'object' and length(categories::text) <= 6000)),
  updated_at timestamptz not null default now()
);
alter table public.finance_settings enable row level security;
grant select, insert, update, delete on public.finance_settings to authenticated;
grant select, insert, update, delete on public.finance_settings to service_role;
drop policy if exists "Own hub only" on public.finance_settings;
create policy "Own hub only" on public.finance_settings for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));

-- Recently deleted: a deleted entry can be brought back for 30 days, with its receipt
alter table public.trash drop constraint if exists trash_kind_check;
alter table public.trash add constraint trash_kind_check check (kind in ('member', 'project', 'task', 'event', 'folder', 'file', 'win', 'money'));
drop trigger if exists zz_trash_delete on public.money_entries;
create trigger zz_trash_delete after delete on public.money_entries for each row execute function public.trash_capture();
-- A deleted project clears its link on entries; bringing the project back puts the link back
drop trigger if exists zz_trash_update on public.money_entries;
create trigger zz_trash_update after update on public.money_entries for each row execute function public.trash_capture();

create or replace function public.trash_delete(p_kind text, p_ids uuid[], p_hub uuid default null, p_by uuid default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_hub uuid; v_by uuid; v_tbl text; v_name text; v_label text; v_id uuid; n int;
begin
  if current_user = 'service_role' then v_hub := p_hub; v_by := p_by;
  else v_hub := public.current_hub_id(); v_by := auth.uid(); end if;
  if v_hub is null or coalesce(array_length(p_ids, 1), 0) = 0 then return null; end if;
  select x.t, x.n into v_tbl, v_name from (values ('member', 'members', 'name'), ('project', 'projects', 'name'), ('task', 'tasks', 'title'),
    ('event', 'events', 'title'), ('folder', 'folders', 'name'), ('file', 'files', 'name'), ('win', 'project_wins', 'title'),
    ('money', 'money_entries', 'description')) as x(k, t, n) where x.k = p_kind;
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
                        when 'event' then 'events' when 'folder' then 'folders' when 'win' then 'project_wins'
                        when 'money' then 'money_entries' else 'files' end;
  foreach tbl in array array['members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees', 'project_wins',
                             'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files', 'money_entries'] loop
    for x in select e -> 'r' from jsonb_array_elements(v_rows) e where e ->> 't' = tbl and e ? 'r' loop
      if tbl = 'events' and x ->> 'google_event_id' is not null then
        if (x ->> 'date')::date >= current_date then
          ev := ev || jsonb_build_array(jsonb_build_object('id', x ->> 'id', 'series', x ->> 'series_id' is not null,
                                                           'meet', coalesce(x ->> 'meet_url', '') like '%meet.google.com%'));
        end if;
        x := x || '{"google_event_id": null}';
      end if;
      -- An entry whose project is gone comes back without the link
      if tbl = 'money_entries' and x ->> 'project_id' is not null and not exists (select 1 from public.projects where id = (x ->> 'project_id')::uuid) then
        x := x || '{"project_id": null}';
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
    exception when unique_violation or foreign_key_violation then null; -- taken by something newer, or gone: leave that as it is
    end;
  end loop;
  delete from public.trash where id = p_id;
  return jsonb_build_object('kind', v_kind, 'google', ev);
end $$;

-- Stored receipts of entries deleted for good go to storage clean-up, like files
create or replace function public.trash_forget(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.trash t where t.id = p_id and (t.hub_id = public.my_hub_id() or t.deleted_by = auth.uid())) then
    raise exception 'That’s no longer in Recently deleted.' using errcode = 'P0002';
  end if;
  insert into public.storage_purge (storage_key)
    select distinct k from (
      select e -> 'r' ->> 'storage_key' k from public.trash t, jsonb_array_elements(t.rows) e where t.id = p_id and e ->> 't' = 'files'
      union select e -> 'r' ->> 'receipt_key' from public.trash t, jsonb_array_elements(t.rows) e where t.id = p_id and e ->> 't' = 'money_entries') s
    where k is not null
      and not exists (select 1 from public.files f where f.storage_key = s.k)
      and not exists (select 1 from public.money_entries m where m.receipt_key = s.k)
    on conflict do nothing;
  delete from public.trash where id = p_id;
end $$;

create or replace function public.purge_trash() returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.storage_purge (storage_key)
    select distinct k from (
      select e -> 'r' ->> 'storage_key' k from public.trash t, jsonb_array_elements(t.rows) e where t.deleted_at < now() - interval '30 days' and e ->> 't' = 'files'
      union select e -> 'r' ->> 'receipt_key' from public.trash t, jsonb_array_elements(t.rows) e where t.deleted_at < now() - interval '30 days' and e ->> 't' = 'money_entries') s
    where k is not null
      and not exists (select 1 from public.files f where f.storage_key = s.k)
      and not exists (select 1 from public.money_entries m where m.receipt_key = s.k)
    on conflict do nothing;
  delete from public.trash where deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.purge_trash() from public, anon, authenticated;

-- Backups include finances
create or replace function public.backup_dump() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t text; v jsonb; out jsonb := jsonb_build_object('version', 1, 'made_at', now());
begin
  foreach t in array array['hubs', 'admins', 'members', 'projects', 'project_team', 'project_history', 'tasks', 'task_assignees', 'project_wins',
                           'folders', 'files', 'events', 'event_people', 'event_hubs', 'event_files',
                           'conversations', 'conversation_reads', 'messages', 'trash', 'money_entries', 'finance_settings'] loop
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
                             'conversations', 'conversation_reads', 'messages', 'finance_settings', 'money_entries'] loop
    added := 0;
    for x in select e from jsonb_array_elements(coalesce(p_data -> tbl, '[]')) e loop
      mine := case tbl when 'hubs' then x ->> 'id' = p_hub::text
                       when 'conversations' then p_hub::text in (x ->> 'hub_a', x ->> 'hub_b')
                       when 'messages' then exists (select 1 from public.conversations c where c.id = (x ->> 'conversation_id')::uuid and p_hub in (c.hub_a, c.hub_b))
                       else x ->> 'hub_id' = p_hub::text end;
      if not mine then continue; end if;
      if tbl = 'events' then x := x || '{"google_event_id": null}'; end if;
      if tbl = 'money_entries' and x ->> 'project_id' is not null and not exists (select 1 from public.projects where id = (x ->> 'project_id')::uuid) then
        x := x || '{"project_id": null}';
      end if;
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
