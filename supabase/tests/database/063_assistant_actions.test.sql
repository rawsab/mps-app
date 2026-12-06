-- Changes confirmed in the Ask Arnold chat (decision 0106). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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
\set two     '''aaaaaaaa-0000-4000-8000-000000000002'''

delete from public.assistant_changes;

select pg_temp.act_as(:coach);
select is((public.reserve_assistant_change(:one, 'meeting_cancel', 'Cancel Maya', '{"meetingId":"x"}')->>'reserved')::boolean, true, 'a coach reserves a change');
select is((select outcome from public.assistant_changes where id = :one), 'started', 'it starts as started');
select is((public.reserve_assistant_change(:one, 'meeting_cancel', 'Cancel Maya', '{}')->>'reserved')::boolean, false, 'a second press on a started change does not reserve again');
select is((select count(*)::int from public.assistant_changes), 1, 'one row, however many presses');

select public.finish_assistant_change(:one, 'saved');
select is((select outcome from public.assistant_changes where id = :one), 'saved', 'finishing marks it saved');
select is((public.reserve_assistant_change(:one, 'meeting_cancel', 'Cancel Maya', '{}')->>'reserved')::boolean, false, 'a saved change cannot be reserved again');

-- A failed attempt may be retried with the same id.
select public.reserve_assistant_change(:two, 'payment', 'Payment', '{}');
select public.finish_assistant_change(:two, 'failed');
select is((public.reserve_assistant_change(:two, 'payment', 'Payment', '{}')->>'reserved')::boolean, true, 'a failed change may be retried');
select is((select outcome from public.assistant_changes where id = :two), 'started', 'the retry starts again');

-- Bad input.
select throws_ok($$select public.reserve_assistant_change(gen_random_uuid(), 'delete_everything', '', '{}')$$, '23514', null, 'an unknown kind is refused');
select throws_ok($$select public.reserve_assistant_change(gen_random_uuid(), 'time_off', '', '{}')$$, '22023', null, 'time off has its own function');
select throws_ok($$select public.finish_assistant_change('aaaaaaaa-0000-4000-8000-000000000001', 'maybe')$$, '22023', null, 'an outcome must be saved or failed');

-- The daily limit counts started and saved changes, not failed ones.
reset role;
insert into public.assistant_changes (coach_id, kind, summary, outcome)
select '00000000-0000-4000-a000-000000000002', 'mark_read', 'filler', 'saved' from generate_series(1, 48);
select pg_temp.act_as(:coach);
select throws_ok($$select public.reserve_assistant_change(gen_random_uuid(), 'mark_read', 'one too many', '{}')$$, '54000', null, 'the daily limit stops the 51st change');

-- Who can read and write.
select pg_temp.act_as(:coach_b);
select is((select count(*)::int from public.assistant_changes), 0, 'another coach cannot read them');
select lives_ok($$select public.finish_assistant_change('aaaaaaaa-0000-4000-8000-000000000002', 'saved')$$, 'another coach can call finish, but it changes nothing');
select pg_temp.act_as(:coach);
select is((select outcome from public.assistant_changes where id = :two), 'started', 'and the first coach''s change is untouched');
select pg_temp.act_as(:user_a);
select throws_ok($$select public.reserve_assistant_change(gen_random_uuid(), 'mark_read', '', '{}')$$, '42501', 'staff only', 'a client cannot reserve a change');
select pg_temp.act_as(:coach);
select throws_ok($$insert into public.assistant_changes (coach_id, kind) values ('00000000-0000-4000-a000-000000000002', 'mark_read')$$, '42501', null, 'a browser cannot write the record directly');
select pg_temp.act_as(null);
select throws_ok($$select public.reserve_assistant_change(gen_random_uuid(), 'mark_read', '', '{}')$$, '42501', null, 'anonymous visitors cannot reserve one');

select * from finish();
rollback;
