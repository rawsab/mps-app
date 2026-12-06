-- Template library (decision 0104). Run with: pnpm test:db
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

\set admin    '''00000000-0000-4000-a000-000000000001'''
\set coach    '''00000000-0000-4000-a000-000000000002'''
\set maya     '''10000000-0000-4000-b000-000000000001'''

truncate public.programs cascade;

create table pg_temp.drafts (doc jsonb not null);
grant select on pg_temp.drafts to anon, authenticated;
insert into pg_temp.drafts values ($json$
{
  "schemaVersion": 1, "service": "mesocycle", "title": "Upper split", "programTheme": "", "compactLoad": true, "coachNotes": "", "sharedSections": [], "resources": [],
  "weeks": [{"id": "32000000-0000-4000-d000-000000000001", "index": 1, "label": "", "startDate": null,
    "days": [
      {"id": "33000000-0000-4000-d000-000000000001", "label": "", "scheduledDate": null, "useSections": false,
        "sections": [{"id": "30000000-0000-4000-d000-000000000001", "kind": "main", "title": "Main", "instructions": "",
          "exercises": [{"id": "31000000-0000-4000-d000-000000000001", "logicalKey": "row", "name": "Row",
            "alternatives": [], "groupId": null, "demoUrl": null, "notes": "", "muscles": ["Back"],
            "prescription": {"setCount": {"min": 2, "max": 2}, "targets": [
              {"effort": {"kind": "reps", "reps": {"min": 8, "max": 8}, "perSide": false}, "load": null, "rir": {"min": 2, "max": 2}, "rpe": null, "annotations": []}]}}]}]}]}]
}
$json$);

select auth_user_id as maya_user from public.clients where id = :maya \gset
select id as maya_meso from public.service_enrollments where client_id = :maya and service = 'mesocycle' \gset

select pg_temp.act_as(:coach);
select public.create_template('Upper split', (select doc from pg_temp.drafts)) as tpl \gset
select is((select service::text from public.templates where id = :'tpl'), 'mesocycle', 'the template takes the document''s service');
select is((select content from public.template_versions where template_id = :'tpl'), (select doc from pg_temp.drafts), 'its working version holds the document');
select is((select lock_version from public.template_versions where template_id = :'tpl'), 1, 'it starts at version 1');

-- Another coach (or the admin) reads and edits the same template in place.
select pg_temp.act_as(:admin);
select is((select count(*)::integer from public.templates where id = :'tpl'), 1, 'every staff member can read it');
select is((public.save_template(:'tpl', 1, (select doc from pg_temp.drafts) || '{"title": "Upper split v2"}') ->> 'lockVersion')::integer, 2, 'an edit is saved in place and bumps the version');
select is((select title from public.templates where id = :'tpl'), 'Upper split v2', 'the draft title becomes the template title');
select is((select count(*)::integer from public.template_versions where template_id = :'tpl'), 1, 'still one version');
select throws_ok(format($$select public.save_template(%L, 1, %L)$$, :'tpl', (select doc from pg_temp.drafts)),
  'PT409', null, 'a stale version is refused');
select throws_ok(format($$select public.save_template(%L, 2, %L)$$, :'tpl', (select doc from pg_temp.drafts) || '{"service": "personal_training"}'),
  '22023', null, 'a document for another service is refused');

-- Starting a program copies the content; the template is untouched.
select pg_temp.act_as(:coach);
select public.create_program_with_draft(:'maya_meso', (select content from public.template_versions where template_id = :'tpl')) as prog \gset
select is((select count(*)::integer from public.template_versions where template_id = :'tpl' and lock_version = 2), 1, 'starting a program leaves the template as it was');

select public.archive_template(:'tpl', true);
select throws_ok(format($$select public.save_template(%L, 2, %L)$$, :'tpl', (select doc from pg_temp.drafts)),
  '55000', null, 'an archived template cannot be edited');

-- Clients and anonymous callers get nothing.
select pg_temp.act_as(:'maya_user'::uuid);
select is((select count(*)::integer from public.templates), 0, 'a client sees no templates');
select pg_temp.act_as(null);
select throws_ok(format($$select public.create_template('x', %L)$$, (select doc from pg_temp.drafts)),
  '42501', null, 'anonymous callers cannot create templates');

select * from finish();
rollback;
