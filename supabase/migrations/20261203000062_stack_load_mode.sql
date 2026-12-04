-- The "Stack" load mode (decision 0071): a machine's pin number, such as 7 or 7-8. It is never a weight
-- and never has a unit, so it can't be counted as pounds or kilograms (PRD §10, FR-07, FR-10).

alter table public.prescribed_sets drop constraint prescribed_sets_load;
alter table public.prescribed_sets add constraint prescribed_sets_load check (
  case load_mode
    -- Loads are never negative; assistance is its own mode with a positive amount.
    when 'external' then load_min >= 0 and load_min <= load_max and load_band_label is null
    when 'assisted' then load_min >= 0 and load_min <= load_max and load_band_label is null
    -- Bodyweight with optional added weight, stored as equal endpoints.
    when 'bodyweight' then load_band_label is null
      and ((load_min is null and load_max is null and load_unit is null) or (load_min >= 0 and load_min = load_max))
    when 'band' then load_band_label is not null
      and load_min is null and load_max is null and load_unit is null
    -- A pin number, never with a unit.
    when 'stack' then load_min >= 0 and load_min <= load_max and load_unit is null and load_band_label is null
    else load_min is null and load_max is null and load_unit is null and load_band_label is null
  end);

alter table public.logged_sets drop constraint logged_sets_load;
alter table public.logged_sets add constraint logged_sets_load check (
  case load_mode
    when 'external' then load_value >= 0 and load_unit is not null
    when 'assisted' then load_value >= 0 and load_unit is not null
    when 'bodyweight' then (load_value is null and load_unit is null) or (load_value >= 0 and load_unit is not null)
    when 'stack' then load_value >= 0 and load_unit is null
    else load_mode is null and load_value is null and load_unit is null
  end);

-- Same as migration 00004, plus stack.
create or replace function private.insert_draft_target(rev uuid, exercise uuid, pos integer, t jsonb, at text)
returns void language plpgsql set search_path = ''
as $$
declare
  effort jsonb := private.draft_value(t, 'effort', at, 'object', true);
  load jsonb := private.draft_value(t, 'load', at, 'object', true);
  added jsonb;
  annotations jsonb := private.draft_array(t, 'annotations', at);
  effort_kind text;
  effort_range numeric[];
  per_side boolean;
  load_mode text;
  load_range numeric[];
  load_unit text;
  band_label text;
  rir numeric[] := private.draft_range(t, 'rir', at, true);
  rpe numeric[] := private.draft_range(t, 'rpe', at, true);
begin
  if effort is not null then
    effort_kind := private.draft_enum(effort, 'kind', at || '.effort', array['reps', 'duration']);
    effort_range := private.draft_range(effort, case effort_kind when 'reps' then 'reps' else 'seconds' end, at || '.effort');
    per_side := private.draft_bool(effort, 'perSide', at || '.effort');
  end if;

  if load is not null then
    load_mode := private.draft_enum(load, 'mode', at || '.load',
      array['external', 'bodyweight', 'assisted', 'band', 'stack', 'not_applicable']);
    if load_mode in ('external', 'assisted') then
      load_range := private.draft_range(load, 'value', at || '.load');
      load_unit := private.draft_enum(load, 'unit', at || '.load', array['lb', 'kg'], true);
    elsif load_mode = 'stack' then
      -- A pin number: no unit, ever.
      load_range := private.draft_range(load, 'value', at || '.load');
    elsif load_mode = 'bodyweight' then
      added := private.draft_value(load, 'added', at || '.load', 'object', true);
      if added is not null then
        load_range := array[private.draft_number(added, 'value', at || '.load.added'),
                            private.draft_number(added, 'value', at || '.load.added')];
        load_unit := private.draft_enum(added, 'unit', at || '.load.added', array['lb', 'kg'], true);
      end if;
    elsif load_mode = 'band' then
      band_label := private.draft_text(load, 'label', at || '.load');
    end if;
  end if;

  if exists (select 1 from jsonb_array_elements(annotations) a where jsonb_typeof(a) <> 'string') then
    perform private.draft_fail(at || '.annotations', 'must contain only strings');
  end if;

  insert into public.prescribed_sets (revision_id, exercise_id, position, effort_kind, effort_min, effort_max,
    per_side, load_mode, load_min, load_max, load_unit, load_band_label, rir_min, rir_max, rpe_min, rpe_max, annotations)
  values (rev, exercise, pos, effort_kind::public.effort_kind, effort_range[1], effort_range[2],
    per_side, load_mode::public.load_mode, load_range[1], load_range[2], load_unit::public.weight_unit, band_label,
    rir[1], rir[2], rpe[1], rpe[2],
    array(select a #>> '{}' from jsonb_array_elements(annotations) with ordinality x(a, n) order by n));
end;
$$;


-- Same as migration 00004, plus stack.
create or replace function private.set_target_document(s public.prescribed_sets)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'effort', case when s.effort_kind is null then null else jsonb_build_object(
      'kind', s.effort_kind,
      case s.effort_kind when 'reps' then 'reps' else 'seconds' end, private.range_document(s.effort_min, s.effort_max),
      'perSide', s.per_side) end,
    'load', case s.load_mode
      when 'external' then jsonb_build_object('mode', 'external', 'value', private.range_document(s.load_min, s.load_max), 'unit', s.load_unit)
      when 'assisted' then jsonb_build_object('mode', 'assisted', 'value', private.range_document(s.load_min, s.load_max), 'unit', s.load_unit)
      when 'bodyweight' then jsonb_build_object('mode', 'bodyweight', 'added', case when s.load_min is null then null
        else jsonb_build_object('value', s.load_min, 'unit', s.load_unit) end)
      when 'band' then jsonb_build_object('mode', 'band', 'label', s.load_band_label)
      when 'stack' then jsonb_build_object('mode', 'stack', 'value', private.range_document(s.load_min, s.load_max))
      when 'not_applicable' then jsonb_build_object('mode', 'not_applicable')
    end,
    'rir', private.range_document(s.rir_min, s.rir_max),
    'rpe', private.range_document(s.rpe_min, s.rpe_max),
    'annotations', to_jsonb(s.annotations));
$$;


-- Same as migration 00016, plus stack.
create or replace function public.save_logged_set(p_set_id uuid, p_session_id uuid, p_exercise_id uuid, p_set_number integer,
  p_load_mode text, p_load_value numeric, p_load_unit text, p_reps numeric)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s public.training_sessions := private.writable_session(p_session_id);
  existing public.logged_sets;
  max_sets numeric;
  saved public.logged_sets;
begin
  select e.set_count_max into max_sets
  from public.program_exercises e
  join public.program_sections sec on sec.id = e.section_id and sec.revision_id = e.revision_id
  where e.id = p_exercise_id and e.revision_id = s.revision_id and sec.day_id = s.day_id;
  if not found then
    raise exception 'exercise is not part of this workout' using errcode = '22023';
  end if;
  if max_sets is null or p_set_number is null or p_set_number < 1 or p_set_number > ceil(max_sets) then
    raise exception 'set % is outside the % prescribed sets', p_set_number, coalesce(ceil(max_sets)::text, 'no') using errcode = '22023';
  end if;
  if p_load_mode is not null and p_load_mode not in ('external', 'assisted', 'bodyweight', 'stack') then
    raise exception 'unsupported load mode %', p_load_mode using errcode = '22023';
  end if;
  if p_load_unit is not null and p_load_unit not in ('lb', 'kg') then
    raise exception 'unit must be lb or kg' using errcode = '22023';
  end if;

  select * into existing from public.logged_sets where id = p_set_id;
  if found and (existing.session_id <> s.id or existing.exercise_id <> p_exercise_id or existing.set_number <> p_set_number) then
    raise exception 'set id belongs to another set' using errcode = '22023';
  end if;

  insert into public.logged_sets (id, session_id, client_id, revision_id, exercise_id, set_number,
    load_mode, load_value, load_unit, reps, created_by, updated_by)
  values (p_set_id, s.id, s.client_id, s.revision_id, p_exercise_id, p_set_number,
    p_load_mode::public.load_mode, p_load_value, p_load_unit::public.weight_unit, p_reps, (select auth.uid()), (select auth.uid()))
  on conflict (id) do update set
    load_mode = excluded.load_mode, load_value = excluded.load_value, load_unit = excluded.load_unit,
    reps = excluded.reps, updated_by = excluded.updated_by
  returning * into saved;
  return to_jsonb(saved);
exception
  when unique_violation then
    raise exception 'set % is already logged for this exercise', p_set_number using errcode = 'PT409';
  when check_violation then
    raise exception 'invalid set: %', sqlerrm using errcode = '22023';
end;
$$;

