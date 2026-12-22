-- Google Calendar and Gmail, through each hub's own Google account.
--
-- A hub connects its Google account once (Account page). The connection's long-lived key (the
-- refresh token) is kept in google_links, which no signed-in account can read: only the
-- server-side `google` function (supabase/functions/google) uses it, to put events in the hub's
-- Google Calendar with a Meet link, read guests' replies, and send emails from the hub's Gmail.

create table public.google_links (
  hub_id uuid primary key references public.hubs (id) on delete cascade,
  google_email text not null,
  refresh_token text not null,
  -- Event times are written in this time zone (taken from the browser that connected)
  timezone text not null default 'UTC',
  connected_at timestamptz not null default now()
);
alter table public.google_links enable row level security;
-- No policies and no grants: signed-in accounts can't see or change this table at all.
revoke all on public.google_links from public, anon, authenticated;

-- What the app shows: which Google account is connected, if any (written by the function only)
alter table public.hubs add column google_email text;

-- So a task's reminder goes out once for each due date, and again if the due date changes
alter table public.tasks add column reminder_sent_for date;

-- The function works on the hub's behalf with the server key, after checking who is asking.
-- Projects can be created without automatic grants, so spell out what it needs.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

/* ---------- Daily task reminders ----------
   Every morning, ask the function to email anyone whose task is due in 2 days. The function's
   address and a shared password are read from the Vault, so nothing secret is in this file.
   Set them once in the SQL editor (see the README):
     select vault.create_secret('https://<project>.supabase.co/functions/v1/google', 'hubkeeper_function_url');
     select vault.create_secret('<a long random password>', 'hubkeeper_cron_secret');
   Until both exist, the job does nothing. */
create extension if not exists pg_net with schema extensions;

create function public.send_task_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'hubkeeper_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'hubkeeper_cron_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hubkeeper-cron', v_secret),
    body := '{"action": "reminders"}'::jsonb,
    timeout_milliseconds := 60000
  );
end $$;
revoke execute on function public.send_task_reminders() from public, anon, authenticated;

select cron.schedule('hubkeeper-task-reminders', '0 15 * * *', $$select public.send_task_reminders()$$);
