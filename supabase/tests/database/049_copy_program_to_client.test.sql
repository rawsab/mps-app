-- Copying a training program for another client (decision 0080). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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
select id as grace_meso from public.service_enrollments where client_id = :grace and service = 'mesocycle' \gset
select id as grace_pt from public.service_enrollments where client_id = :grace and service = 'personal_training' \gset
select id as lucas_meso from public.service_enrollments where client_id = :lucas and service = 'mesocycle' \gset
select id as sofia_meso from public.service_enrollments where client_id = :sofia and service = 'mesocycle' \gset

-- Priya (coach) works with Maya and Grace, not Lucas or Sofia.
select pg_temp.act_as(:coach);
select public.create_program(:'maya_meso') as source \gset
select public.save_draft(:'source', null, (select doc from pg_temp.drafts)) is not null as ok \gset

select public.copy_program_to_client(:'source', :'grace_meso', (select doc from pg_temp.drafts) || '{"title": "Split for Grace"}') as copy \gset
select is((select client_id from public.programs where id = :'copy'), :grace::uuid, 'the copy belongs to the other client');
select is(public.get_program_draft(:'copy') #>> '{draft,title}', 'Split for Grace', 'the copy holds the sent document as a draft');
select is((select count(*)::integer from public.program_revisions where program_id = :'copy' and status = 'published'), 0, 'nothing is published');
select is(public.get_program_draft(:'source') #>> '{draft,title}', 'Split', 'the source is untouched');

select throws_ok(format($$select public.copy_program_to_client(%L, %L, %L)$$, :'source', :'grace_pt', (select doc from pg_temp.drafts)),
  '22023', null, 'the other client needs the same service');
select throws_ok(format($$select public.copy_program_to_client(%L, %L, %L)$$, :'source', :'lucas_meso', (select doc from pg_temp.drafts)),
  '42501', null, 'a coach cannot copy to a client they do not work with');

select pg_temp.act_as(:admin);
select throws_ok(format($$select public.copy_program_to_client(%L, %L, %L)$$, :'source', :'sofia_meso', (select doc from pg_temp.drafts)),
  '55000', null, 'an ended service is refused');

select pg_temp.act_as(null);
select throws_ok(format($$select public.copy_program_to_client(%L, %L, %L)$$, :'source', :'grace_meso', '{}'),
  '42501', null, 'anonymous callers cannot copy');

select * from finish();
rollback;
