-- Tasks can have several assignees, or none (a general task for the project).
-- tasks.owner_id stays, set to the first assignee, so older versions of the app keep working.
-- Safe to run more than once.

do $$ begin
  alter table public.tasks add constraint tasks_id_hub_id_key unique (id, hub_id);
exception when duplicate_table or duplicate_object then null; end $$;

create table if not exists public.task_assignees (
  task_id uuid not null,
  member_id uuid not null,
  hub_id uuid not null default public.current_hub_id(),
  created_at timestamptz not null default now(),
  primary key (task_id, member_id),
  constraint task_assignees_task_fkey foreign key (task_id, hub_id) references public.tasks (id, hub_id) on delete cascade,
  constraint task_assignees_member_fkey foreign key (member_id, hub_id) references public.members (id, hub_id) on delete cascade
);
create index if not exists task_assignees_member on public.task_assignees (member_id);
alter table public.task_assignees enable row level security;
grant select, insert, delete on public.task_assignees to authenticated;
grant select, insert, update, delete on public.task_assignees to service_role;

drop policy if exists "Own hub only" on public.task_assignees;
create policy "Own hub only" on public.task_assignees for all to authenticated
  using (hub_id = (select public.my_hub_id())) with check (hub_id = (select public.my_hub_id()));
-- Project leads: see everyone's; change only the tasks on projects they lead
drop policy if exists "Leads see task assignees" on public.task_assignees;
create policy "Leads see task assignees" on public.task_assignees for select to authenticated
  using (hub_id = (select public.lead_hub_id()));
drop policy if exists "Leads change their task assignees" on public.task_assignees;
create policy "Leads change their task assignees" on public.task_assignees for all to authenticated
  using (task_id in (select t.id from public.tasks t where t.project_id in (select public.lead_project_ids())))
  with check (hub_id = (select public.lead_hub_id()) and task_id in (select t.id from public.tasks t where t.project_id in (select public.lead_project_ids())));

-- Today's single assignees carry over
insert into public.task_assignees (task_id, member_id, hub_id)
select id, owner_id, hub_id from public.tasks where owner_id is not null
on conflict do nothing;
