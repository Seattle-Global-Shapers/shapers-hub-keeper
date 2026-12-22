-- Replies from guests who aren't members or hubs (the "Other guests" emails on an event),
-- copied from Google Calendar by the `google` function: { "speaker@example.org": "yes", ... }
alter table public.events add column extra_responses jsonb not null default '{}';
