-- A new training program with its first draft, in one transaction (decision 0082): restoring a
-- program file, and later imports (decision 0068), so a refused document never leaves an empty
-- program behind. create_program checks staff access and a live service; save_draft checks the
-- document and that its service matches. Nothing is published.
create or replace function public.create_program_with_draft(p_enrollment_id uuid, p_draft jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  new_id := public.create_program(p_enrollment_id);
  perform public.save_draft(new_id, null, p_draft);
  return new_id;
end;
$$;

revoke all on function public.create_program_with_draft(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_program_with_draft(uuid, jsonb) to authenticated;
