-- Import placement and past results, phases B and C (decision 0084). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  if uid is null then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set admin    '''00000000-0000-4000-a000-000000000001'''
\set coach    '''00000000-0000-4000-a000-000000000002'''
\set maya     '''10000000-0000-4000-b000-000000000001'''
\set sofia    '''10000000-0000-4000-b000-000000000003'''
\set lucas    '''10000000-0000-4000-b000-000000000006'''
\set grace    '''10000000-0000-4000-b000-000000000009'''
\set user_a   '''00000000-0000-4000-a000-000000000011'''

truncate public.programs cascade;

create table pg_temp.drafts (doc jsonb not null);
grant select on pg_temp.drafts to authenticated;
insert into pg_temp.drafts values ($json$
{
  "schemaVersion": 1, "service": "mesocycle", "title": "Split", "programTheme": "", "compactLoad": true, "coachNotes": "", "sharedSections": [], "resources": [],
  "weeks": [{"id": "32000000-0000-4000-d000-000000000001", "index": 1, "label": "", "startDate": null,
    "days": [
      {"id": "33000000-0000-4000-d000-000000000001", "label": "", "scheduledDate": null, "useSections": true,
        "sections": [{"id": "30000000-0000-4000-d000-000000000001", "kind": "main", "title": "Strength", "instructions": "",
          "exercises": [{"id": "31000000-0000-4000-d000-000000000001", "logicalKey": "squat", "name": "Squat",
            "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Quads"],
            "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
              {"effort": {"kind": "reps", "reps": {"min": 5, "max": 5}, "perSide": false}, "load": null, "rir": {"min": 2, "max": 2}, "rpe": null, "annotations": []}]}}]}]},
      {"id": "33000000-0000-4000-d000-000000000002", "label": "", "scheduledDate": null, "useSections": false,
        "sections": [{"id": "30000000-0000-4000-d000-000000000002", "kind": "main", "title": "Main", "instructions": "",
          "exercises": [{"id": "31000000-0000-4000-d000-000000000002", "logicalKey": "row", "name": "Row",
            "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Back"],
            "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
              {"effort": {"kind": "reps", "reps": {"min": 8, "max": 8}, "perSide": false}, "load": null, "rir": {"min": 2, "max": 2}, "rpe": null, "annotations": []}]}}]}]}]}]
}
$json$);



create table pg_temp.results (doc jsonb not null);
grant select on pg_temp.results to authenticated;
insert into pg_temp.results values ($json$
{
  "schemaVersion": 1,
  "source": {"fileName": "block.xlsx", "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "sizeBytes": 2048, "kind": "xlsx"},
  "parser": {"name": "mps-ooxml", "version": "0.1.0"},
  "document": {"title": null, "subject": null, "creator": "Coach Name", "lastModifiedBy": null, "created": null, "modified": null, "application": null},
  "profile": {"id": "mps-mesocycle", "version": "0.1.0", "status": "needs_review", "service": "mesocycle"},
  "program": null, "history": {"sessions": [], "bodyweights": [], "nutritionLogs": []}, "nutritionTargets": [],
  "sourceItems": [{"id": "W!C3", "role": "prescription"}, {"id": "W!D3", "role": "result"}],
  "issues": [
    {"id": "issue-1", "code": "RIR_DATE_CONVERTED", "severity": "blocking", "message": "", "sourceItemIds": ["W!C3"], "proposal": "RIR range 1-2"},
    {"id": "issue-2", "code": "LOAD_ANNOTATION", "severity": "blocking", "message": "", "sourceItemIds": ["W!D3"], "proposal": null},
    {"id": "issue-3", "code": "BAND_LOAD", "severity": "info", "message": "", "sourceItemIds": ["W!C3"], "proposal": null}
  ]
}
$json$);
create function pg_temp.review(placement text, scope text default 'program_and_results') returns jsonb language sql as $$
  select jsonb_build_object('scope', scope, 'placement', placement, 'loadUnit', 'lb', 'title', 'Split', 'startDate', '2026-10-05',
    'decisions', '[{"issueId": "issue-1", "action": "keep"}, {"issueId": "issue-2", "action": "keep"}]'::jsonb);
$$;
-- The 047 draft with its ids moved to their own range, so each program has distinct rows.
create function pg_temp.doc(tag text) returns jsonb language sql as $$
  select replace((select doc from pg_temp.drafts)::text, '-4000-d000-', '-4000-' || tag || '-')::jsonb;
$$;
create function pg_temp.history(tag text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('dayId', '33000000-0000-4000-' || tag || '-000000000001', 'performedOn', '2026-10-05',
    'startTime', '18:00', 'endTime', '19:05', 'notes', 'Squat, set 2: ds',
    'sets', jsonb_build_array(
      jsonb_build_object('exerciseId', '31000000-0000-4000-' || tag || '-000000000001', 'setNumber', 1, 'loadMode', 'external', 'loadValue', 225, 'loadUnit', 'lb', 'reps', 5),
      jsonb_build_object('exerciseId', '31000000-0000-4000-' || tag || '-000000000001', 'setNumber', 2, 'loadMode', 'external', 'loadValue', 205, 'loadUnit', 'lb', 'reps', 6.5))));
$$;
grant execute on function pg_temp.review(text, text), pg_temp.doc(text), pg_temp.history(text) to authenticated, anon;

select id as maya_meso from public.service_enrollments where client_id = :maya and service = 'mesocycle' \gset

-- Maya's live program, current because it's the only one.
select pg_temp.act_as(:admin);
select public.create_program_with_draft(:'maya_meso', pg_temp.doc('a000')) as live \gset
select public.publish_revision(:'live', 1) is not null as ok \gset
create function pg_temp.batch() returns uuid language sql as $$
  select public.create_import_batch((select id from public.service_enrollments where client_id = '10000000-0000-4000-b000-000000000001' and service = 'mesocycle'),
    (select doc from pg_temp.results), pg_temp.review('current'));
$$;
grant execute on function pg_temp.batch() to authenticated;

-- Another program: a draft beside the current one, which is pinned; workouts wait for publishing.
select pg_temp.batch() as b1 \gset
select public.commit_import(:'b1', gen_random_uuid(), pg_temp.review('another'), pg_temp.doc('b001'), pg_temp.history('b001')) as p1 \gset
select is((select current_program_id from public.service_enrollments where id = :'maya_meso'), :'live'::uuid, 'another: today''s current program is pinned');
select is((select count(*)::integer from public.import_pending_history where program_id = :'p1'), 1, 'past workouts wait for the first publish');
select is((select count(*)::integer from public.training_sessions where program_id = :'p1'), 0, 'nothing reaches the log before publishing');

select pg_temp.act_as(:user_a);
select is((select count(*)::integer from public.import_pending_history), 0, 'clients never read waiting workouts');

select pg_temp.act_as(:admin);
select public.publish_revision(:'p1', 1) is not null as ok \gset
select results_eq(format($$select status::text, performed_on, notes, (completed_at - started_at)::text from public.training_sessions where program_id = %L$$, :'p1'),
  $$values ('completed', date '2026-10-05', 'Squat, set 2: ds', '01:05:00')$$, 'publishing releases a completed, dated workout');
select results_eq(format($$select set_number, load_value, load_unit::text, reps from public.logged_sets where client_id = %L and session_id in (select id from public.training_sessions where program_id = %L) order by set_number$$, :maya, :'p1'),
  $$values (1, 225::numeric, 'lb', 5::numeric), (2, 205::numeric, 'lb', 6.5::numeric)$$, 'with its logged sets');
select is((select bool_and(s.updated_by = :admin::uuid) from public.training_sessions s where program_id = :'p1'), true, 'released workouts are the importer''s entries');
select is((select history_summary from public.import_batches where id = :'b1'), '{"sets": 2, "skipped": 0, "sessions": 1}'::jsonb, 'the batch records what was released');
select is((select count(*)::integer from public.import_pending_history where program_id = :'p1'), 0, 'nothing is left waiting');

-- Current program: the draft replaces today's current program when first published.
select pg_temp.batch() as b2 \gset
select public.commit_import(:'b2', gen_random_uuid(), pg_temp.review('current', 'program'), pg_temp.doc('b002')) as p2 \gset
select is((select replaces_program_id from public.programs where id = :'p2'), :'live'::uuid, 'current: the draft is linked to the program it replaces');

-- Past program: published and archived now, dated by when it ran, workouts released at once.
select pg_temp.act_as(:coach);
select pg_temp.batch() as b3 \gset
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('past'), pg_temp.doc('b003'), pg_temp.history('b003'))$$, :'b3'),
  '42501', null, 'a past program needs publishing rights');
select pg_temp.act_as(:admin);
select public.commit_import(:'b3', gen_random_uuid(), pg_temp.review('past'), pg_temp.doc('b003'), pg_temp.history('b003')) as p3 \gset
select results_eq(format($$select current_revision_id is not null, (archived_at at time zone 'America/Toronto')::date from public.programs where id = %L$$, :'p3'),
  $$values (true, date '2026-10-11')$$, 'past: published, and archived on its last day (one week from 5 October)');
select is((select count(*)::integer from public.training_sessions where program_id = :'p3'), 1, 'past: its workouts are in the log straight away');
select is((select current_program_id from public.service_enrollments where id = :'maya_meso'), :'live'::uuid, 'past: the current program stays current');

-- Bad workouts are refused and nothing is created.
select pg_temp.batch() as b4 \gset
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('another'), pg_temp.doc('b004'), pg_temp.history('b999'))$$, :'b4'),
  '22023', null, 'workouts must point at the new program''s days and exercises');
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('another', 'program'), pg_temp.doc('b004'), pg_temp.history('b004'))$$, :'b4'),
  '22023', null, 'workouts need "Program and past results"');

select * from finish();
rollback;
