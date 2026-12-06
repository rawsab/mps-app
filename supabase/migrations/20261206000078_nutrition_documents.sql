-- Nutrition documents (decision 0102, Matt's 2026-12-05 answer, Q4). A coach attaches a document (PDF or
-- Word) to a client's nutrition program and can upload a new version during the program. The coach sees
-- every version with its date. The client sees only the latest one.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nutrition-documents', 'nutrition-documents', false, 26214400, array[
  'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

create table public.nutrition_documents (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  client_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_by uuid references auth.users (id) on delete set null,
  -- Clock time, so versions added together keep the order they were added in; the newest is the one clients see.
  created_at timestamptz not null default clock_timestamp(),
  foreign key (program_id, client_id) references public.nutrition_programs (id, client_id) on delete cascade
);
create index nutrition_documents_program on public.nutrition_documents (program_id, created_at desc);

-- The client a nutrition-documents object path belongs to, or null unless it is exactly
-- {client}/{program}/{uuid}.{pdf|doc|docx} for a nutrition program of that client.
create or replace function private.nutrition_document_client(p_name text)
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[];
  found_client uuid;
begin
  if p_name is null or p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|doc|docx)$' then
    return null;
  end if;
  parts := string_to_array(p_name, '/');
  select p.client_id into found_client from public.nutrition_programs p where p.id = parts[2]::uuid and p.client_id = parts[1]::uuid;
  return found_client;
exception
  when invalid_text_representation then return null;
end;
$$;

-- True for the newest document of its program: the only one a client may read.
create or replace function private.is_latest_nutrition_document(p_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select d.id = (select l.id from public.nutrition_documents l where l.program_id = d.program_id
      order by l.created_at desc, l.id desc limit 1)
    from public.nutrition_documents d where d.id = p_id), false);
$$;

create or replace function private.max_nutrition_documents()
returns integer language sql immutable set search_path = ''
as $$ select 50 $$;

-- Records a file the browser has already uploaded to the program's folder, as the newest version.
create or replace function public.add_nutrition_document(p_program_id uuid, p_path text, p_title text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  program public.nutrition_programs;
  obj storage.objects;
  saved public.nutrition_documents;
begin
  select * into program from public.nutrition_programs where id = p_program_id;
  if not found or not coalesce(private.staff_can_access_client(program.client_id), false) then
    raise exception 'program not found' using errcode = '42501';
  end if;
  if private.nutrition_document_client(p_path) is distinct from program.client_id or split_part(p_path, '/', 2) <> program.id::text then
    raise exception 'upload the file to this program''s folder first' using errcode = '22023';
  end if;
  select * into obj from storage.objects where bucket_id = 'nutrition-documents' and name = p_path;
  if not found then
    raise exception 'upload the file to this program''s folder first' using errcode = '22023';
  end if;
  if (select count(*) from public.nutrition_documents where program_id = p_program_id) >= private.max_nutrition_documents() then
    raise exception 'a program can keep up to % versions; remove an old one first', private.max_nutrition_documents() using errcode = '22023';
  end if;
  insert into public.nutrition_documents (program_id, client_id, title, storage_path, mime_type, size_bytes, created_by)
  values (program.id, program.client_id, btrim(coalesce(p_title, '')), p_path,
    coalesce(obj.metadata->>'mimetype', 'application/octet-stream'), greatest(coalesce((obj.metadata->>'size')::bigint, 0), 1), (select auth.uid()))
  returning * into saved;
  return to_jsonb(saved);
exception
  when check_violation then
    raise exception 'give the document a title of up to 200 characters' using errcode = '22023';
  when unique_violation then
    raise exception 'that file is already attached' using errcode = '22023';
end;
$$;

-- Removes one version and returns its stored path; the browser then deletes the file through the Storage API.
create or replace function public.remove_nutrition_document(p_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  d public.nutrition_documents;
begin
  select * into d from public.nutrition_documents where id = p_id;
  if not found or not coalesce(private.staff_can_access_client(d.client_id), false) then
    raise exception 'document not found' using errcode = '42501';
  end if;
  delete from public.nutrition_documents where id = d.id;
  return d.storage_path;
end;
$$;

-- Newest first. RLS decides what comes back: staff get every version, a client only the latest.
create or replace function public.list_nutrition_documents(p_program_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'programId', d.program_id, 'title', d.title, 'storagePath', d.storage_path,
    'mimeType', d.mime_type, 'sizeBytes', d.size_bytes, 'createdAt', d.created_at)
    order by d.created_at desc, d.id desc), '[]'::jsonb)
  from public.nutrition_documents d where d.program_id = p_program_id;
$$;

revoke all on public.nutrition_documents from anon, authenticated;
grant select on public.nutrition_documents to authenticated;
alter table public.nutrition_documents enable row level security;
create policy nutrition_documents_select on public.nutrition_documents for select to authenticated using (
  (select private.staff_can_access_client(client_id))
  or (client_id = (select private.current_client_id()) and (select private.can_read_nutrition(client_id))
    and (select private.is_latest_nutrition_document(id)))
);

create policy nutrition_documents_object_select on storage.objects for select to authenticated using (
  bucket_id = 'nutrition-documents' and (
    (select private.staff_can_access_client(private.nutrition_document_client(name)))
    or exists (select 1 from public.nutrition_documents d
      where d.storage_path = storage.objects.name and d.client_id = (select private.current_client_id())
        and (select private.can_read_nutrition(d.client_id)) and (select private.is_latest_nutrition_document(d.id)))
  )
);
create policy nutrition_documents_object_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'nutrition-documents' and (select private.staff_can_access_client(private.nutrition_document_client(name)))
);
create policy nutrition_documents_object_delete on storage.objects for delete to authenticated using (
  bucket_id = 'nutrition-documents' and (select private.staff_can_access_client(private.nutrition_document_client(name)))
);
-- No update policy: a new version is a new file.

revoke all on function private.nutrition_document_client(text), private.is_latest_nutrition_document(uuid),
  private.max_nutrition_documents() from public, anon;
grant execute on function private.nutrition_document_client(text), private.is_latest_nutrition_document(uuid) to authenticated;
revoke all on function public.add_nutrition_document(uuid, text, text), public.remove_nutrition_document(uuid),
  public.list_nutrition_documents(uuid) from public, anon, authenticated;
grant execute on function public.add_nutrition_document(uuid, text, text), public.remove_nutrition_document(uuid),
  public.list_nutrition_documents(uuid) to authenticated;
