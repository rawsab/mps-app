-- The "Stack" load mode (decision 0071, Matt's 2026-12-03 list): a machine's pin number.
-- A new enum value can't be used in the transaction that adds it, so the rules that use it follow
-- in migration 00062.
alter type public.load_mode add value if not exists 'stack' before 'not_applicable';
