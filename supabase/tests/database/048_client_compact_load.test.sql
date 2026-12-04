-- Compact load for the client is saved with the draft and published with it (decision 0079). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema pg_temp to authenticated;

\set admin    '''00000000-0000-4000-a000-000000000001'''
\set coach    '''00000000-0000-4000-a000-000000000002'''
\set user_a   '''00000000-0000-4000-a000-000000000011'''
\set client_a '''10000000-0000-4000-b000-000000000001'''
\set day_on   '''33000000-0000-4000-d000-000000000001'''
\set day_off  '''33000000-0000-4000-d000-000000000002'''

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

select id as enr from public.service_enrollments where client_id = :client_a and service = 'mesocycle' \gset
select pg_temp.act_as(:coach);
select public.create_program(:'enr') as prog \gset
select public.save_draft(:'prog', null, (select doc from pg_temp.drafts)) is not null as ok \gset
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), 'the setting saves and reads back');
select throws_ok(format($$select public.save_draft(%L, 1, %L)$$, :'prog', jsonb_set((select doc from pg_temp.drafts), '{compactLoad}', '"yes"')),
  '22023', null, 'only true or false is accepted');
select public.save_draft(:'prog', 1, (select doc from pg_temp.drafts) - 'compactLoad') is not null as ok \gset
select is(public.get_program_draft(:'prog') #>> '{draft,compactLoad}', 'false', 'a document without the setting saves it off');
select public.save_draft(:'prog', 2, (select doc from pg_temp.drafts)) is not null as ok \gset

select pg_temp.act_as(:admin);
select public.publish_revision(:'prog', 3) is not null as ok \gset

select pg_temp.act_as(:user_a);
select is(public.get_published_program(:'prog') #>> '{document,compactLoad}', 'true', 'the client reads the published setting');

select pg_temp.reset_role();
select throws_ok(format($$update public.program_revisions set compact_load = false where program_id = %L and status = 'published'$$, :'prog'), '55000', null,
  'a published revision''s setting is immutable');
select is(has_column_privilege('anon', 'public.program_revisions', 'compact_load', 'select'), false, 'anonymous callers cannot read it');

select * from finish();
rollback;
