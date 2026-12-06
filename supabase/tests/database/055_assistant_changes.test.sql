-- Changes made through Ask Arnold (decision 0096). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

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

\set admin   '''00000000-0000-4000-a000-000000000001'''
\set coach   '''00000000-0000-4000-a000-000000000002'''
\set coach_b '''00000000-0000-4000-a000-000000000003'''
\set user_a  '''00000000-0000-4000-a000-000000000011'''
\set one     '''aaaaaaaa-0000-4000-8000-000000000001'''

delete from public.assistant_changes;

select pg_temp.act_as(:coach);
select is(
  (public.confirm_assistant_time_off(:one, now() + interval '2 days', now() + interval '2 days 2 hours', 'Dentist')->'exception'->>'kind'),
  'time_off', 'a coach saves time off through the function');
select is((select count(*)::int from public.coach_availability_exceptions where id = :one and coach_id = :coach), 1, 'the time off is in their calendar');
select is((select count(*)::int from public.assistant_changes where exception_id = :one and coach_id = :coach and note = 'Dentist'), 1, 'the change is recorded');

-- Pressing the button twice saves and records once.
select public.confirm_assistant_time_off(:one, now() + interval '2 days', now() + interval '2 days 2 hours', 'Dentist');
select is((select count(*)::int from public.assistant_changes where exception_id = :one), 1, 'a repeat does not record twice');

-- Bad input saves and records nothing.
select throws_ok($$select public.confirm_assistant_time_off('aaaaaaaa-0000-4000-8000-000000000002', now() + interval '3 days', now() + interval '3 days' - interval '1 hour', '')$$, '22023', null, 'an end before the start is refused');
select is((select count(*)::int from public.assistant_changes), 1, 'a refused save records nothing');

-- Who can read the record.
select is((select count(*)::int from public.assistant_changes), 1, 'a coach reads their own row');
select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.assistant_changes), 0, 'another coach cannot read it');
select pg_temp.act_as(:admin);
select is((select count(*)::int from public.assistant_changes), 1, 'an administrator reads every row');

-- Clients, visitors and direct writes are refused.
select pg_temp.act_as(:user_a);
select throws_ok($$select public.confirm_assistant_time_off('aaaaaaaa-0000-4000-8000-000000000003', now() + interval '2 days', now() + interval '2 days 1 hour', '')$$, '42501', 'staff only', 'a client cannot use it');
select is((select count(*)::int from public.assistant_changes), 0, 'a client reads nothing');
select pg_temp.act_as(:coach);
select throws_ok($$insert into public.assistant_changes (coach_id, kind, exception_id, starts_at, ends_at) values ('00000000-0000-4000-a000-000000000002', 'time_off', gen_random_uuid(), now(), now() + interval '1 hour')$$, '42501', null, 'a browser cannot write the record directly');
select pg_temp.act_as(null);
select throws_ok($$select * from public.assistant_changes$$, '42501', null, 'anonymous visitors cannot read it');

select * from finish();
rollback;
