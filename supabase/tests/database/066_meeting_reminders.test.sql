-- Manual meeting reminders (decision 0113). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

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

\set coach   '''00000000-0000-4000-a000-000000000002'''
\set coach_b '''00000000-0000-4000-a000-000000000003'''
\set user_a  '''00000000-0000-4000-a000-000000000011'''

-- A meeting for a client of the first coach, and one claimed reminder.
create temp table m as
  select id, client_id from public.meetings where coach_id = :coach::uuid and status = 'scheduled' limit 1;
grant select on m to authenticated;
select isnt((select count(*)::int from m), 0, 'the seed has a scheduled meeting for the coach');

select is(public.claim_meeting_reminder((select id from m), :coach::uuid), null::timestamptz, 'the first reminder is claimed');
select isnt(public.claim_meeting_reminder((select id from m), :coach::uuid), null::timestamptz, 'a second one within 12 hours is refused with the next allowed time');
select is((select count(*)::int from public.meeting_reminders where meeting_id = (select id from m)), 1, 'only one reminder is recorded');

update public.meeting_reminders set sent_at = now() - interval '13 hours' where meeting_id = (select id from m);
select is(public.claim_meeting_reminder((select id from m), :coach::uuid), null::timestamptz, 'after 12 hours another can be claimed');

select pg_temp.act_as(:coach);
select is((select count(*)::int from public.meeting_reminders where meeting_id = (select id from m)), 2, 'the coach reads the history for their client');
select throws_ok($$select public.claim_meeting_reminder((select id from m), null)$$, '42501', null, 'a signed-in coach cannot claim directly');
select throws_ok($$insert into public.meeting_reminders (meeting_id, client_id) select id, client_id from m$$, '42501', null, 'browsers cannot write reminders');

select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.meeting_reminders where meeting_id = (select id from m)), 0, 'another coach sees nothing');

select pg_temp.act_as(:user_a);
select is((select count(*)::int from public.meeting_reminders), 0, 'a client sees no reminder history');

select pg_temp.act_as(null);
select throws_ok($$select count(*) from public.meeting_reminders$$, '42501', null, 'anonymous users have no access');

select * from finish();
rollback;
