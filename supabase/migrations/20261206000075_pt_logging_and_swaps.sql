-- Personal training logging and exercise swaps (decision 0099, Matt's 2026-12-05 answer, Q2).
-- PT clients record what they did like mesocycle clients do. They can also write down a different exercise
-- for one session. The program stays exactly as written; the swap is a separate row the coach reads
-- beside the prescription.

-- Same as migration 00016, but personal training programs can be logged too.
create or replace function public.start_session(p_program_id uuid, p_day_id uuid)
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
  select * into s from public.training_sessions where program_id = p_program_id and day_id = p_day_id;
  if found then
    return to_jsonb(s);
  end if;
  if program.service not in ('mesocycle', 'personal_training') then
    raise exception 'set logging is available for mesocycles and personal training only' using errcode = '22023';
  end if;
  if program.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  if not exists (select 1 from public.workout_days where id = p_day_id and revision_id = program.current_revision_id) then
    raise exception 'day not found in the current program' using errcode = '22023';
  end if;
  select timezone into tz from public.clients where id = program.client_id;
  insert into public.training_sessions (client_id, program_id, revision_id, day_id, performed_on, created_by, updated_by)
  values (program.client_id, program.id, program.current_revision_id, p_day_id,
    (now() at time zone coalesce(tz, 'UTC'))::date, (select auth.uid()), (select auth.uid()))
  on conflict (program_id, day_id) do nothing
  returning * into s;
  if s.id is null then
    -- A concurrent start won; return its session.
    select * into s from public.training_sessions where program_id = p_program_id and day_id = p_day_id;
  end if;
  return to_jsonb(s);
end;
$$;


create table public.session_exercise_swaps (
  session_id uuid not null,
  client_id uuid not null,
  revision_id uuid not null,
  exercise_id uuid not null,
  performed_name text not null check (char_length(performed_name) between 1 and 120),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (session_id, exercise_id),
  foreign key (session_id, client_id) references public.training_sessions (id, client_id) on delete cascade,
  foreign key (session_id, revision_id) references public.training_sessions (id, revision_id) on delete cascade,
  foreign key (exercise_id, revision_id) references public.program_exercises (id, revision_id) on delete restrict
);
create trigger session_exercise_swaps_touch before update on public.session_exercise_swaps
  for each row execute function private.touch_updated_at();

-- Saves what the client did instead of one prescribed exercise. A blank name removes the swap.
create or replace function public.save_exercise_swap(p_session_id uuid, p_exercise_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s public.training_sessions := private.writable_session(p_session_id);
  name text := btrim(coalesce(p_name, ''));
begin
  if not exists (
    select 1 from public.program_exercises e
    join public.program_sections sec on sec.id = e.section_id and sec.revision_id = e.revision_id
    where e.id = p_exercise_id and e.revision_id = s.revision_id and sec.day_id = s.day_id) then
    raise exception 'exercise is not part of this workout' using errcode = '22023';
  end if;
  if name = '' then
    delete from public.session_exercise_swaps where session_id = s.id and exercise_id = p_exercise_id;
    return null;
  end if;
  if char_length(name) > 120 then
    raise exception 'keep the exercise name under 120 characters' using errcode = '22023';
  end if;
  insert into public.session_exercise_swaps (session_id, client_id, revision_id, exercise_id, performed_name, created_by, updated_by)
  values (s.id, s.client_id, s.revision_id, p_exercise_id, name, (select auth.uid()), (select auth.uid()))
  on conflict (session_id, exercise_id) do update set performed_name = excluded.performed_name, updated_by = excluded.updated_by;
  return jsonb_build_object('exerciseId', p_exercise_id, 'name', name);
end;
$$;

-- Same as migration 00064, plus each session's swaps.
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


revoke all on public.session_exercise_swaps from anon, authenticated;
grant select on public.session_exercise_swaps to authenticated;
alter table public.session_exercise_swaps enable row level security;
create policy session_exercise_swaps_select on public.session_exercise_swaps for select to authenticated
  using (client_id = (select private.current_client_id()) or (select private.staff_can_access_client(client_id)));

revoke all on function public.save_exercise_swap(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.save_exercise_swap(uuid, uuid, text) to authenticated;
