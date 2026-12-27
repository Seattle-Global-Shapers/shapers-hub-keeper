-- Project leads can add wins for 30 days after their project is completed.
--
-- A lead's sign-in now lasts while they lead an active project, or for 30 days after one is completed.
-- After completion they can only add, change and delete that project's wins: tasks, meetings, the team
-- and files stay as they were (lead_project_ids still lists active projects only).

-- When a project was last marked Completed (null if it isn't completed)
create or replace function public.completed_on(p_project uuid) returns date
language sql stable security definer set search_path = '' as $$
  select max(h.changed_on) from public.project_history h
  join public.projects p on p.id = h.project_id and p.status = 'Completed'
  where h.project_id = p_project and h.to_status = 'Completed'
$$;
revoke execute on function public.completed_on(uuid) from public, anon;
grant execute on function public.completed_on(uuid) to authenticated;

-- Active, or completed in the last 30 days
create or replace function public.lead_member() returns table (member_id uuid, hub_id uuid)
language sql stable security definer set search_path = '' as $$
  select m.id, m.hub_id
  from public.members m
  join public.projects p on p.lead_id = m.id and p.hub_id = m.hub_id
    and (p.status <> 'Completed' or coalesce(public.completed_on(p.id), current_date) >= current_date - 30)
  join public.hubs h on h.id = m.hub_id and h.status = 'approved'
  where coalesce(auth.jwt() ->> 'email', '') <> ''
    and lower(trim(m.email)) = lower(auth.jwt() ->> 'email')
    and not exists (select 1 from public.hubs x where x.user_id = auth.uid())
  order by (p.status <> 'Completed') desc, p.created_at desc
  limit 1
$$;

-- The projects whose wins the signed-in lead can add to
create or replace function public.lead_win_project_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p, public.lead_member() l
  where p.lead_id = l.member_id and p.hub_id = l.hub_id
    and (p.status <> 'Completed' or coalesce(public.completed_on(p.id), current_date) >= current_date - 30)
$$;
revoke execute on function public.lead_win_project_ids() from public, anon;
grant execute on function public.lead_win_project_ids() to authenticated;

create or replace function public.lead_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hub_id', l.hub_id, 'member_id', l.member_id,
    'projects', coalesce((select jsonb_agg(x) from public.lead_project_ids() x), '[]'::jsonb),
    'win_projects', coalesce((select jsonb_agg(x) from public.lead_win_project_ids() x), '[]'::jsonb))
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

drop policy if exists "Leads change their project wins" on public.project_wins;
create policy "Leads change their project wins" on public.project_wins for all to authenticated
  using (project_id in (select public.lead_win_project_ids()))
  with check (project_id in (select public.lead_win_project_ids()) and hub_id = (select public.lead_hub_id()));

notify pgrst, 'reload schema';
