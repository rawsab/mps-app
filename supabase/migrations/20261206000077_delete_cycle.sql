-- Coaches can delete a cycle of a repeating program (decision 0100). The cycle's workouts, sets, swaps
-- and Stimulus & Fatigue answers go with it, and later cycles move down a number so there is no gap.
-- The last remaining cycle can't be deleted. Clients can't delete cycles.
create or replace function public.delete_training_cycle(p_program_id uuid, p_cycle integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  program public.programs;
  newest integer;
begin
  select * into program from public.programs where id = p_program_id for update;
  if not found or not private.staff_can_access_client(program.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.training_sessions where program_id = p_program_id and cycle = p_cycle) then
    raise exception 'cycle % has no workouts to delete', p_cycle using errcode = '22023';
  end if;
  if (select count(distinct cycle) from public.training_sessions where program_id = p_program_id) < 2 then
    raise exception 'the last cycle can''t be deleted' using errcode = '22023';
  end if;

  delete from public.training_sessions where program_id = p_program_id and cycle = p_cycle;
  select max(cycle) into newest from public.training_sessions where program_id = p_program_id;
  -- One cycle at a time, into the slot just emptied, so the unique key never clashes.
  for c in p_cycle + 1 .. coalesce(newest, p_cycle) loop
    update public.training_sessions set cycle = c - 1 where program_id = p_program_id and cycle = c;
  end loop;
end;
$$;

revoke all on function public.delete_training_cycle(uuid, integer) from public, anon, authenticated;
grant execute on function public.delete_training_cycle(uuid, integer) to authenticated;
