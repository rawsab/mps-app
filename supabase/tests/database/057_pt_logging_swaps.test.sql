-- Personal training logging and exercise swaps (decision 0099). Run with: pnpm test:db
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
\set user_a   '''00000000-0000-4000-a000-000000000012'''
\set client_a '''10000000-0000-4000-b000-000000000002'''
\set day      '''33000000-0000-4000-d000-000000000001'''
\set press    '''31000000-0000-4000-d000-000000000002'''

truncate public.programs cascade;

create table pg_temp.drafts (doc jsonb not null);
grant select on pg_temp.drafts to authenticated;
insert into pg_temp.drafts values ($json$
{
  "schemaVersion": 1, "service": "personal_training", "title": "PT day", "programTheme": "", "compactLoad": false, "coachNotes": "", "sharedSections": [], "resources": [],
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

select pg_temp.act_as(:admin);
select public.publish_revision(:'prog', 1) is not null as ok \gset

select pg_temp.act_as(:user_a);
select public.start_session(:'prog', :day) ->> 'id' as session \gset
select is(public.save_logged_set('97000000-0000-4000-a000-000000000001', :'session', :press, 1, 'external', 55, 'lb', 10) ->> 'reps', '10',
  'a personal training client logs what they did');
select is(public.save_exercise_swap(:'session', :press, '  Incline dumbbell press ') ->> 'name', 'Incline dumbbell press',
  'the client records a swap, trimmed');
select is(public.get_training_log(:'prog') -> 0 -> 'swaps' -> 0 ->> 'name', 'Incline dumbbell press', 'the log returns the swap');
select throws_ok(format($$select public.save_exercise_swap(%L, '31000000-0000-4000-d000-0000000000ff', 'Dips')$$, :'session'),
  '22023', null, 'a swap needs an exercise from that workout');
select throws_ok($$insert into public.session_exercise_swaps (session_id, client_id, revision_id, exercise_id, performed_name) select session_id, client_id, revision_id, exercise_id, 'x' from public.session_exercise_swaps$$,
  '42501', null, 'swaps can only be written through the function');

select pg_temp.act_as(:admin);
select is(public.get_training_log(:'prog') -> 0 -> 'swaps' -> 0 ->> 'name', 'Incline dumbbell press', 'staff read the swap beside the prescription');

select pg_temp.act_as(:user_a);
select public.save_exercise_swap(:'session', :press, ' ');
select is(jsonb_array_length(public.get_training_log(:'prog') -> 0 -> 'swaps'), 0, 'a blank name removes the swap');

select * from finish();
rollback;
