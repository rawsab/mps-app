-- Repeating programs: cycles of the same days (decision 0100). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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
\set user_a   '''00000000-0000-4000-a000-000000000012'''
\set client_a '''10000000-0000-4000-b000-000000000002'''
\set day      '''33000000-0000-4000-d000-000000000001'''
\set press    '''31000000-0000-4000-d000-000000000002'''

truncate public.programs cascade;

create table pg_temp.drafts (doc jsonb not null);
grant select on pg_temp.drafts to authenticated;
insert into pg_temp.drafts values ($json$
{
  "schemaVersion": 1, "service": "personal_training", "title": "PT day", "programTheme": "", "compactLoad": false, "repeats": true, "coachNotes": "", "sharedSections": [], "resources": [],
  "weeks": [{"id": "32000000-0000-4000-d000-000000000001", "index": 1, "label": "", "startDate": null,
    "days": [{"id": "33000000-0000-4000-d000-000000000001", "label": "", "scheduledDate": null, "useSections": false,
      "sections": [{"id": "30000000-0000-4000-d000-000000000002", "kind": "main", "title": "Main", "instructions": "",
        "exercises": [{"id": "31000000-0000-4000-d000-000000000002", "logicalKey": "chest-press", "name": "Chest press machine",
          "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Chest"],
          "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
            {"effort": {"kind": "reps", "reps": {"min": 10, "max": 12}, "perSide": false},
             "load": {"mode": "external", "value": {"min": 50, "max": 50}, "unit": "lb"}, "rir": {"min": 1, "max": 2}, "rpe": null, "annotations": []}]}}]}]}]}]
}
$json$);

select id as enr from public.service_enrollments where client_id = :client_a and service = 'personal_training' \gset
select pg_temp.act_as(:admin);
select public.create_program(:'enr') as prog \gset
select public.save_draft(:'prog', null, (select doc from pg_temp.drafts)) is not null as ok \gset
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), 'repeats saves and reads back unchanged');
select public.publish_revision(:'prog', 1) is not null as ok \gset

select pg_temp.act_as(:user_a);
select throws_ok(format($$select public.start_session(%L, %L, 2)$$, :'prog', :day), '22023', null, 'cycle 2 needs a workout logged in cycle 1');
select public.start_session(:'prog', :day) ->> 'id' as s1 \gset
select public.start_session(:'prog', :day, 2) ->> 'id' as s2 \gset
select isnt(:'s1'::text, :'s2'::text, 'cycle 2 is a separate session for the same day');
select is(public.start_session(:'prog', :day, 2) ->> 'id', :'s2', 'starting a cycle twice returns the same session');
select is((select jsonb_agg(x ->> 'cycle' order by x ->> 'cycle') from jsonb_array_elements(public.get_training_log(:'prog')) x), '["1", "2"]'::jsonb,
  'the log returns both cycles');
select throws_ok(format($$select public.start_session(%L, %L, 0)$$, :'prog', :day), '22023', null, 'cycle numbers start at 1');
select pg_temp.act_as(:admin);
select throws_ok(format($$select public.start_session(%L, %L, 4)$$, :'prog', :day), '22023', null, 'a cycle cannot be skipped, for staff too');

-- Deleting cycles (staff only, never the last one, later cycles move down).
select public.start_session(:'prog', :day, 3) is not null as ok \gset
select pg_temp.act_as(:user_a);
select throws_ok(format($$select public.delete_training_cycle(%L, 2)$$, :'prog'), '42501', null, 'a client cannot delete a cycle');
select pg_temp.act_as(:admin);
select public.delete_training_cycle(:'prog', 2);
select is((select jsonb_agg(x ->> 'cycle' order by x ->> 'cycle') from jsonb_array_elements(public.get_training_log(:'prog')) x), '["1", "2"]'::jsonb,
  'cycle 3 became cycle 2 after cycle 2 was deleted');
select throws_ok(format($$select public.delete_training_cycle(%L, 5)$$, :'prog'), '22023', null, 'an empty cycle has nothing to delete');
select public.delete_training_cycle(:'prog', 1);
select throws_ok(format($$select public.delete_training_cycle(%L, 1)$$, :'prog'), '22023', null, 'the last cycle cannot be deleted');
select is((select count(*)::int from public.training_sessions), 1, 'one session remains');

select * from finish();
rollback;
