-- FR-05 (decision 0078): "Use sections" moves from the week to each day. Null on rows written
-- before this migration means "follow the week", so published revisions keep their look without
-- updating immutable rows. New drafts always write a value; the week column is no longer read
-- for days that have one, and new weeks write false.
alter table public.workout_days add column use_sections boolean;

create or replace function private.write_draft_content(rev uuid, draft jsonb)
returns void language plpgsql set search_path = ''
as $$
declare
  week jsonb;
  day jsonb;
  item jsonb;
  w bigint;
  d bigint;
  idx bigint;
  at text;
  week_id uuid;
  day_id uuid;
  week_index numeric;
  prev_index numeric := 0;
begin
  for item, idx in select value, ordinality - 1 from jsonb_array_elements(private.draft_array(draft, 'sharedSections', '')) with ordinality loop
    perform private.insert_draft_section(rev, null, idx::integer,
      private.draft_expect_object(item, 'sharedSections.' || idx), 'sharedSections.' || idx);
  end loop;

  for week, w in select value, ordinality - 1 from jsonb_array_elements(private.draft_array(draft, 'weeks', '')) with ordinality loop
    at := 'weeks.' || w;
    perform private.draft_expect_object(week, at);
    week_id := private.draft_uuid(week, 'id', at);
    week_index := private.draft_number(week, 'index', at);
    -- Ascending order keeps the document order identical after a reload.
    if week_index <> trunc(week_index) or week_index <= prev_index then
      perform private.draft_fail(at || '.index', 'must be a positive integer greater than the previous week');
    end if;
    prev_index := week_index;
    insert into public.program_weeks (id, revision_id, week_index, label, start_date, use_sections)
    values (week_id, rev, week_index::integer, private.draft_text(week, 'label', at), private.draft_date(week, 'startDate', at), coalesce((week->>'useSections')::boolean, false));

    for day, d in select value, ordinality - 1 from jsonb_array_elements(private.draft_array(week, 'days', at)) with ordinality loop
      at := 'weeks.' || w || '.days.' || d;
      perform private.draft_expect_object(day, at);
      day_id := private.draft_uuid(day, 'id', at);
      insert into public.workout_days (id, revision_id, week_id, position, label, scheduled_date, use_sections)
      values (day_id, rev, week_id, d::integer, private.draft_text(day, 'label', at), private.draft_date(day, 'scheduledDate', at),
        coalesce((day->>'useSections')::boolean, (week->>'useSections')::boolean, false));

      for item, idx in select value, ordinality - 1 from jsonb_array_elements(private.draft_array(day, 'sections', at)) with ordinality loop
        perform private.insert_draft_section(rev, day_id, idx::integer,
          private.draft_expect_object(item, at || '.sections.' || idx), at || '.sections.' || idx);
      end loop;
    end loop;
  end loop;

  for item, idx in select value, ordinality - 1 from jsonb_array_elements(private.draft_array(draft, 'resources', '')) with ordinality loop
    at := 'resources.' || idx;
    perform private.draft_expect_object(item, at);
    insert into public.program_resources (id, revision_id, position, title, body, url)
    values (private.draft_uuid(item, 'id', at), rev, idx::integer, private.draft_text(item, 'title', at),
      private.draft_text(item, 'body', at), private.draft_text(item, 'url', at, true));
  end loop;
end;
$$;

-- As migration 00013, with useSections on each day instead of the week.
create or replace function private.revision_document(target uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'schemaVersion', r.schema_version,
    'service', p.service,
    'title', r.title,
    'programTheme', r.program_theme,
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
  from public.program_revisions r
  join public.programs p on p.id = r.program_id
  where r.id = target;
$$;

-- As migration 00017, with useSections on the session's day instead of the session.
create or replace function public.get_training_log(p_program_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'dayId', s.day_id, 'revisionId', s.revision_id, 'status', s.status,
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
        from public.muscle_feedback f where f.session_id = s.id), '[]'::jsonb))
    order by s.started_at), '[]'::jsonb)
  from public.training_sessions s
  join public.clients c on c.id = s.client_id
  join public.workout_days d on d.id = s.day_id and d.revision_id = s.revision_id
  join public.program_weeks w on w.id = d.week_id and w.revision_id = d.revision_id
  where s.program_id = p_program_id;
$$;

-- create or replace keeps the grants on all three functions (00012, 00013, 00016). The new column
-- is covered by the existing workout_days RLS policy and column-agnostic table grants.
