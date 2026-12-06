-- Template library (decision 0104, Matt's 2026-12-05 answer, Q8). A template is a client-free
-- ProgramDraft for mesocycle or personal training. Every staff member can read and edit every template.
-- A template keeps one working version that is edited in place and never published; starting a program
-- from it copies the content (create_program_with_draft), so later edits never touch assigned programs.
-- Nutrition templates wait for the nutrition measures rework (decision 0097, Q11).

alter table public.template_versions add column lock_version integer not null default 1 check (lock_version > 0);

-- Shared check for the document a template stores. save_draft validates the full tree when a program
-- is started from it.
create or replace function private.template_check(p_draft jsonb, p_service public.service_kind)
returns void language plpgsql set search_path = ''
as $$
begin
  perform private.draft_expect_object(p_draft, '');
  if private.draft_number(p_draft, 'schemaVersion', '') <> 1 then
    perform private.draft_fail('schemaVersion', 'unsupported schema version');
  end if;
  if private.draft_enum(p_draft, 'service', '', array['personal_training', 'mesocycle']) <> p_service::text then
    perform private.draft_fail('service', 'must match the template service');
  end if;
end;
$$;

create or replace function public.create_template(p_title text, p_draft jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
  svc public.service_kind;
begin
  if not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  perform private.draft_expect_object(p_draft, '');
  svc := (private.draft_enum(p_draft, 'service', '', array['personal_training', 'mesocycle']))::public.service_kind;
  perform private.template_check(p_draft, svc);
  insert into public.templates (service, title, created_by)
  values (svc, left(coalesce(nullif(btrim(p_title), ''), 'Untitled template'), 160), (select auth.uid()))
  returning id into new_id;
  insert into public.template_versions (template_id, version_number, schema_version, content)
  values (new_id, 1, 1, p_draft);
  return new_id;
end;
$$;

-- Edits the working version in place. The draft's own title becomes the template's title when set.
create or replace function public.save_template(p_template_id uuid, p_expected_version integer, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  tpl public.templates;
  ver public.template_versions;
  new_title text;
begin
  if not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  select * into tpl from public.templates where id = p_template_id for update;
  if not found then
    raise exception 'template not found' using errcode = '42501';
  end if;
  if tpl.archived_at is not null then
    raise exception 'template is archived' using errcode = '55000';
  end if;
  perform private.template_check(p_draft, tpl.service);
  select * into ver from public.template_versions where template_id = p_template_id and status = 'draft' for update;
  if ver.lock_version <> p_expected_version then
    raise exception 'template has changed since version %', p_expected_version using errcode = 'PT409',
      detail = jsonb_build_object('currentVersion', ver.lock_version)::text;
  end if;
  update public.template_versions set content = p_draft, lock_version = lock_version + 1
  where id = ver.id returning * into ver;
  new_title := nullif(btrim(coalesce(p_draft ->> 'title', '')), '');
  if new_title is not null then
    update public.templates set title = left(new_title, 160) where id = p_template_id;
  end if;
  return jsonb_build_object('lockVersion', ver.lock_version);
end;
$$;

create or replace function public.archive_template(p_template_id uuid, p_archive boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  update public.templates set archived_at = case when p_archive then now() else null end where id = p_template_id;
  if not found then
    raise exception 'template not found' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.template_check(jsonb, public.service_kind) from public, anon, authenticated;
revoke all on function public.create_template(text, jsonb), public.save_template(uuid, integer, jsonb),
  public.archive_template(uuid, boolean) from public, anon, authenticated;
grant execute on function public.create_template(text, jsonb), public.save_template(uuid, integer, jsonb),
  public.archive_template(uuid, boolean) to authenticated;
