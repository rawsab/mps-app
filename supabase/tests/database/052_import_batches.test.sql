-- Import batches, Phase A (decision 0083). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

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
create function pg_temp.review(decisions jsonb) returns jsonb language sql as $$
  select jsonb_build_object('scope', 'program', 'loadUnit', 'lb', 'title', 'Split', 'decisions', decisions);
$$;
grant execute on function pg_temp.review(jsonb) to authenticated, anon;

select id as maya_meso from public.service_enrollments where client_id = :maya and service = 'mesocycle' \gset
select id as grace_pt from public.service_enrollments where client_id = :grace and service = 'personal_training' \gset
select id as lucas_meso from public.service_enrollments where client_id = :lucas and service = 'mesocycle' \gset

select pg_temp.act_as(:coach);
select public.create_import_batch(:'maya_meso', (select doc from pg_temp.results), pg_temp.review('[]')) as batch \gset
select results_eq(format($$select client_id, service::text, file_name, size_bytes, status::text from public.import_batches where id = %L$$, :'batch'),
  format($$values (%L::uuid, 'mesocycle', 'block.xlsx', 2048, 'reviewing')$$, :maya), 'a coach starts an import for their client');
select throws_ok(format($$select public.create_import_batch(%L, %L, pg_temp.review('[]'))$$, :'grace_pt', (select doc from pg_temp.results)),
  '22023', null, 'the file must match the service');
select throws_ok(format($$select public.create_import_batch(%L, %L, pg_temp.review('[]'))$$, :'lucas_meso', (select doc from pg_temp.results)),
  '42501', null, 'not for a client the coach does not work with');
select throws_ok(format($$select public.create_import_batch(%L, '{"schemaVersion": 1}', pg_temp.review('[]'))$$, :'maya_meso'),
  '22023', null, 'anything but an import result is refused');

select is(public.save_import_review(:'batch', 1, pg_temp.review('[{"issueId": "issue-1", "action": "accept"}]')), 2, 'choices save with a version');
select throws_ok(format($$select public.save_import_review(%L, 1, pg_temp.review('[]'))$$, :'batch'), 'PT409', null, 'a stale review is refused');

select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('[]'), %L)$$, :'batch', (select doc from pg_temp.drafts)),
  '22023', null, 'an issue without a choice blocks saving');
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('[{"issueId": "issue-1", "action": "exclude"}]'), %L)$$, :'batch', (select doc from pg_temp.drafts)),
  '22023', null, 'leaving something out needs a reason');
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('[{"issueId": "issue-1", "action": "accept"}]'), %L)$$, :'batch',
  (select doc from pg_temp.drafts) || '{"service": "personal_training"}'), '22023', null, 'the program must be for the batch''s service');

select public.commit_import(:'batch', '99000000-0000-4000-a000-000000000001', pg_temp.review('[{"issueId": "issue-1", "action": "accept"}]'), (select doc from pg_temp.drafts)) as prog \gset
select is((select client_id from public.programs where id = :'prog'), :maya::uuid, 'saving makes a draft program for the client; past-result issues don''t block');
select is((select status::text from public.import_batches where id = :'batch'), 'committed', 'the batch is committed');
select is((select result ? 'sourceItems' from public.import_batches where id = :'batch'), false, 'the bulky source items are dropped');
select is(public.commit_import(:'batch', '99000000-0000-4000-a000-000000000001', pg_temp.review('[]'), '{}'), :'prog'::uuid, 'a retry returns the same program');
select throws_ok(format($$select public.commit_import(%L, gen_random_uuid(), pg_temp.review('[]'), '{}')$$, :'batch'), '55000', null, 'a second save is refused');
select throws_ok(format($$select public.cancel_import(%L)$$, :'batch'), '55000', null, 'a saved import cannot be cancelled');

select public.create_import_batch(:'maya_meso', (select doc from pg_temp.results), pg_temp.review('[]')) as other \gset
select public.cancel_import(:'other');
select throws_ok(format($$select public.save_import_review(%L, 1, pg_temp.review('[]'))$$, :'other'), '55000', null, 'a cancelled import is finished');

select pg_temp.act_as(:user_a);
select is((select count(*)::integer from public.import_batches), 0, 'clients never read import batches');

select pg_temp.act_as(null);
select throws_ok('select count(*) from public.import_batches', '42501', null, 'anonymous callers cannot read them');

select pg_temp.reset_role();
update public.import_batches set updated_at = now() - interval '8 days' where id = :'other';
select private.purge_import_batches();
select is((select count(*)::integer from public.import_batches), 1, 'unfinished imports go after 7 days; saved ones stay');

select * from finish();
rollback;
