-- Dated nutrition notes (decision 0081). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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
create function pg_temp.value() returns jsonb language sql as $$
  select jsonb_build_object('program_style', 'Cut', 'start_date', current_date - 3, 'week_count', 4, 'maintenance', 2600, 'calorie_goal', 2200, 'notes', '');
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set admin '''00000000-0000-4000-a000-000000000001'''
\set coach '''00000000-0000-4000-a000-000000000002'''
\set other '''00000000-0000-4000-a000-000000000003'''
\set ua    '''00000000-0000-4000-a000-000000000011'''
\set ub    '''00000000-0000-4000-a000-000000000012'''
\set a     '''10000000-0000-4000-b000-000000000001'''
\set p     '''88000000-0000-4000-a000-000000000051'''

update public.service_enrollments set status = 'active', ends_on = null, archived_at = null where client_id = :a and service = 'nutrition';
select id as enrollment from public.service_enrollments where client_id = :a and service = 'nutrition' \gset

select pg_temp.act_as(:coach);
select public.create_nutrition_program(:'enrollment', :p) is not null as ok \gset
select public.save_nutrition_program_draft(:p, 1, pg_temp.value()) is not null as ok \gset
select public.save_nutrition_note(:p, null, date '2026-11-02', '  Week 1: start at 2,200.  ') ->> 'id' as n1 \gset
select public.save_nutrition_note(:p, null, date '2026-11-16', 'Week 3: down to 2,100.') ->> 'id' as n2 \gset
select is((select body from public.nutrition_notes where id = :'n1'), 'Week 1: start at 2,200.', 'the coach adds a dated note, trimmed');
select is((select count(*)::integer from public.nutrition_notes where program_id = :p), 2, 'notes accumulate');
select is(public.save_nutrition_note(:p, :'n1', date '2026-11-03', 'Week 1: 2,250.') ->> 'note_date', '2026-11-03', 'the coach edits a note');
select throws_ok(format($$select public.save_nutrition_note(%L, null, current_date, '   ')$$, :p), '22023', null, 'an empty note is refused');
select throws_ok(format($$select public.save_nutrition_note(%L, null, current_date, repeat('x', 5001))$$, :p), '22023', null, 'notes are limited to 5000 characters');

select pg_temp.act_as(:ua);
select is((select count(*)::integer from public.nutrition_notes), 0, 'the client sees no notes before the program is published');
select throws_ok(format($$select public.save_nutrition_note(%L, null, current_date, 'Mine')$$, :p), '42501', null, 'clients cannot write notes');

select pg_temp.act_as(:admin);
select public.publish_nutrition_program(:p, 2) is null as ok \gset

select pg_temp.act_as(:ua);
select is((select count(*)::integer from public.nutrition_notes where program_id = :p), 2, 'the client reads notes on the published program');
select pg_temp.act_as(:ub);
select is((select count(*)::integer from public.nutrition_notes), 0, 'another client reads none');
select pg_temp.act_as(:other);
select is((select count(*)::integer from public.nutrition_notes), 0, 'an unassigned coach reads none');
select throws_ok(format($$select public.delete_nutrition_note(%L)$$, :'n2'), '42501', null, 'an unassigned coach cannot delete');

select pg_temp.act_as(:coach);
select lives_ok(format($$select public.delete_nutrition_note(%L)$$, :'n2'), 'the coach deletes a note');
select pg_temp.reset_role();
update public.nutrition_programs set archived_at = now() where id = :p;
select pg_temp.act_as(:coach);
select throws_ok(format($$select public.save_nutrition_note(%L, null, current_date, 'Late')$$, :p), '55000', null, 'an archived program is read-only');

select pg_temp.act_as(null);
select throws_ok('select count(*) from public.nutrition_notes', '42501', null, 'anonymous callers cannot read notes');

select * from finish();
rollback;
