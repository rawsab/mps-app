-- Dated nutrition notes that accumulate (decision 0081, Matt's list). The coach adds a note for a
-- date ("Week 3: calories down to 2,100"); notes build up newest first instead of replacing one
-- Program notes box. They belong to the program, not a revision, so they carry across publishes and
-- reach the client at once once the program has been published. Staff-only notes stay on the
-- client page (client_notes).
create table public.nutrition_notes (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  client_id uuid not null,
  note_date date not null check (note_date >= date '1900-01-01' and note_date <= date '9998-01-01'),
  body text not null check (char_length(body) between 1 and 5000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (program_id, client_id) references public.nutrition_programs (id, client_id) on delete cascade
);
create index nutrition_notes_program on public.nutrition_notes (program_id, note_date desc, created_at desc);

alter table public.nutrition_notes enable row level security;
revoke all on public.nutrition_notes from anon, authenticated;
grant select on public.nutrition_notes to authenticated;
-- Clients read notes on their own published nutrition programs, as they read the program itself.
create policy nutrition_notes_read on public.nutrition_notes for select to authenticated using (
  private.staff_can_access_client(client_id) or (private.current_client_id() = client_id and exists (
    select 1 from public.nutrition_programs p
    where p.id = program_id and p.current_revision_id is not null and private.can_read_nutrition(p.client_id)))
);

-- Adds a note (p_id null) or edits one. Archived programs are read-only.
create or replace function public.save_nutrition_note(p_program_id uuid, p_id uuid, p_note_date date, p_body text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  p public.nutrition_programs;
  saved public.nutrition_notes;
begin
  select * into p from public.nutrition_programs where id = p_program_id for update;
  if not found or not private.staff_can_access_client(p.client_id) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if p.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  if p_note_date is null or nullif(btrim(p_body), '') is null then
    raise exception 'a note needs a date and text' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.nutrition_notes (program_id, client_id, note_date, body, created_by, updated_by)
    values (p.id, p.client_id, p_note_date, btrim(p_body), (select auth.uid()), (select auth.uid()))
    returning * into saved;
  else
    update public.nutrition_notes set note_date = p_note_date, body = btrim(p_body),
      updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and program_id = p.id
    returning * into saved;
    if not found then
      raise exception 'note not found' using errcode = 'P0002';
    end if;
  end if;
  return to_jsonb(saved);
exception
  when check_violation then
    raise exception 'notes are limited to 5000 characters' using errcode = '22023';
end;
$$;

create or replace function public.delete_nutrition_note(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  p public.nutrition_programs;
begin
  select np.* into p from public.nutrition_programs np
  join public.nutrition_notes n on n.program_id = np.id
  where n.id = p_id for update of np;
  if not found or not private.staff_can_access_client(p.client_id) then
    raise exception 'note not found' using errcode = '42501';
  end if;
  if p.archived_at is not null then
    raise exception 'program is archived' using errcode = '55000';
  end if;
  delete from public.nutrition_notes where id = p_id;
end;
$$;

revoke all on function public.save_nutrition_note(uuid, uuid, date, text), public.delete_nutrition_note(uuid) from public, anon, authenticated;
grant execute on function public.save_nutrition_note(uuid, uuid, date, text), public.delete_nutrition_note(uuid) to authenticated;
