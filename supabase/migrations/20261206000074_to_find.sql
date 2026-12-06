-- "?" for reps or weight (decision 0098). Reps "?" keeps per-side but has no range; weight "?" has no value or unit
-- (the load constraint's else branch already requires that). Everything else is as in migration 00062.

alter table public.prescribed_sets drop constraint prescribed_sets_effort;
alter table public.prescribed_sets add constraint prescribed_sets_effort check (
  (effort_kind is null and effort_min is null and effort_max is null and per_side is null)
  or (effort_kind = 'to_find' and effort_min is null and effort_max is null and per_side is not null)
  or (effort_kind in ('reps', 'duration') and per_side is not null and effort_min >= 0 and effort_min <= effort_max));

-- Same as migration 00004, plus to_find.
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
    effort_kind := private.draft_enum(effort, 'kind', at || '.effort', array['reps', 'duration', 'to_find']);
    if effort_kind <> 'to_find' then
      effort_range := private.draft_range(effort, case effort_kind when 'reps' then 'reps' else 'seconds' end, at || '.effort');
    end if;
    per_side := private.draft_bool(effort, 'perSide', at || '.effort');
  end if;

  if load is not null then
    load_mode := private.draft_enum(load, 'mode', at || '.load',
      array['external', 'bodyweight', 'assisted', 'band', 'stack', 'to_find', 'not_applicable']);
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


-- Same as migration 00004, plus to_find.
create or replace function private.set_target_document(s public.prescribed_sets)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'effort', case s.effort_kind
      when 'to_find' then jsonb_build_object('kind', 'to_find', 'perSide', s.per_side)
      when 'reps' then jsonb_build_object('kind', 'reps', 'reps', private.range_document(s.effort_min, s.effort_max), 'perSide', s.per_side)
      when 'duration' then jsonb_build_object('kind', 'duration', 'seconds', private.range_document(s.effort_min, s.effort_max), 'perSide', s.per_side)
    end,
    'load', case s.load_mode
      when 'external' then jsonb_build_object('mode', 'external', 'value', private.range_document(s.load_min, s.load_max), 'unit', s.load_unit)
      when 'assisted' then jsonb_build_object('mode', 'assisted', 'value', private.range_document(s.load_min, s.load_max), 'unit', s.load_unit)
      when 'bodyweight' then jsonb_build_object('mode', 'bodyweight', 'added', case when s.load_min is null then null
        else jsonb_build_object('value', s.load_min, 'unit', s.load_unit) end)
      when 'band' then jsonb_build_object('mode', 'band', 'label', s.load_band_label)
      when 'stack' then jsonb_build_object('mode', 'stack', 'value', private.range_document(s.load_min, s.load_max))
      when 'to_find' then jsonb_build_object('mode', 'to_find')
      when 'not_applicable' then jsonb_build_object('mode', 'not_applicable')
    end,
    'rir', private.range_document(s.rir_min, s.rir_max),
    'rpe', private.range_document(s.rpe_min, s.rpe_max),
    'annotations', to_jsonb(s.annotations));
$$;
