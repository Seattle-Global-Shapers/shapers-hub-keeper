-- Money raised in project wins → income in Finances, with the hub's main login confirming each one.
-- An income entry added from a win remembers the win (win_id), so the win stops being suggested.
-- Wins the hub marks "Not hub income" (money raised for a partner, say) are listed in dismissed_wins.
-- Both stay visible only to the hub's main login, like the rest of Finances.
-- Safe to run more than once.

alter table public.money_entries add column if not exists win_id uuid;
create index if not exists money_entries_win on public.money_entries (hub_id, win_id) where win_id is not null;

alter table public.finance_settings add column if not exists dismissed_wins jsonb not null default '[]';
alter table public.finance_settings drop constraint if exists finance_settings_dismissed_wins_check;
alter table public.finance_settings add constraint finance_settings_dismissed_wins_check
  check (jsonb_typeof(dismissed_wins) = 'array' and jsonb_array_length(dismissed_wins) <= 5000);
