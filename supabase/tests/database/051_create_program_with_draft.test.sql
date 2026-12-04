-- A new training program with its first draft, in one transaction (decision 0082). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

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
grant execute on all functions in schema pg_temp to anon, authenticated;

\set admin    '''00000000-0000-4000-a000-000000000001'''
\set coach    '''00000000-0000-4000-a000-000000000002'''
\set maya     '''10000000-0000-4000-b000-000000000001'''
\set sofia    '''10000000-0000-4000-b000-000000000003'''
\set lucas    '''10000000-0000-4000-b000-000000000006'''
\set grace    '''10000000-0000-4000-b000-000000000009'''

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

select id as maya_meso from public.service_enrollments where client_id = :maya and service = 'mesocycle' \gset
select id as lucas_meso from public.service_enrollments where client_id = :lucas and service = 'mesocycle' \gset
select id as sofia_meso from public.service_enrollments where client_id = :sofia and service = 'mesocycle' \gset

select pg_temp.act_as(:coach);
select public.create_program_with_draft(:'maya_meso', (select doc from pg_temp.drafts)) as prog \gset
select is((select client_id from public.programs where id = :'prog'), :maya::uuid, 'the program is made on the enrollment''s client');
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), 'its first draft is the sent document');
select is((select count(*)::integer from public.program_revisions where program_id = :'prog' and status = 'published'), 0, 'nothing is published');

select throws_ok(format($$select public.create_program_with_draft(%L, %L)$$, :'maya_meso', (select doc from pg_temp.drafts) || '{"service": "personal_training"}'),
  '22023', null, 'a document for another service is refused');
select is((select count(*)::integer from public.programs), 1, 'a refused document leaves no empty program');
select throws_ok(format($$select public.create_program_with_draft(%L, %L)$$, :'lucas_meso', (select doc from pg_temp.drafts)),
  '42501', null, 'a coach cannot create for a client they do not work with');

select pg_temp.act_as(null);
select throws_ok(format($$select public.create_program_with_draft(%L, '{}')$$, :'maya_meso'),
  '42501', null, 'anonymous callers cannot create programs');

select * from finish();
rollback;
