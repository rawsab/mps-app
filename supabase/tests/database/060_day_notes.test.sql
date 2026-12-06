-- Day notes round trip, and reach the client through the training log (decision 0103). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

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
  "schemaVersion": 1, "service": "mesocycle", "title": "Machines", "programTheme": "", "compactLoad": false, "coachNotes": "", "sharedSections": [], "resources": [],
  "weeks": [{"id": "32000000-0000-4000-d000-000000000001", "index": 1, "label": "", "startDate": null,
    "days": [{"id": "33000000-0000-4000-d000-000000000001", "label": "", "scheduledDate": null, "useSections": false, "notes": "Keep the dowel on your back.",
      "sections": [{"id": "30000000-0000-4000-d000-000000000002", "kind": "main", "title": "Main", "instructions": "",
        "exercises": [{"id": "31000000-0000-4000-d000-000000000002", "logicalKey": "chest-press", "name": "Chest press machine",
          "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Chest"],
          "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
            {"effort": {"kind": "reps", "reps": {"min": 10, "max": 12}, "perSide": false},
             "load": {"mode": "stack", "value": {"min": 7, "max": 8}}, "rir": {"min": 1, "max": 2}, "rpe": null, "annotations": []}]}}]}]}]}]
}
$json$);

select id as enr from public.service_enrollments where client_id = :client_a and service = 'mesocycle' \gset
select pg_temp.act_as(:coach);
select public.create_program(:'enr') as prog \gset
select public.save_draft(:'prog', null, (select doc from pg_temp.drafts)) is not null as ok \gset
select is(public.get_program_draft(:'prog') -> 'draft', (select doc from pg_temp.drafts), 'a day note saves and reads back unchanged');
select throws_ok(format($$select public.save_draft(%L, 1, %L::jsonb)$$, :'prog', replace((select doc::text from pg_temp.drafts), 'Keep the dowel on your back.', repeat('x', 5001))), '23514', null, 'a day note is capped at 5000 characters');

select pg_temp.act_as(:admin);
select public.publish_revision(:'prog', 1) is not null as ok \gset
select pg_temp.act_as(:user_a);
select public.start_session(:'prog', :day) is not null as ok \gset
select is(public.get_training_log(:'prog') -> 0 -> 'day' ->> 'notes', 'Keep the dowel on your back.', 'the client sees the day note in the log');

select * from finish();
rollback;
