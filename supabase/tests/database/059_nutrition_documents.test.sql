-- Nutrition documents: every version for staff, only the latest for the client (decision 0102). Run with: pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on all functions in schema pg_temp to authenticated;

\set a      '''10000000-0000-4000-b000-000000000001'''
\set ua     '''00000000-0000-4000-a000-000000000011'''
\set coach  '''00000000-0000-4000-a000-000000000002'''
\set other  '''00000000-0000-4000-a000-000000000003'''
\set p      '''89000000-0000-4000-a000-000000000001'''
\set v1     '10000000-0000-4000-b000-000000000001/89000000-0000-4000-a000-000000000001/a1000000-0000-4000-a000-000000000001.pdf'
\set v2     '10000000-0000-4000-b000-000000000001/89000000-0000-4000-a000-000000000001/a1000000-0000-4000-a000-000000000002.docx'

update public.clients set status = 'active', timezone = 'UTC' where id = :a;
update public.service_enrollments set status='active',starts_on=date '2020-01-01',ends_on=null,archived_at=null where client_id=:a and service='nutrition' and status<>'ended';
select id as enrollment from public.service_enrollments where client_id=:a and service='nutrition' and status='active' \gset

select pg_temp.act_as(:coach);
select public.create_nutrition_program(:'enrollment', :p) is not null as ok \gset
insert into storage.objects (bucket_id, name, metadata) values ('nutrition-documents', :'v1', '{"mimetype":"application/pdf","size":1200}');
select lives_ok(format('select public.add_nutrition_document(%L, %L, %L)', :p, :'v1', 'Cut plan'), 'the coach adds the first version');
insert into storage.objects (bucket_id, name, metadata) values ('nutrition-documents', :'v2',
  '{"mimetype":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","size":2400}');
select lives_ok(format('select public.add_nutrition_document(%L, %L, %L)', :p, :'v2', 'Cut plan, updated'), 'and a newer version');
select is(jsonb_array_length(public.list_nutrition_documents(:p)), 2, 'the coach sees every version');
select is(public.list_nutrition_documents(:p) -> 0 ->> 'title', 'Cut plan, updated', 'newest first');
select throws_ok(format('select public.add_nutrition_document(%L, %L, %L)', :p, :'v1', 'Again'), '22023', null, 'the same file cannot be attached twice');

select pg_temp.act_as(:other);
select throws_ok(format('select public.add_nutrition_document(%L, %L, %L)', :p, :'v1', 'Nope'), '42501', null, 'a coach without access to the client cannot add');

select pg_temp.act_as(:ua);
select is(public.list_nutrition_documents(:p) -> 0 ->> 'title', 'Cut plan, updated', 'the client sees the latest version');
select is(jsonb_array_length(public.list_nutrition_documents(:p)), 1, 'and only the latest');
select is((select count(*)::int from storage.objects where bucket_id = 'nutrition-documents' and name in (:'v1', :'v2')), 1, 'the client can open only the latest file');
select throws_ok(format('select public.remove_nutrition_document(%L)', (select id from public.nutrition_documents limit 1)), '42501', null, 'the client cannot remove a version');

select * from finish();
rollback;
