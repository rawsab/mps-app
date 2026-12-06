-- Help search: staff read the passages and search them, clients and anonymous callers cannot (decision 0105). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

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

\set coach  '''00000000-0000-4000-a000-000000000002'''
\set user_a '''00000000-0000-4000-a000-000000000011'''

truncate public.help_chunks;
insert into public.help_chunks (slug, position, heading, body, embedding) values
  ('billing', 0, 'Charges', 'Add a charge.', (select array_fill(0.0::real, array[767]) || 1.0::real)::extensions.vector),
  ('meetings', 0, 'Repeating', 'Repeat a session.', (select 1.0::real || array_fill(0.0::real, array[767]))::extensions.vector);

select pg_temp.act_as(:coach);
select is((select count(*) from public.help_chunks), 2::bigint, 'staff read the passages');
select is(
  (select slug from public.match_help_chunks((select 1.0::real || array_fill(0.0::real, array[767]))::extensions.vector, 1)),
  'meetings', 'the nearest passage comes first');
select is((select count(*) from public.match_help_chunks((select array_fill(0.1::real, array[768]))::extensions.vector, 100)), 2::bigint, 'the result count is capped by what exists');

select pg_temp.reset_role();
select pg_temp.act_as(:user_a);
select is((select count(*) from public.help_chunks), 0::bigint, 'a client sees no passages');
select pg_temp.reset_role();
select is(has_function_privilege('anon', 'public.match_help_chunks(extensions.vector, integer)', 'execute'), false, 'anonymous callers cannot search');

select * from finish();
rollback;
