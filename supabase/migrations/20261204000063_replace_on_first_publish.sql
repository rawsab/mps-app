-- Duplicate with replace: archive the original when the copy is first published (decision 0061
-- follow-up). Until then the original stays live and current, so the client always has a program
-- to open. The copy keeps a link to the program it replaces.

alter table public.programs add column replaces_program_id uuid references public.programs(id) on delete set null;
alter table public.programs add constraint programs_replaces_other check (replaces_program_id is distinct from id);
-- Program columns are granted one by one; staff read the link to explain it in the editor.
grant select (replaces_program_id) on public.programs to authenticated;

create or replace function public.duplicate_program(p_program_id uuid, p_draft jsonb, p_replace boolean default false)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  source public.programs;
  new_id uuid;
begin
  select * into source from public.programs where id = p_program_id for update;
  if not found or not private.staff_can_access_client(source.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if p_replace then
    if source.archived_at is not null then
      raise exception 'this program is already archived' using errcode = '55000';
    end if;
    if not exists (select 1 from public.program_revisions where program_id = source.id and status = 'published') then
      raise exception 'only a published program can be archived' using errcode = '55000';
    end if;
    if not private.staff_can_publish_for_client(source.client_id) then
      raise exception 'not allowed to archive for this client' using errcode = '42501';
    end if;
  end if;

  -- create_program refuses an ended service; save_draft checks the document and its service.
  new_id := public.create_program(source.enrollment_id);
  perform public.save_draft(new_id, null, p_draft);

  -- The original is archived by the copy's first publish (publish_revision), not now.
  if p_replace then
    update public.programs set replaces_program_id = source.id where id = new_id;
  end if;
  return new_id;
end;
$$;

revoke all on function public.duplicate_program(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.duplicate_program(uuid, jsonb, boolean) to authenticated;

create or replace function public.publish_revision(p_program_id uuid, p_expected_version integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  program public.programs;
  rev public.program_revisions;
  problems jsonb;
  first_publish boolean;
begin
  select * into program from public.programs where id = p_program_id;
  if not found or not private.staff_can_access_client(program.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if not private.staff_can_publish_for_client(program.client_id) then
    raise exception 'not allowed to publish for this client' using errcode = '42501';
  end if;
  select * into program from public.programs where id = p_program_id for update;
  if program.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  if exists (select 1 from public.service_enrollments where id = program.enrollment_id and status = 'ended') then
    raise exception 'enrollment has ended' using errcode = '55000';
  end if;

  select * into rev from public.program_revisions
  where program_id = p_program_id and status = 'draft' for update;
  if not found or rev.lock_version is distinct from p_expected_version then
    raise exception 'draft has changed since version %', p_expected_version using errcode = 'PT409',
      detail = jsonb_build_object('currentVersion', rev.lock_version)::text;
  end if;

  problems := private.publish_problems(rev.id);
  if jsonb_array_length(problems) > 0 then
    raise exception 'draft is not ready to publish' using errcode = 'PT422', detail = problems::text;
  end if;

  first_publish := program.current_revision_id is null;
  update public.program_revisions
  set status = 'published', published_at = now(), published_by = (select auth.uid())
  where id = rev.id
  returning * into rev;
  update public.programs set current_revision_id = rev.id where id = p_program_id;

  -- A copy made to replace a program takes over on its first publish: the original is archived
  -- (if still live) and the copy becomes current, unless the coach already picked another one.
  if first_publish and program.replaces_program_id is not null then
    update public.programs set archived_at = now()
    where id = program.replaces_program_id and enrollment_id = program.enrollment_id and archived_at is null;
    update public.service_enrollments set current_program_id = p_program_id
    where id = program.enrollment_id
      and (current_program_id is null or current_program_id = program.replaces_program_id);
  end if;

  return jsonb_build_object('revisionId', rev.id, 'revisionNumber', rev.revision_number, 'publishedAt', rev.published_at);
end;
$$;

revoke all on function public.publish_revision(uuid, integer) from public, anon, authenticated;
grant execute on function public.publish_revision(uuid, integer) to authenticated;
