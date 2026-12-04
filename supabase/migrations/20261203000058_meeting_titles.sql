-- Meeting titles (decision 0071, Matt's 2026-12-03 list): an optional name such as "Nutrition Check-In".
-- Clients see it. Without one, the app shows the meeting's services, as before.
-- Like a pattern's format (migration 00051), a title is set by its own function after the meeting or
-- pattern is saved, and generated meetings take their pattern's title.

alter table public.meetings add column title text check (title is null or char_length(title) between 1 and 80);
alter table public.meeting_schedules add column title text check (title is null or char_length(title) between 1 and 80);

-- Generated meetings take their pattern's title, and a "this and following" change keeps it.
create or replace function private.inherit_meeting_title()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.title is null then
    select title into new.title from public.meeting_schedules where id = new.schedule_id;
  end if;
  return new;
end;
$$;
create trigger meetings_inherit_title before insert on public.meetings
  for each row when (new.schedule_id is not null) execute function private.inherit_meeting_title();

create or replace function private.inherit_schedule_title()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.title is null then
    select title into new.title from public.meeting_schedules where id = new.replaces_id;
  end if;
  return new;
end;
$$;
create trigger meeting_schedules_inherit_title before insert on public.meeting_schedules
  for each row when (new.replaces_id is not null) execute function private.inherit_schedule_title();

-- Blank means no title.
create or replace function private.meeting_title(p_title text)
returns text language plpgsql immutable set search_path = ''
as $$
declare
  t text := nullif(btrim(coalesce(p_title, '')), '');
begin
  if char_length(t) > 80 then raise exception 'keep the title to 80 characters' using errcode = '22023'; end if;
  return t;
end;
$$;

create or replace function public.set_meeting_title(p_meeting_id uuid, p_title text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  a public.meetings;
begin
  select * into a from public.meetings where id = p_meeting_id for update;
  if not found or not private.staff_can_access_client(a.client_id) then
    raise exception 'meeting not found' using errcode = '42501';
  end if;
  update public.meetings set title = private.meeting_title(p_title), updated_by = (select auth.uid())
  where id = a.id returning * into a;
  return private.meeting_document(a);
end;
$$;

-- A pattern's title applies to its future scheduled meetings too, except ones given their own title.
create or replace function public.set_meeting_schedule_title(p_schedule_id uuid, p_title text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  sch public.meeting_schedules;
  t text := private.meeting_title(p_title);
begin
  select * into sch from public.meeting_schedules where id = p_schedule_id for update;
  if not found or not private.staff_can_access_client(sch.client_id) then
    raise exception 'schedule not found' using errcode = '42501';
  end if;
  update public.meetings set title = t, updated_by = (select auth.uid())
  where schedule_id = sch.id and status = 'scheduled' and starts_at > now() and title is not distinct from sch.title;
  update public.meeting_schedules set title = t, updated_by = (select auth.uid()) where id = sch.id;
  return private.schedule_document(sch.id);
end;
$$;

-- Same as migration 00052, plus the title.
create or replace function private.schedule_document(p_schedule_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'clientId', s.client_id, 'cycleWeeks', s.cycle_weeks, 'anchorOn', s.anchor_on,
    'startsOn', s.starts_on, 'endsOn', s.ends_on, 'timezone', s.timezone, 'replacesId', s.replaces_id,
    'services', to_jsonb(s.services), 'format', s.format, 'title', s.title,
    'programs', (select coalesce(jsonb_object_agg(p.service, coalesce(p.program_id, p.nutrition_program_id)), '{}'::jsonb)
      from public.meeting_schedule_programs p where p.schedule_id = s.id),
    -- Generating only while one of its services is active.
    'active', exists (select 1 from public.service_enrollments e where e.client_id = s.client_id and e.service = any (s.services)
      and e.status = 'active' and e.archived_at is null),
    -- RLS: staff only; clients get null.
    'notes', (select n.body from public.meeting_schedule_notes n where n.schedule_id = s.id),
    'slots', private.schedule_slots_json(s.id))
  from public.meeting_schedules s where s.id = p_schedule_id;
$$;

-- Same as migration 00046, plus the title.
create or replace function private.meeting_document(a public.meetings)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'clientId', a.client_id, 'clientName', c.full_name, 'coachId', a.coach_id,
    'startsAt', a.starts_at, 'durationMinutes', a.duration_minutes, 'timezone', a.timezone,
    'status', a.status, 'modified', a.modified, 'services', to_jsonb(a.services), 'billable', a.billable,
    'title', a.title,
    'programs', private.meeting_programs_json(a),
    'scheduleId', a.schedule_id, 'occurrenceOn', a.occurrence_on, 'cycleWeeks', s.cycle_weeks,
    'cancelledAt', a.cancelled_at, 'cancellationReason', a.cancellation_reason,
    'cancelledByClient', a.cancelled_by is not null and a.cancelled_by = c.auth_user_id,
    'meetingUrl', private.meeting_url_for(a.id),
    -- RLS: staff only; clients get null.
    'notes', (select n.body from public.meeting_notes n where n.meeting_id = a.id),
    'patternNotes', (select n.body from public.meeting_schedule_notes n where n.schedule_id = a.schedule_id),
    'sharedNotes', (select n.body from public.meeting_shared_notes n where n.meeting_id = a.id),
    'resources', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'title', r.title, 'storagePath', r.storage_path, 'mimeType', r.mime_type,
        'sizeBytes', r.size_bytes, 'url', r.url, 'createdAt', r.created_at) order by r.created_at, r.id)
      from public.meeting_resources r where r.meeting_id = a.id), '[]'::jsonb),
    -- RLS: staff only; clients get an empty list.
    'attendanceChanges', coalesce((select jsonb_agg(jsonb_build_object(
        'fromStatus', x.from_status, 'toStatus', x.to_status, 'reason', x.reason, 'changedAt', x.changed_at,
        'changedByName', private.meeting_coach_card(x.changed_by)->>'coachName') order by x.seq)
      from public.meeting_attendance_changes x where x.meeting_id = a.id), '[]'::jsonb),
    'request', (select private.meeting_request_document(r, a) from public.meeting_requests r
      where r.meeting_id = a.id order by r.created_at desc, r.id limit 1))
    || coalesce(private.meeting_coach_card(a.coach_id), jsonb_build_object('coachName', null, 'coachAvatarPath', null))
  from public.clients c
  left join public.meeting_schedules s on s.id = a.schedule_id
  where c.id = a.client_id;
$$;

revoke all on function private.inherit_meeting_title(), private.inherit_schedule_title(), private.meeting_title(text)
  from public, anon, authenticated;
revoke all on function public.set_meeting_title(uuid, text), public.set_meeting_schedule_title(uuid, text)
  from public, anon, authenticated;
grant execute on function public.set_meeting_title(uuid, text), public.set_meeting_schedule_title(uuid, text) to authenticated;
