-- Client last sign-in: staff see it for clients they can access; clients and other coaches don't (decision 0071).
-- Run with: pnpm test:db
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

\set admin       '''00000000-0000-4000-a000-000000000001'''
\set coach       '''00000000-0000-4000-a000-000000000002'''
\set coach_other '''00000000-0000-4000-a000-000000000003'''
\set user_grace  '''00000000-0000-4000-a000-000000000017'''
\set grace       '''10000000-0000-4000-b000-000000000009'''

update auth.users set last_sign_in_at = timestamptz '2026-12-01 09:30+00' where id = :user_grace;

select pg_temp.act_as(:coach);
select is((select last_sign_in_at from public.list_client_sign_ins() where client_id = :grace), timestamptz '2026-12-01 09:30+00',
  'an assigned coach sees the client''s last sign-in');
select is((select count(*)::int from public.list_client_sign_ins() l join public.clients c on c.id = l.client_id),
  (select count(*)::int from public.clients), 'one row for each client the coach can read');

select pg_temp.act_as(:coach_other);
select is((select count(*)::int from public.list_client_sign_ins() where client_id = :grace), 0, 'an unassigned coach does not see it');

select pg_temp.act_as(:admin);
select is((select count(*)::int from public.list_client_sign_ins() where client_id = :grace), 1, 'an administrator sees every client');

select pg_temp.act_as(:user_grace);
select throws_ok('select * from public.list_client_sign_ins()', '42501', null, 'clients cannot call it');

select pg_temp.reset_role();
set local role anon;
select throws_ok('select * from public.list_client_sign_ins()', '42501', null, 'anonymous users cannot call it');

select * from finish();
rollback;
