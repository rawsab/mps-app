-- Copy a training program for another client (decision 0080, Matt's list). Like duplicate_program
-- (decision 0061) the browser sends the copied document with fresh ids; this creates a draft
-- program on the other client's enrollment of the same service and saves the copy, in one
-- transaction. Nothing is published and the source is untouched.
create or replace function public.copy_program_to_client(p_program_id uuid, p_enrollment_id uuid, p_draft jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  source public.programs;
  target public.service_enrollments;
  new_id uuid;
begin
  select * into source from public.programs where id = p_program_id;
  if not found or not private.staff_can_access_client(source.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  select * into target from public.service_enrollments where id = p_enrollment_id;
  if not found or not private.staff_can_access_client(target.client_id) then
    raise exception 'enrollment not found' using errcode = '42501';
  end if;
  if target.service <> source.service then
    raise exception 'the other client needs the same service' using errcode = '22023';
  end if;
  if target.archived_at is not null then
    raise exception 'enrollment has ended' using errcode = '55000';
  end if;

  -- create_program refuses an ended service; save_draft checks the document and its service.
  new_id := public.create_program(target.id);
  perform public.save_draft(new_id, null, p_draft);
  return new_id;
end;
$$;

revoke all on function public.copy_program_to_client(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.copy_program_to_client(uuid, uuid, jsonb) to authenticated;
