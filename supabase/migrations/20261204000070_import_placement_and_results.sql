-- Word/Excel import, phases B and C (decision 0084; PRD FR-14 to FR-16). Placement (current,
-- another or past program), program dates, and past mesocycle results. The browser sends the
-- reviewed draft and its past workouts; workouts wait in import_pending_history until the program
-- is first published, because sessions must point at a published revision. A past program is
-- published and archived in the commit, so its workouts are released there.

alter table public.import_batches
  add column history_released_at timestamptz,
  add column history_summary jsonb check (history_summary is null or jsonb_typeof(history_summary) = 'object');

create table public.import_pending_history (
  program_id uuid primary key references public.programs (id) on delete cascade,
  batch_id uuid references public.import_batches (id) on delete set null,
  client_id uuid not null references public.clients (id) on delete cascade,
  sessions jsonb not null check (jsonb_typeof(sessions) = 'array' and octet_length(sessions::text) <= 2097152),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.import_pending_history enable row level security;
revoke all on public.import_pending_history from anon, authenticated;
grant select on public.import_pending_history to authenticated;
-- Staff only: the client sees workouts once they are released into their log.
create policy import_pending_history_read on public.import_pending_history for select to authenticated
  using ((select private.staff_can_access_client(client_id)));

create or replace function private.import_review_ok(p_review jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_review) = 'object'
    and coalesce(p_review->>'scope', 'program') in ('program', 'program_and_results')
    and coalesce(p_review->>'placement', 'current') in ('current', 'another', 'past')
    and p_review->>'loadUnit' in ('lb', 'kg')
    and jsonb_typeof(p_review->'title') = 'string' and char_length(p_review->>'title') <= 160
    and (p_review->'startDate' is null or jsonb_typeof(p_review->'startDate') = 'null' or (p_review->>'startDate') ~ '^\d{4}-\d{2}-\d{2}$')
    and jsonb_typeof(p_review->'decisions') = 'array' and jsonb_array_length(p_review->'decisions') <= 2000;
$$;

-- As migration 00069, but issues about past results are set aside only when the program is
-- imported alone; with past results they need a choice like any other.
create or replace function private.import_open_issues(p_result jsonb, p_review jsonb)
returns integer language sql immutable set search_path = ''
as $$
  select count(*)::integer
  from jsonb_array_elements(coalesce(p_result->'issues', '[]'::jsonb)) i
  where i->>'severity' = 'blocking'
    and i->>'code' not in ('HISTORY_DATE_REQUIRED', 'LOAD_UNIT_UNKNOWN')
    and not (coalesce(p_review->>'scope', 'program') = 'program'
      and jsonb_array_length(coalesce(i->'sourceItemIds', '[]'::jsonb)) > 0 and not exists (
      select 1 from jsonb_array_elements_text(i->'sourceItemIds') sid
      where not exists (
        select 1 from jsonb_array_elements(coalesce(p_result->'sourceItems', '[]'::jsonb)) s
        where s->>'id' = sid and s->>'role' = 'result')))
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_review->'decisions', '[]'::jsonb)) d
      where d->>'issueId' = i->>'id'
        and d->>'action' in ('accept', 'separate', 'edit', 'notes', 'keep', 'exclude')
        and (d->>'action' <> 'exclude' or nullif(btrim(d->>'reason'), '') is not null));
$$;

-- Turns a program's waiting workouts into completed sessions and logged sets on its published
-- revision, attributed to the staff member who imported them. A day or exercise removed from the
-- draft before publishing is skipped, never an error, so publishing can't fail on old data.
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
      on conflict (program_id, day_id) do nothing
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
create or replace function public.publish_revision(p_program_id uuid, p_expected_version integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  program public.programs;
  rev public.program_revisions;
  problems jsonb;
  first_publish boolean;
begin
  select * into program from public.programs where id = p_program_id;
  if not found or not private.staff_can_access_client(program.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if not private.staff_can_publish_for_client(program.client_id) then
    raise exception 'not allowed to publish for this client' using errcode = '42501';
  end if;
  select * into program from public.programs where id = p_program_id for update;
  if program.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  if exists (select 1 from public.service_enrollments where id = program.enrollment_id and status = 'ended') then
    raise exception 'enrollment has ended' using errcode = '55000';
  end if;

  select * into rev from public.program_revisions
  where program_id = p_program_id and status = 'draft' for update;
  if not found or rev.lock_version is distinct from p_expected_version then
    raise exception 'draft has changed since version %', p_expected_version using errcode = 'PT409',
      detail = jsonb_build_object('currentVersion', rev.lock_version)::text;
  end if;

  problems := private.publish_problems(rev.id);
  if jsonb_array_length(problems) > 0 then
    raise exception 'draft is not ready to publish' using errcode = 'PT422', detail = problems::text;
  end if;

  first_publish := program.current_revision_id is null;
  update public.program_revisions
  set status = 'published', published_at = now(), published_by = (select auth.uid())
  where id = rev.id
  returning * into rev;
  update public.programs set current_revision_id = rev.id where id = p_program_id;

  -- A copy made to replace a program takes over on its first publish: the original is archived
  -- (if still live) and the copy becomes current, unless the coach already picked another one.
  if first_publish and program.replaces_program_id is not null then
    update public.programs set archived_at = now()
    where id = program.replaces_program_id and enrollment_id = program.enrollment_id and archived_at is null;
    update public.service_enrollments set current_program_id = p_program_id
    where id = program.enrollment_id
      and (current_program_id is null or current_program_id = program.replaces_program_id);
  end if;

  -- Past workouts imported with this program wait for its first publish (decision 0084).
  if first_publish then
    perform private.release_import_history(p_program_id, rev.id);
  end if;

  return jsonb_build_object('revisionId', rev.id, 'revisionNumber', rev.revision_number, 'publishedAt', rev.published_at);
end;
$$;

drop function public.commit_import(uuid, uuid, jsonb, jsonb);

-- Saves the reviewed program and applies its placement, once (decision 0084):
--   current: a draft that, when first published, replaces the service's current program (archived
--            then, as for Duplicate with replace, decision 0061);
--   another: a draft beside it; today's current program is pinned so it stays current;
--   past:    published and archived now, dated by when it ran, with its workouts released.
-- Past workouts for current and another wait for the first publish.
create or replace function public.commit_import(p_batch_id uuid, p_idempotency_key uuid, p_review jsonb, p_draft jsonb, p_history jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  b public.import_batches;
  e public.service_enrollments;
  placement text := coalesce(p_review->>'placement', 'current');
  current_id uuid;
  new_id uuid;
  rev uuid;
  start_date date;
  week_count integer;
begin
  select * into b from public.import_batches where id = p_batch_id for update;
  if not found or not private.staff_can_access_client(b.client_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if b.status = 'committed' then
    if b.idempotency_key = p_idempotency_key then return b.program_id; end if;
    raise exception 'this import is already saved' using errcode = '55000';
  end if;
  if b.status = 'cancelled' then
    raise exception 'this import was cancelled' using errcode = '55000';
  end if;
  if p_idempotency_key is null or not private.import_review_ok(p_review) then
    raise exception 'invalid review' using errcode = '22023';
  end if;
  if placement = 'past' and not private.staff_can_publish_for_client(b.client_id) then
    raise exception 'saving a past program publishes it, which needs publishing rights' using errcode = '42501';
  end if;
  if private.import_open_issues(b.result, p_review) > 0 then
    raise exception '% item(s) still need a decision', private.import_open_issues(b.result, p_review) using errcode = '22023';
  end if;
  if p_draft->>'service' is distinct from b.service::text then
    raise exception 'the program is for another service' using errcode = '22023';
  end if;
  if jsonb_typeof(p_history) <> 'array' or jsonb_array_length(p_history) > 400 or octet_length(p_history::text) > 2097152 then
    raise exception 'too many past workouts' using errcode = '22023';
  end if;
  if jsonb_array_length(p_history) > 0 and coalesce(p_review->>'scope', 'program') <> 'program_and_results' then
    raise exception 'past workouts need "Program and past results"' using errcode = '22023';
  end if;

  select * into e from public.service_enrollments where id = b.enrollment_id;
  current_id := private.current_program_id(e.id);

  -- create_program re-checks access and a live service; save_draft checks the document.
  new_id := public.create_program_with_draft(b.enrollment_id, p_draft);
  select id into rev from public.program_revisions where program_id = new_id and status = 'draft';

  -- Every workout must point at a day and exercises of the new draft, with values in range.
  begin
    if exists (
      select 1 from jsonb_array_elements(p_history) s
      where not exists (select 1 from public.workout_days d where d.id = (s->>'dayId')::uuid and d.revision_id = rev)
        or (s->>'performedOn')::date not between date '1900-01-01' and current_date + 1
        or (s->>'startTime' is not null and (s->>'startTime')::time is null)
        or (s->>'endTime' is not null and (s->>'endTime')::time is null)
        or jsonb_typeof(coalesce(s->'sets', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(s->'sets', '[]'::jsonb)) > 300
        or exists (
          select 1 from jsonb_array_elements(coalesce(s->'sets', '[]'::jsonb)) st
          where not exists (select 1 from public.program_exercises x where x.id = (st->>'exerciseId')::uuid and x.revision_id = rev)
            or (st->>'setNumber')::integer not between 1 and 50
            or coalesce((st->>'loadValue')::numeric, 0) not between 0 and 10000
            or coalesce((st->>'reps')::numeric, 0) not between 0 and 1000
            or (st->>'loadMode') not in ('external', 'assisted', 'bodyweight', 'stack')
            or (st->>'loadUnit') not in ('lb', 'kg')))
    then
      raise exception 'a past workout doesn''t match the program' using errcode = '22023';
    end if;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'a past workout has an invalid value' using errcode = '22023';
  end;
  if jsonb_array_length(p_history) > 0 then
    insert into public.import_pending_history (program_id, batch_id, client_id, sessions, created_by)
    values (new_id, b.id, b.client_id, p_history, (select auth.uid()));
  end if;

  if placement = 'current' and current_id is not null then
    update public.programs set replaces_program_id = current_id where id = new_id;
  elsif placement in ('another', 'past') and current_id is not null then
    update public.service_enrollments set current_program_id = current_id where id = e.id;
  end if;

  if placement = 'past' then
    perform public.publish_revision(new_id, 1);
    start_date := nullif(p_review->>'startDate', '')::date;
    week_count := jsonb_array_length(coalesce(p_draft->'weeks', '[]'::jsonb));
    update public.programs p set archived_at = coalesce(
      ((start_date + 7 * greatest(week_count, 1) - 1) + time '18:00') at time zone c.timezone, now())
    from public.clients c where p.id = new_id and c.id = p.client_id;
  end if;

  update public.import_batches set status = 'committed', program_id = new_id, idempotency_key = p_idempotency_key,
    review = p_review, review_version = review_version + 1, result = result - 'sourceItems', committed_at = now(), updated_at = now()
  where id = b.id;
  return new_id;
end;
$$;

revoke all on function private.release_import_history(uuid, uuid) from public, anon, authenticated;
revoke all on function public.commit_import(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.commit_import(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
-- create or replace keeps the grants on publish_revision (00063) and the two review helpers (00069).
