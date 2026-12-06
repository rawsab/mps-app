-- Daily question limit for the coach assistant (decision 0094). One row per staff member per UTC
-- day. Browsers may read their own row; the counter only moves through take_assistant_question,
-- which the assistant Edge Function calls with the coach's own token.

create table public.assistant_usage (
  coach_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  questions integer not null default 0 check (questions >= 0),
  primary key (coach_id, day)
);

alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from public, anon, authenticated;
grant select on public.assistant_usage to authenticated;

create policy assistant_usage_own on public.assistant_usage
  for select to authenticated
  using (coach_id = (select auth.uid()) and (select private.is_staff()));

-- Counts one question if today's limit allows it. The limit is fixed here, so a browser cannot raise it.
create or replace function public.take_assistant_question()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  today date := (now() at time zone 'utc')::date;
  daily_limit constant integer := 100;
  used integer;
begin
  if me is null or not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  insert into public.assistant_usage as u (coach_id, day, questions) values (me, today, 1)
  on conflict (coach_id, day) do update set questions = u.questions + 1 where u.questions < daily_limit
  returning u.questions into used;
  if used is null then
    return jsonb_build_object('allowed', false, 'used', daily_limit, 'limit', daily_limit);
  end if;
  return jsonb_build_object('allowed', true, 'used', used, 'limit', daily_limit);
end;
$$;

revoke all on function public.take_assistant_question() from public, anon, authenticated;
grant execute on function public.take_assistant_question() to authenticated;
