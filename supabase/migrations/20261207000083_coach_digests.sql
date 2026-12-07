-- Daily digest on the Clients page (decision 0109). One saved paragraph per coach per local day, written
-- by the assistant Edge Function with the coach's own token. Browsers may read their own rows; the only
-- write path is save_coach_digest, which keeps the first copy of a day and returns it.

create table public.coach_digests (
  coach_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  primary key (coach_id, day)
);

alter table public.coach_digests enable row level security;
revoke all on public.coach_digests from public, anon, authenticated;
grant select on public.coach_digests to authenticated;

create policy coach_digests_own on public.coach_digests
  for select to authenticated
  using (coach_id = (select auth.uid()) and (select private.is_staff()));

-- Two tabs can race to write the same day: the first copy stays and both callers get it back.
create or replace function public.save_coach_digest(p_day date, p_body text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  -- The coach's local day can be one day either side of the UTC day.
  if p_day not between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date + 1 then
    raise exception 'day out of range' using errcode = '22023';
  end if;
  insert into public.coach_digests (coach_id, day, body) values (me, p_day, p_body)
  on conflict (coach_id, day) do nothing;
  return (select d.body from public.coach_digests d where d.coach_id = me and d.day = p_day);
end;
$$;

revoke all on function public.save_coach_digest(date, text) from public, anon, authenticated;
grant execute on function public.save_coach_digest(date, text) to authenticated;
