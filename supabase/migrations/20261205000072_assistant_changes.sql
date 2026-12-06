-- Changes made through Ask Arnold (decision 0096). The model only proposes; the coach presses a button
-- in the app, which calls confirm_assistant_time_off. That saves the time off exactly as the Meetings
-- page does and records who saved what and when, in one step. A coach reads their own rows, an
-- administrator reads all. Browsers never write the table directly.

create table public.assistant_changes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('time_off')),
  -- The saved time off. No foreign key: the coach can delete it later and this record stays.
  exception_id uuid not null unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

alter table public.assistant_changes enable row level security;
revoke all on public.assistant_changes from public, anon, authenticated;
grant select on public.assistant_changes to authenticated;

create policy assistant_changes_read on public.assistant_changes
  for select to authenticated
  using ((select private.is_staff()) and (coach_id = (select auth.uid()) or (select private.is_admin())));

create index assistant_changes_coach_idx on public.assistant_changes (coach_id, created_at desc);

-- The id is chosen by the browser, so pressing the button twice saves once.
create or replace function public.confirm_assistant_time_off(p_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_note text default '')
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  saved jsonb;
begin
  if me is null or not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  -- Same function the Meetings page uses: it checks the range and returns the meetings inside it.
  saved := public.save_availability_exception(p_id, 'time_off', p_starts_at, p_ends_at, false, coalesce(p_note, ''));
  insert into public.assistant_changes (coach_id, kind, exception_id, starts_at, ends_at, note)
  values (me, 'time_off', p_id, p_starts_at, p_ends_at, coalesce(btrim(p_note), ''))
  on conflict (exception_id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at, note = excluded.note
    where public.assistant_changes.coach_id = me;
  return saved;
end;
$$;

revoke all on function public.confirm_assistant_time_off(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.confirm_assistant_time_off(uuid, timestamptz, timestamptz, text) to authenticated;
