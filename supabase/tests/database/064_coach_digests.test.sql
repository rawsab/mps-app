-- Daily digest storage (decision 0109). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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

select pg_temp.act_as(:coach);
select is(public.save_coach_digest((now() at time zone 'utc')::date, 'First copy'), 'First copy', 'a coach saves today''s digest');
select is(public.save_coach_digest((now() at time zone 'utc')::date, 'Second copy'), 'First copy', 'a second save keeps the first copy and returns it');
select is((select count(*)::int from public.coach_digests), 1, 'the coach sees their own row');
select throws_ok($$select public.save_coach_digest(current_date + 10, 'x')$$, '22023', null, 'a far-off day is refused');
select throws_ok($$insert into public.coach_digests (coach_id, day, body) values ('00000000-0000-4000-a000-000000000002', current_date, 'x')$$, '42501', null, 'a browser cannot write the table directly');

select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.coach_digests), 0, 'another coach cannot read it');

select pg_temp.act_as(:user_a);
select throws_ok($$select public.save_coach_digest(current_date, 'x')$$, '42501', 'staff only', 'a client cannot save a digest');
select pg_temp.act_as(null);
select throws_ok($$select public.save_coach_digest(current_date, 'x')$$, '42501', null, 'anonymous visitors cannot save one');

select * from finish();
rollback;
