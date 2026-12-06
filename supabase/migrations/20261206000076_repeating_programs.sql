-- Repeating programs (decision 0100, Matt's 2026-12-05 answer, Q3). A program can repeat until the coach stops it.
-- The client starts a new cycle of the same weeks and days with a fresh log; earlier cycles stay as history.

alter table public.program_revisions add column repeats boolean not null default false;
alter table public.training_sessions add column cycle integer not null default 1 check (cycle between 1 and 200);
alter table public.training_sessions drop constraint training_sessions_program_id_day_id_key;
alter table public.training_sessions add constraint training_sessions_program_day_cycle_key unique (program_id, day_id, cycle);

-- As migration 00010, also saving repeats.
create or replace function public.save_draft(p_program_id uuid, p_expected_version integer, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  program public.programs;
  rev public.program_revisions;
begin
  select * into program from public.programs where id = p_program_id;
  if not found or not private.staff_can_access_client(program.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  -- Serializes saves and publishes for this program, so the version check below can't race.
  select * into program from public.programs where id = p_program_id for update;
  if program.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;

  perform private.draft_expect_object(p_draft, '');
  if private.draft_number(p_draft, 'schemaVersion', '') <> 1 then
    perform private.draft_fail('schemaVersion', 'unsupported schema version');
  end if;
  if private.draft_enum(p_draft, 'service', '', array['personal_training', 'mesocycle', 'nutrition']) <> program.service::text then
    perform private.draft_fail('service', 'must match the program service');
  end if;

  select * into rev from public.program_revisions
  where program_id = p_program_id and status = 'draft' for update;

  if p_expected_version is null then
    if found then
      raise exception 'a draft already exists' using errcode = 'PT409',
        detail = jsonb_build_object('currentVersion', rev.lock_version)::text;
    end if;
    insert into public.program_revisions (program_id, client_id, revision_number, schema_version, created_by)
    values (p_program_id, program.client_id,
      coalesce((select max(revision_number) from public.program_revisions where program_id = p_program_id), 0) + 1,
      1, (select auth.uid()))
    returning * into rev;
  else
    if not found or rev.lock_version <> p_expected_version then
      raise exception 'draft has changed since version %', p_expected_version using errcode = 'PT409',
        detail = jsonb_build_object('currentVersion', rev.lock_version)::text;
    end if;
    -- Weeks cascade to days, day sections, exercises and sets.
    delete from public.program_weeks where revision_id = rev.id;
    delete from public.program_sections where revision_id = rev.id;
    delete from public.program_resources where revision_id = rev.id;
  end if;

  if p_draft ? 'compactLoad' and jsonb_typeof(p_draft->'compactLoad') <> 'boolean' then
    perform private.draft_fail('compactLoad', 'must be true or false');
  end if;

  if p_draft ? 'repeats' and jsonb_typeof(p_draft->'repeats') <> 'boolean' then
    perform private.draft_fail('repeats', 'must be true or false');
  end if;

  update public.program_revisions set
    title = private.draft_text(p_draft, 'title', ''),
    program_theme = case when p_draft ? 'programTheme' then private.draft_text(p_draft, 'programTheme', '') else '' end,
    compact_load = coalesce((p_draft->>'compactLoad')::boolean, false),
    repeats = coalesce((p_draft->>'repeats')::boolean, false),
    coach_notes = private.draft_text(p_draft, 'coachNotes', ''),
    schema_version = 1,
    lock_version = lock_version + (p_expected_version is not null)::integer
  where id = rev.id
  returning * into rev;

  perform private.write_draft_content(rev.id, p_draft);

  return jsonb_build_object('revisionId', rev.id, 'revisionNumber', rev.revision_number, 'lockVersion', rev.lock_version);
end;
$$;

-- As migration 00064, also returning repeats.
create or replace function private.revision_document(target uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select (jsonb_build_object(
    'schemaVersion', r.schema_version,
    'service', p.service,
    'title', r.title,
    'programTheme', r.program_theme,
    'compactLoad', r.compact_load,
    'sharedSections', coalesce((
      select jsonb_agg(private.section_document(s) order by s.position)
      from public.program_sections s where s.revision_id = r.id and s.day_id is null), '[]'::jsonb),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'index', w.week_index, 'label', w.label, 'startDate', w.start_date,
        'days', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'label', d.label, 'scheduledDate', d.scheduled_date,
            'useSections', coalesce(d.use_sections, w.use_sections),
            'sections', coalesce((
              select jsonb_agg(private.section_document(s) order by s.position)
              from public.program_sections s where s.revision_id = r.id and s.day_id = d.id), '[]'::jsonb))
            order by d.position)
          from public.workout_days d where d.revision_id = r.id and d.week_id = w.id), '[]'::jsonb))
        order by w.week_index)
      from public.program_weeks w where w.revision_id = r.id), '[]'::jsonb),
    'resources', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'body', x.body, 'url', x.url) order by x.position)
      from public.program_resources x where x.revision_id = r.id), '[]'::jsonb),
    'coachNotes', r.coach_notes)
    -- Only when on, so documents of programs that never repeat read back unchanged.
    || case when r.repeats then jsonb_build_object('repeats', true) else '{}'::jsonb end)
  from public.program_revisions r
  join public.programs p on p.id = r.program_id
  where r.id = target;
$$;


drop function public.start_session(uuid, uuid);
-- Same as migration 00075, plus a cycle: a repeating program starts a new cycle of the same days.
create or replace function public.start_session(p_program_id uuid, p_day_id uuid, p_cycle integer default 1)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  program public.programs;
  s public.training_sessions;
  tz text;
begin
  select * into program from public.programs where id = p_program_id;
  if not found or not private.can_log_for_client(program.client_id) or program.current_revision_id is null then
    raise exception 'program not found' using errcode = '42501';
  end if;
  select * into s from public.training_sessions where program_id = p_program_id and day_id = p_day_id and cycle = p_cycle;
  if found then
    return to_jsonb(s);
  end if;
  if program.service not in ('mesocycle', 'personal_training') then
    raise exception 'set logging is available for mesocycles and personal training only' using errcode = '22023';
  end if;
  if p_cycle < 1 or p_cycle > 200 then
    raise exception 'cycle must be between 1 and 200' using errcode = '22023';
  end if;
  if p_cycle > 1 then
    if not exists (select 1 from public.program_revisions where id = program.current_revision_id and repeats) then
      raise exception 'this program does not repeat' using errcode = '22023';
    end if;
    if not exists (select 1 from public.training_sessions where program_id = p_program_id and cycle = p_cycle - 1) then
      raise exception 'finish a workout in cycle % first', p_cycle - 1 using errcode = '22023';
    end if;
  end if;
  if program.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  if not exists (select 1 from public.workout_days where id = p_day_id and revision_id = program.current_revision_id) then
    raise exception 'day not found in the current program' using errcode = '22023';
  end if;
  select timezone into tz from public.clients where id = program.client_id;
  insert into public.training_sessions (client_id, program_id, revision_id, day_id, cycle, performed_on, created_by, updated_by)
  values (program.client_id, program.id, program.current_revision_id, p_day_id, p_cycle,
    (now() at time zone coalesce(tz, 'UTC'))::date, (select auth.uid()), (select auth.uid()))
  on conflict (program_id, day_id, cycle) do nothing
  returning * into s;
  if s.id is null then
    -- A concurrent start won; return its session.
    select * into s from public.training_sessions where program_id = p_program_id and day_id = p_day_id and cycle = p_cycle;
  end if;
  return to_jsonb(s);
end;
$$;



-- Same as migration 00070, but a day is unique per cycle.
create or replace function private.release_import_history(p_program_id uuid, p_revision_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  pending public.import_pending_history;
  tz text;
  s jsonb;
  st jsonb;
  session_id uuid;
  started timestamptz;
  ended timestamptz;
  sessions integer := 0;
  sets integer := 0;
  skipped integer := 0;
  summary jsonb;
begin
  select * into pending from public.import_pending_history where program_id = p_program_id for update;
  if not found then return null; end if;
  select c.timezone into tz from public.clients c where c.id = pending.client_id;
  for s in select value from jsonb_array_elements(pending.sessions) loop
    begin
      if not exists (select 1 from public.workout_days where id = (s->>'dayId')::uuid and revision_id = p_revision_id) then
        skipped := skipped + 1;
        continue;
      end if;
      started := ((s->>'performedOn')::date + coalesce((s->>'startTime')::time, time '12:00')) at time zone tz;
      ended := case when s->>'endTime' is null then started else ((s->>'performedOn')::date + (s->>'endTime')::time) at time zone tz end;
      if ended < started then ended := started; end if;
      session_id := null;
      insert into public.training_sessions (client_id, program_id, revision_id, day_id, status, performed_on, started_at, completed_at, notes, created_by, updated_by)
      values (pending.client_id, p_program_id, p_revision_id, (s->>'dayId')::uuid, 'completed', (s->>'performedOn')::date, started, ended,
        left(coalesce(s->>'notes', ''), 5000), pending.created_by, pending.created_by)
      on conflict (program_id, day_id, cycle) do nothing
      returning id into session_id;
      if session_id is null then skipped := skipped + 1; continue; end if;
      sessions := sessions + 1;
      for st in select value from jsonb_array_elements(coalesce(s->'sets', '[]'::jsonb)) loop
        begin
          insert into public.logged_sets (id, session_id, client_id, revision_id, exercise_id, set_number, load_mode, load_value, load_unit, reps, created_by, updated_by)
          select gen_random_uuid(), session_id, pending.client_id, p_revision_id, (st->>'exerciseId')::uuid, (st->>'setNumber')::integer,
            (st->>'loadMode')::public.load_mode, (st->>'loadValue')::numeric, (st->>'loadUnit')::public.weight_unit, (st->>'reps')::numeric,
            pending.created_by, pending.created_by
          where exists (select 1 from public.program_exercises e where e.id = (st->>'exerciseId')::uuid and e.revision_id = p_revision_id);
          if found then sets := sets + 1; else skipped := skipped + 1; end if;
        exception when others then
          skipped := skipped + 1;
        end;
      end loop;
    exception when others then
      skipped := skipped + 1;
    end;
  end loop;
  summary := jsonb_build_object('sessions', sessions, 'sets', sets, 'skipped', skipped);
  delete from public.import_pending_history where program_id = p_program_id;
  update public.import_batches set history_released_at = now(), history_summary = summary where id = pending.batch_id;
  return summary;
end;
$$;

-- As migration 00063, plus releasing imported workouts on the first publish.

-- Same as migration 00064, plus its cycle's swaps.
create or replace function public.get_training_log(p_program_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'cycle', s.cycle, 'dayId', s.day_id, 'revisionId', s.revision_id, 'status', s.status,
      'performedOn', s.performed_on, 'startedAt', s.started_at, 'completedAt', s.completed_at, 'notes', s.notes,
      'updatedAt', s.updated_at, 'updatedByStaff', s.updated_by is distinct from c.auth_user_id,
      'day', jsonb_build_object('id', d.id, 'label', d.label, 'scheduledDate', d.scheduled_date,
        'useSections', coalesce(d.use_sections, w.use_sections),
        'sections', coalesce((select jsonb_agg(private.section_document(sec) order by sec.position)
          from public.program_sections sec where sec.revision_id = s.revision_id and sec.day_id = d.id), '[]'::jsonb)),
      'sets', coalesce((select jsonb_agg(jsonb_build_object(
          'id', ls.id, 'exerciseId', ls.exercise_id, 'setNumber', ls.set_number,
          'loadMode', ls.load_mode, 'loadValue', ls.load_value, 'loadUnit', ls.load_unit, 'reps', ls.reps,
          'muscles', to_jsonb(e.muscles), 'updatedAt', ls.updated_at,
          'updatedByStaff', ls.updated_by is distinct from c.auth_user_id)
          order by ls.exercise_id, ls.set_number)
        from public.logged_sets ls
        join public.program_exercises e on e.id = ls.exercise_id and e.revision_id = ls.revision_id
        where ls.session_id = s.id), '[]'::jsonb),
      'feedback', coalesce((select jsonb_agg(jsonb_build_object(
          'muscleKey', f.muscle_key, 'muscleName', f.muscle_name,
          'challenge', f.challenge, 'pump', f.pump, 'disruption', f.disruption,
          'soreness', f.soreness, 'performance', f.performance,
          'comparedSessionId', f.compared_session_id, 'updatedAt', f.updated_at,
          'updatedByStaff', f.updated_by is distinct from c.auth_user_id)
          order by f.muscle_key)
        from public.muscle_feedback f where f.session_id = s.id), '[]'::jsonb),
      'swaps', coalesce((select jsonb_agg(jsonb_build_object('exerciseId', x.exercise_id, 'name', x.performed_name)
          order by x.exercise_id)
        from public.session_exercise_swaps x where x.session_id = s.id), '[]'::jsonb))
    order by s.started_at), '[]'::jsonb)
  from public.training_sessions s
  join public.clients c on c.id = s.client_id
  join public.workout_days d on d.id = s.day_id and d.revision_id = s.revision_id
  join public.program_weeks w on w.id = d.week_id and w.revision_id = d.revision_id
  where s.program_id = p_program_id;
$$;



revoke all on function public.start_session(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.start_session(uuid, uuid, integer) to authenticated;
