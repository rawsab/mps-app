-- Repeating meetings are generated 365 days ahead instead of 84 (decision 0071, Matt's 2026-12-03 list),
-- so a pattern with no end date no longer looks as if it stops after 12 weeks. The hourly top-up and
-- every pattern save use this. Billing charges only completed, no-show and late-cancelled meetings
-- (migration 00051), and every upcoming list reads a bounded window, so generating further ahead
-- changes neither.
create or replace function private.pt_horizon_days()
returns integer language sql immutable set search_path = ''
as $$ select 365 $$;

-- Fill the new window now rather than at the next hourly top-up.
select private.top_up_meetings();
