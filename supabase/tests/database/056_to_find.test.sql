-- "?" for reps or weight: a distinct prescribed value the client replaces with real numbers (decision 0098). Run with: pnpm test:db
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
\set day      '''33000000-0000-4000-d000-000000000001'''
\set press    '''31000000-0000-4000-d000-000000000002'''

truncate public.programs cascade;

create table pg_temp.drafts (doc jsonb not null);
grant select on pg_temp.drafts to authenticated;
insert into pg_temp.drafts values ($json$
{
  "schemaVersion": 1, "service": "mesocycle", "title": "Find it", "programTheme": "", "compactLoad": false, "coachNotes": "", "sharedSections": [], "resources": [],
  "weeks": [{"id": "32000000-0000-4000-d000-000000000001", "index": 1, "label": "", "startDate": null,
    "days": [{"id": "33000000-0000-4000-d000-000000000001", "label": "", "scheduledDate": null, "useSections": false,
      "sections": [{"id": "30000000-0000-4000-d000-000000000002", "kind": "main", "title": "Main", "instructions": "",
        "exercises": [{"id": "31000000-0000-4000-d000-000000000002", "logicalKey": "chest-press", "name": "Chest press",
          "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Chest"],
          "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
            {"effort": {"kind": "to_find", "perSide": true},
             "load": {"mode": "to_find"}, "rir": {"min": 1, "max": 2}, "rpe": null, "annotations": []}]}}]}]}]}]
}
$json$);

select id as enr from public.service_enrollments where client_id = :client_a and service = 'mesocycle' \gset
select pg_temp.act_as(:coach);
select public.create_program(:'enr') as prog \gset
select public.save_draft(:'prog', null, (select doc from pg_temp.drafts)) is not null as ok \gset
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), '"?" reps and weight save and read back unchanged');
select is((select effort_min from public.prescribed_sets where effort_kind = 'to_find'), null, '"?" reps store no number, not zero');
select is((select load_min from public.prescribed_sets where load_mode = 'to_find'), null, '"?" weight stores no number, not zero');

select pg_temp.reset_role();
select throws_ok($$update public.prescribed_sets set effort_min = 0, effort_max = 0 where effort_kind = 'to_find'$$, '23514', null,
  'the database refuses a number on "?" reps');

select pg_temp.act_as(:admin);
select public.publish_revision(:'prog', 1) is not null as ok \gset

select pg_temp.act_as(:user_a);
select public.start_session(:'prog', :day) ->> 'id' as session \gset
select is(public.save_logged_set('96000000-0000-4000-a000-000000000001', :'session', :press, 1, 'external', 135, 'lb', 9) ->> 'reps', '9',
  'the client logs the real reps and weight');
select throws_ok(format($$select public.save_logged_set('96000000-0000-4000-a000-000000000002', %L, %L, 2, 'to_find', null, null, 9)$$, :'session', :press),
  '22023', null, 'a logged set cannot itself be "?"');

select * from finish();
rollback;
