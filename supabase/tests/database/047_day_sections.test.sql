-- "Use sections" per day, with older rows following their week (decision 0078). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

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
  "schemaVersion": 1, "service": "mesocycle", "title": "Split", "programTheme": "", "compactLoad": false, "coachNotes": "", "sharedSections": [], "resources": [],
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
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), 'each day keeps its own sections setting');

-- A draft saved by an older editor has the setting on the week only.
select public.save_draft(:'prog', 1, jsonb_set((select doc from pg_temp.drafts) #- '{weeks,0,days,0,useSections}' #- '{weeks,0,days,1,useSections}',
  '{weeks,0,useSections}', 'true')) is not null as ok \gset
select is(public.get_program_draft(:'prog') #> '{draft,weeks,0,days}' @? '$[*] ? (@.useSections != true)', false,
  'days without a setting take their week''s');
select is(public.get_program_draft(:'prog') #> '{draft,weeks,0}' ? 'useSections', false, 'the week no longer carries the setting');

-- Rows written before this migration have no day value and follow their week.
select pg_temp.reset_role();
update public.workout_days set use_sections = null where id = :day_off;
update public.program_weeks set use_sections = false;
select pg_temp.act_as(:coach);
select is(public.get_program_draft(:'prog') #>> '{draft,weeks,0,days,1,useSections}', 'false', 'a day with no value follows its week');

select pg_temp.act_as(:admin);
select public.publish_revision(:'prog', 2) is not null as ok \gset

select pg_temp.reset_role();
select throws_ok(format($$update public.workout_days set use_sections = false where id = %L$$, :day_on), '55000', null,
  'a published day''s setting is immutable');

select pg_temp.act_as(:user_a);
select public.start_session(:'prog', :day_on) ->> 'id' as session \gset
select is(public.get_training_log(:'prog') -> 0 #>> '{day,useSections}', 'true', 'the training log carries the session day''s setting');
select is(public.get_training_log(:'prog') -> 0 ? 'useSections', false, 'the session itself no longer carries the setting');

select * from finish();
rollback;
