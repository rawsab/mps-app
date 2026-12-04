-- Word/Excel import, Phase A (decisions 0068, 0083; PRD FR-12 to FR-14). The file is read in the
-- browser and never uploaded. A batch keeps what Review needs: the parsed result (untrusted until
-- commit), Matt's choices, and, once committed, the program it made. Staff only: the file's
-- author names never reach the client. Phase A saves a training program as a draft; past results,
-- placement and nutrition come in later phases.

create type public.import_batch_status as enum ('reviewing', 'committed', 'cancelled');

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  enrollment_id uuid not null,
  service public.service_kind not null check (service <> 'nutrition'),
  file_name text not null check (char_length(file_name) between 1 and 255),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer not null check (size_bytes between 0 and 10485760),
  kind text not null check (kind in ('xlsx', 'docx')),
  parser_version text not null check (char_length(parser_version) <= 60),
  profile_id text not null check (char_length(profile_id) <= 60),
  profile_version text not null check (char_length(profile_version) <= 60),
  status public.import_batch_status not null default 'reviewing',
  result jsonb not null check (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 10485760),
  review jsonb not null check (jsonb_typeof(review) = 'object' and octet_length(review::text) <= 1048576),
  review_version integer not null default 1 check (review_version > 0),
  program_id uuid references public.programs (id) on delete set null,
  idempotency_key uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  committed_at timestamptz,
  check ((status = 'committed') = (committed_at is not null and idempotency_key is not null)),
  foreign key (enrollment_id, client_id, service) references public.service_enrollments (id, client_id, service) on delete cascade
);
create index import_batches_client on public.import_batches (client_id, sha256);

alter table public.import_batches enable row level security;
revoke all on public.import_batches from anon, authenticated;
grant select on public.import_batches to authenticated;
create policy import_batches_read on public.import_batches for select to authenticated
  using ((select private.staff_can_access_client(client_id)));

-- Blocking issues still waiting for a choice. Issues about past results (logged sets, session
-- dates) are set aside in Phase A, and one load unit per file covers missing units; everything
-- else needs a recorded decision, and leaving something out needs a reason. The browser applies
-- the choices; this re-checks that they were made.
create or replace function private.import_open_issues(p_result jsonb, p_review jsonb)
returns integer language sql immutable set search_path = ''
as $$
  select count(*)::integer
  from jsonb_array_elements(coalesce(p_result->'issues', '[]'::jsonb)) i
  where i->>'severity' = 'blocking'
    and i->>'code' not in ('HISTORY_DATE_REQUIRED', 'LOAD_UNIT_UNKNOWN')
    and not (jsonb_array_length(coalesce(i->'sourceItemIds', '[]'::jsonb)) > 0 and not exists (
      select 1 from jsonb_array_elements_text(i->'sourceItemIds') sid
      where not exists (
        select 1 from jsonb_array_elements(coalesce(p_result->'sourceItems', '[]'::jsonb)) s
        where s->>'id' = sid and s->>'role' = 'result')))
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_review->'decisions', '[]'::jsonb)) d
      where d->>'issueId' = i->>'id'
        and d->>'action' in ('accept', 'separate', 'edit', 'notes', 'keep', 'exclude')
        and (d->>'action' <> 'exclude' or nullif(btrim(d->>'reason'), '') is not null));
$$;

create or replace function private.import_review_ok(p_review jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_review) = 'object'
    and p_review->>'scope' = 'program'
    and p_review->>'loadUnit' in ('lb', 'kg')
    and jsonb_typeof(p_review->'title') = 'string' and char_length(p_review->>'title') <= 160
    and jsonb_typeof(p_review->'decisions') = 'array' and jsonb_array_length(p_review->'decisions') <= 2000;
$$;

-- Starts a batch from the browser's parsed result. The service comes from the detected template
-- and must be a live training service of the client.
create or replace function public.create_import_batch(p_enrollment_id uuid, p_result jsonb, p_review jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  e public.service_enrollments;
  new_id uuid;
begin
  select * into e from public.service_enrollments where id = p_enrollment_id;
  if not found or not private.staff_can_access_client(e.client_id) then
    raise exception 'enrollment not found' using errcode = '42501';
  end if;
  if e.status = 'ended' or e.archived_at is not null then
    raise exception 'this service has ended' using errcode = '55000';
  end if;
  if jsonb_typeof(p_result) <> 'object' or p_result->>'schemaVersion' <> '1' or jsonb_typeof(p_result->'source') <> 'object'
    or jsonb_typeof(p_result->'issues') <> 'array' or jsonb_typeof(p_result->'sourceItems') <> 'array' then
    raise exception 'not an import result' using errcode = '22023';
  end if;
  if p_result#>>'{profile,service}' is distinct from e.service::text then
    raise exception 'the file is not a program for this service' using errcode = '22023';
  end if;
  if not private.import_review_ok(p_review) then
    raise exception 'invalid review' using errcode = '22023';
  end if;
  insert into public.import_batches (client_id, enrollment_id, service, file_name, sha256, size_bytes, kind,
    parser_version, profile_id, profile_version, result, review, created_by)
  values (e.client_id, e.id, e.service, p_result#>>'{source,fileName}', p_result#>>'{source,sha256}',
    (p_result#>>'{source,sizeBytes}')::integer, p_result#>>'{source,kind}', coalesce(p_result#>>'{parser,version}', ''),
    coalesce(p_result#>>'{profile,id}', ''), coalesce(p_result#>>'{profile,version}', ''), p_result, p_review, (select auth.uid()))
  returning id into new_id;
  return new_id;
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid import result: %', sqlerrm using errcode = '22023';
end;
$$;

-- Saves Matt's choices as he makes them, so a reload keeps them. Stale editors get PT409.
create or replace function public.save_import_review(p_batch_id uuid, p_expected_version integer, p_review jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  b public.import_batches;
begin
  select * into b from public.import_batches where id = p_batch_id for update;
  if not found or not private.staff_can_access_client(b.client_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if b.status <> 'reviewing' then
    raise exception 'this import is finished' using errcode = '55000';
  end if;
  if b.review_version <> p_expected_version then
    raise exception 'the review has changed since version %', p_expected_version using errcode = 'PT409',
      detail = jsonb_build_object('currentVersion', b.review_version)::text;
  end if;
  if not private.import_review_ok(p_review) then
    raise exception 'invalid review' using errcode = '22023';
  end if;
  update public.import_batches set review = p_review, review_version = review_version + 1, updated_at = now()
  where id = b.id returning review_version into b.review_version;
  return b.review_version;
end;
$$;

-- Saves the reviewed program as a new draft program, once. A retry with the same key returns the
-- first program. The bulky source items are dropped afterwards; the issues and choices stay.
create or replace function public.commit_import(p_batch_id uuid, p_idempotency_key uuid, p_review jsonb, p_draft jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  b public.import_batches;
  new_id uuid;
begin
  select * into b from public.import_batches where id = p_batch_id for update;
  if not found or not private.staff_can_access_client(b.client_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if b.status = 'committed' then
    if b.idempotency_key = p_idempotency_key then return b.program_id; end if;
    raise exception 'this import is already saved' using errcode = '55000';
  end if;
  if b.status = 'cancelled' then
    raise exception 'this import was cancelled' using errcode = '55000';
  end if;
  if p_idempotency_key is null or not private.import_review_ok(p_review) then
    raise exception 'invalid review' using errcode = '22023';
  end if;
  if private.import_open_issues(b.result, p_review) > 0 then
    raise exception '% item(s) still need a decision', private.import_open_issues(b.result, p_review) using errcode = '22023';
  end if;
  if p_draft->>'service' is distinct from b.service::text then
    raise exception 'the program is for another service' using errcode = '22023';
  end if;

  -- create_program re-checks access and a live service; save_draft checks the document.
  new_id := public.create_program_with_draft(b.enrollment_id, p_draft);
  update public.import_batches set status = 'committed', program_id = new_id, idempotency_key = p_idempotency_key,
    review = p_review, review_version = review_version + 1, result = result - 'sourceItems', committed_at = now(), updated_at = now()
  where id = b.id;
  return new_id;
end;
$$;

create or replace function public.cancel_import(p_batch_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  b public.import_batches;
begin
  select * into b from public.import_batches where id = p_batch_id for update;
  if not found or not private.staff_can_access_client(b.client_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if b.status = 'committed' then
    raise exception 'this import is already saved' using errcode = '55000';
  end if;
  update public.import_batches set status = 'cancelled', updated_at = now() where id = b.id;
end;
$$;

-- Unfinished batches hold the parsed file; they go after 7 days (decision 0068).
create or replace function private.purge_import_batches()
returns void language sql security definer set search_path = ''
as $$
  delete from public.import_batches where status <> 'committed' and updated_at < now() - interval '7 days';
$$;

revoke all on function private.import_open_issues(jsonb, jsonb), private.import_review_ok(jsonb), private.purge_import_batches()
  from public, anon, authenticated;
revoke all on function public.create_import_batch(uuid, jsonb, jsonb), public.save_import_review(uuid, integer, jsonb),
  public.commit_import(uuid, uuid, jsonb, jsonb), public.cancel_import(uuid) from public, anon, authenticated;
grant execute on function public.create_import_batch(uuid, jsonb, jsonb), public.save_import_review(uuid, integer, jsonb),
  public.commit_import(uuid, uuid, jsonb, jsonb), public.cancel_import(uuid) to authenticated;

select cron.schedule('import-batches-purge', '23 3 * * *', 'select private.purge_import_batches()');
