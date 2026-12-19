-- People and invitations (decision 0111). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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

-- A coach creates a client: assigned to them, enrolled, with a private note.
select pg_temp.act_as(:coach);
create temp table made as
  select public.create_client('Test Person', 'test.person@example.test', 'America/Toronto',
    array['personal_training', 'nutrition']::public.service_kind[], 'Prefers mornings') as id;
grant select on made to authenticated;
select is((select count(*)::int from public.clients where id = (select id from made)), 1, 'the coach can see the client they created');
select is((select primary_coach_id from public.clients where id = (select id from made)), :coach::uuid, 'the coach is the primary coach');
select is((select count(*)::int from public.service_enrollments where client_id = (select id from made)), 2, 'both services are enrolled');
select is((select count(*)::int from public.private_coach_notes where client_id = (select id from made)), 1, 'the note is saved');
select throws_ok(
  $$select public.create_client('Dup', 'test.person@example.test', 'UTC', array['nutrition']::public.service_kind[])$$,
  '23505', null, 'a duplicate email is refused');
select throws_ok(
  $$select public.create_client('No service', 'none@example.test', 'UTC', array[]::public.service_kind[])$$,
  '22023', null, 'a client needs a service');

select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.clients where email = 'test.person@example.test'), 0, 'another coach cannot see it');

select pg_temp.act_as(:user_a);
select throws_ok(
  $$select public.create_client('Nope', 'nope@example.test', 'UTC', array['nutrition']::public.service_kind[])$$,
  '42501', 'staff only', 'a client cannot create a client');
select throws_ok($$select * from public.staff_members()$$, '42501', null, 'a client cannot list staff');

select pg_temp.act_as(:coach);
select throws_ok($$select * from public.staff_members()$$, '42501', null, 'a coach cannot list staff');
select throws_ok($$update public.staff_roles set disabled_at = null where auth_user_id = '00000000-0000-4000-a000-000000000002'$$, '42501', null, 'a browser cannot write staff_roles');

select pg_temp.act_as(:admin);
select cmp_ok((select count(*)::int from public.staff_members()), '>=', 3, 'an admin lists all staff');

-- Deactivation and the last-admin guard run as the table owner, as the Edge Function does.
reset role;
update public.staff_roles set disabled_at = now() where auth_user_id = '00000000-0000-4000-a000-000000000002';
select pg_temp.act_as(:coach);
select is((select private.is_staff()), false, 'a deactivated coach is no longer staff');
select is((select count(*)::int from public.clients), 0, 'a deactivated coach reads no clients');

reset role;
select throws_ok(
  $$update public.staff_roles set disabled_at = now() where auth_user_id = '00000000-0000-4000-a000-000000000001'$$,
  '23514', null, 'the last active admin cannot be deactivated');
select throws_ok(
  $$update public.staff_roles set role = 'coach' where auth_user_id = '00000000-0000-4000-a000-000000000001'$$,
  '23514', null, 'the last active admin cannot be demoted');

select * from finish();
rollback;
