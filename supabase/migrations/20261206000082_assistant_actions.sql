-- Changes confirmed in the Ask Arnold chat (decision 0106). The model only proposes. When the coach presses a
-- button, the browser reserves the change here first, then runs the same app function the normal screen runs
-- (as the coach, so row-level security and every check in that function still apply), then marks it saved or
-- failed. Reserving first gives one place for the daily limit and makes a double press run once. A coach
-- reads their own rows, an administrator reads all. Browsers never write the table directly.

alter table public.assistant_changes drop constraint assistant_changes_kind_check;
alter table public.assistant_changes add constraint assistant_changes_kind_check check (kind in (
  'time_off', 'meeting_note', 'attendance', 'mark_read', 'meeting_add', 'meeting_reschedule', 'meeting_cancel',
  'request_response', 'duplicate_program', 'assign_template', 'set_current_program', 'draft_edit', 'payment'));

-- Time off keeps its own columns; other kinds describe themselves in `summary` and `detail`.
alter table public.assistant_changes alter column exception_id drop not null;
alter table public.assistant_changes alter column starts_at drop not null;
alter table public.assistant_changes alter column ends_at drop not null;
alter table public.assistant_changes add constraint assistant_changes_time_off_shape
  check (kind <> 'time_off' or (exception_id is not null and starts_at is not null and ends_at is not null));
alter table public.assistant_changes add column summary text not null default '' check (char_length(summary) <= 500);
-- Ids and values only (no message text, no client-written text).
alter table public.assistant_changes add column detail jsonb not null default '{}' check (pg_column_size(detail) <= 4000);
alter table public.assistant_changes add column outcome text not null default 'saved' check (outcome in ('started', 'saved', 'failed'));

-- At most this many changes a day per coach, counting from midnight UTC like the question limit.
create or replace function public.reserve_assistant_change(p_id uuid, p_kind text, p_summary text, p_detail jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  daily_limit constant integer := 50;
  used integer;
  reserved uuid;
begin
  if me is null or not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if p_kind is null or p_kind = 'time_off' then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  select count(*) into used from public.assistant_changes
  where coach_id = me and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc' and outcome <> 'failed';
  if used >= daily_limit then
    raise exception 'You have reached today''s limit of % changes made through Arnold. Make this one on the normal screen.', daily_limit using errcode = '54000';
  end if;
  -- A press that follows a failed attempt may try again; a second press on a started or saved change may not.
  insert into public.assistant_changes (id, coach_id, kind, summary, detail, outcome)
  values (p_id, me, p_kind, left(coalesce(p_summary, ''), 500), coalesce(p_detail, '{}'), 'started')
  on conflict (id) do update set outcome = 'started', summary = excluded.summary, detail = excluded.detail
    where public.assistant_changes.coach_id = me and public.assistant_changes.outcome = 'failed' and public.assistant_changes.kind = excluded.kind
  returning id into reserved;
  return jsonb_build_object('reserved', reserved is not null);
end;
$$;

create or replace function public.finish_assistant_change(p_id uuid, p_outcome text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if p_outcome not in ('saved', 'failed') then
    raise exception 'outcome must be saved or failed' using errcode = '22023';
  end if;
  update public.assistant_changes set outcome = p_outcome
  where id = p_id and coach_id = (select auth.uid()) and kind <> 'time_off' and outcome = 'started';
end;
$$;

revoke all on function public.reserve_assistant_change(uuid, text, text, jsonb), public.finish_assistant_change(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_assistant_change(uuid, text, text, jsonb), public.finish_assistant_change(uuid, text) to authenticated;
