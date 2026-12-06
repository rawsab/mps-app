-- "?" for reps or weight (decision 0098, Matt's 2026-12-05 answer): the coach leaves the number for the
-- client to find on the day. It is a distinct value, never null and never zero. A new enum value can't be
-- used in the transaction that adds it, so the rules that use it follow in migration 00074.
alter type public.effort_kind add value if not exists 'to_find';
alter type public.load_mode add value if not exists 'to_find' before 'not_applicable';
