-- Project budgets, the quarterly Finances email, and a health check for uptime monitoring.
-- Safe to run more than once.

-- Budgets live with the other finance settings, so only the hub's main login can read or change them
-- (never project leads or global admins). {"<project id>": 2000, ...}, in the hub's finance currency.
alter table public.finance_settings add column if not exists budgets jsonb not null default '{}';
alter table public.finance_settings drop constraint if exists finance_settings_budgets_check;
alter table public.finance_settings add constraint finance_settings_budgets_check
  check (jsonb_typeof(budgets) = 'object' and length(budgets::text) <= 40000);

-- At the start of each quarter of the hub's financial year, a short email to the hub's login address:
-- the last quarter's totals and expenses missing a receipt. quarter_sent stops it going out twice.
alter table public.finance_settings add column if not exists quarter_email boolean not null default true;
alter table public.finance_settings add column if not exists quarter_sent text;

-- For an uptime monitor: answers "ok" only when the database itself responds, and reveals nothing else.
-- The monitor calls https://<project>.supabase.co/rest/v1/rpc/health?apikey=<the publishable key>;
-- the apikey parameter is there only because the key arrives as one, and is ignored.
drop function if exists public.health();
create or replace function public.health(apikey text default null) returns text
language sql stable security definer set search_path = '' as $$
  select case when (select count(*) from public.hubs) >= 0 then 'ok' end
$$;
revoke execute on function public.health(text) from public;
grant execute on function public.health(text) to anon, authenticated;
