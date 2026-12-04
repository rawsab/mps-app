-- Meeting titles: staff set them, clients read them, generated meetings take their pattern's (decision 0071).
-- Run with: pnpm test:db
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

\set coach       '''00000000-0000-4000-a000-000000000002'''
\set coach_other '''00000000-0000-4000-a000-000000000003'''
\set user_grace  '''00000000-0000-4000-a000-000000000017'''
\set grace       '''10000000-0000-4000-b000-000000000009'''
\set daily       '''[{"cycleWeek":1,"weekday":1,"startTime":"07:00","durationMinutes":60},{"cycleWeek":1,"weekday":3,"startTime":"07:00","durationMinutes":60}]'''

truncate public.meeting_schedules, public.meetings cascade;

select pg_temp.act_as(:coach);
select public.add_meeting(:grace, '{personal_training}', now() + interval '3 days', 60)->>'id' as m1 \gset

select is(public.set_meeting_title(:'m1', '  Initial Assessment ')->>'title', 'Initial Assessment', 'staff set a title, trimmed');
select is(public.set_meeting_title(:'m1', '   ')->>'title', null, 'a blank title clears it');
select throws_ok(format('select public.set_meeting_title(%L, %L)', :'m1', repeat('x', 81)), '22023', null, 'titles are at most 80 characters');
select public.set_meeting_title(:'m1', 'Nutrition Check-In') is not null as ok \gset

select pg_temp.act_as(:coach_other);
select throws_ok(format('select public.set_meeting_title(%L, ''Mine'')', :'m1'), '42501', null, 'an unassigned coach cannot set a title');

select pg_temp.act_as(:user_grace);
select throws_ok(format('select public.set_meeting_title(%L, ''Mine'')', :'m1'), '42501', null, 'clients cannot set a title');
select is((public.get_meeting(:'m1'))->>'title', 'Nutrition Check-In', 'the client sees the title');

-- Patterns: generated meetings take the title; a pattern title change skips meetings given their own.
select pg_temp.act_as(:coach);
select public.create_meeting_schedule(:grace, '{personal_training}', 1, null, current_date, null, :daily)->>'id' as sched \gset
select is(public.set_meeting_schedule_title(:'sched', 'Virtual Personal Training')->>'title', 'Virtual Personal Training', 'staff title a pattern');
select pg_temp.reset_role();
select is((select count(*)::int from public.meetings where schedule_id = :'sched' and starts_at > now() and title is distinct from 'Virtual Personal Training'), 0,
  'future meetings of the pattern take its title');
select id as own from public.meetings where schedule_id = :'sched' and starts_at > now() order by starts_at limit 1 \gset
update public.meetings set title = 'Mesocycle Follow-Up' where id = :'own';
-- New meetings generated later take the title too.
delete from public.meetings where schedule_id = :'sched' and starts_at > now() + interval '30 days';
select private.generate_meetings(:'sched', current_date + 60);
select is((select count(*)::int from public.meetings where schedule_id = :'sched' and starts_at > now() + interval '30 days' and title = 'Virtual Personal Training') > 0, true,
  'meetings generated later take the pattern title');

select pg_temp.act_as(:coach);
select public.set_meeting_schedule_title(:'sched', 'Personal Training Block') is not null as ok \gset
select pg_temp.reset_role();
select is((select title from public.meetings where id = :'own'), 'Mesocycle Follow-Up', 'a meeting with its own title keeps it');

select pg_temp.act_as(:user_grace);
select throws_ok(format('select public.set_meeting_schedule_title(%L, ''Mine'')', :'sched'), '42501', null, 'clients cannot title a pattern');

select pg_temp.reset_role();
insert into public.meeting_schedules (client_id, services, cycle_weeks, anchor_on, starts_on, timezone, replaces_id, created_by, updated_by)
select client_id, services, cycle_weeks, anchor_on, starts_on + 7, timezone, id, created_by, updated_by from public.meeting_schedules where id = :'sched'
returning title as replaced_title \gset
select is(:'replaced_title'::text, 'Personal Training Block'::text, 'a "this and following" pattern keeps the title');

select * from finish();
rollback;
