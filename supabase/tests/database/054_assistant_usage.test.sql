-- Coach assistant daily limit (decision 0094). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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
create function pg_temp.reset_role() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set admin   '''00000000-0000-4000-a000-000000000001'''
\set coach   '''00000000-0000-4000-a000-000000000002'''
\set coach_b '''00000000-0000-4000-a000-000000000003'''
\set user_a  '''00000000-0000-4000-a000-000000000011'''

delete from public.assistant_usage;

-- A coach's questions are counted.
select pg_temp.act_as(:coach);
select is((public.take_assistant_question()->>'used')::int, 1, 'the first question is counted');
select is((public.take_assistant_question()->>'used')::int, 2, 'the second question is counted');
select is((select count(*)::int from public.assistant_usage), 1, 'a coach reads their own usage row');

-- Other people see nothing.
select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.assistant_usage), 0, 'another coach cannot read it');
select pg_temp.act_as(:user_a);
select is((select count(*)::int from public.assistant_usage), 0, 'a client cannot read it');
select throws_ok($$select public.take_assistant_question()$$, '42501', 'staff only', 'a client cannot use the assistant');
select pg_temp.act_as(null);
select throws_ok($$select * from public.assistant_usage$$, '42501', null, 'anonymous visitors cannot read it');

-- The counter only moves through the function.
select pg_temp.act_as(:coach);
select throws_ok($$insert into public.assistant_usage (coach_id, day, questions) values ('00000000-0000-4000-a000-000000000002', current_date, 0)$$, '42501', null, 'a browser cannot insert a row');
select throws_ok($$update public.assistant_usage set questions = 0$$, '42501', null, 'a browser cannot reset its count');

-- The daily limit holds.
select pg_temp.reset_role();
update public.assistant_usage set questions = 99 where coach_id = :coach;
select pg_temp.act_as(:coach);
select is(public.take_assistant_question()->>'allowed', 'true', 'question 100 is allowed');
select is(public.take_assistant_question()->>'allowed', 'false', 'question 101 is refused');

-- Admins are staff too.
select pg_temp.act_as(:admin);
select is(public.take_assistant_question()->>'allowed', 'true', 'an admin can use the assistant');

select * from finish();
rollback;
