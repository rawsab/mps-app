-- Decision 0079: the coach can show a client a program's targets with Compact load (decision 0072):
-- Per side, Load mode and Unit folded into Reps / time and Load. It is part of the program
-- document, so like the title it reaches the client only when published.
alter table public.program_revisions add column compact_load boolean not null default false;

-- As migration 00010, also saving compactLoad.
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

  update public.program_revisions set
    title = private.draft_text(p_draft, 'title', ''),
    program_theme = case when p_draft ? 'programTheme' then private.draft_text(p_draft, 'programTheme', '') else '' end,
    compact_load = coalesce((p_draft->>'compactLoad')::boolean, false),
    coach_notes = private.draft_text(p_draft, 'coachNotes', ''),
    schema_version = 1,
    lock_version = lock_version + (p_expected_version is not null)::integer
  where id = rev.id
  returning * into rev;

  perform private.write_draft_content(rev.id, p_draft);

  return jsonb_build_object('revisionId', rev.id, 'revisionNumber', rev.revision_number, 'lockVersion', rev.lock_version);
end;
$$;

-- As migration 00064, also returning compactLoad.
create or replace function private.revision_document(target uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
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
  from public.program_revisions r
  join public.programs p on p.id = r.program_id
  where r.id = target;
$$;

-- create or replace keeps both functions' grants (00004, 00013). The new column is covered by
-- the existing program_revisions RLS policy and table grants.
