-- Adding people and sending invitations (decision 0111, FR-01, FR-02).
-- Coaches create and invite their own clients. Admins add staff, change roles and deactivate them.
-- Roles and invitation stamps are written only by `create_client`, the Edge Functions (service
-- role) and the functions below; browsers hold no write grant on any new column.

alter table public.staff_roles
  add column disabled_at timestamptz,
  add column invite_sent_at timestamptz,
  add column invite_expires_at timestamptz;
comment on column public.staff_roles.disabled_at is 'Set when an admin deactivates the account. Staff helper functions ignore disabled rows, so access ends at once even with a live token.';

alter table public.clients
  add column invite_sent_at timestamptz,
  add column invite_expires_at timestamptz;
comment on column public.clients.invite_expires_at is 'Written by the invite functions from the Auth link lifetime. Shows "Invite expired" and throttles resends.';

-- A deactivated staff member is no longer staff, an admin or a coach with client access.
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.staff_roles
    where auth_user_id = (select auth.uid()) and role = 'admin' and disabled_at is null
  );
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.staff_roles where auth_user_id = (select auth.uid()) and disabled_at is null);
$$;

create or replace function private.staff_can_access_client(target_client uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.is_admin()
      or exists (
        select 1
        from public.coach_clients cc
        join public.staff_roles sr on sr.auth_user_id = cc.coach_id and sr.role = 'coach' and sr.disabled_at is null
        where cc.coach_id = (select auth.uid()) and cc.client_id = target_client
      );
$$;

-- Creates a client, their service enrollments and an optional private note in one transaction.
-- The caller becomes the primary coach; a coach also gets the assignment that lets them see the client.
create or replace function public.create_client(
  p_full_name text,
  p_email text,
  p_timezone text,
  p_services public.service_kind[],
  p_notes text default ''
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  new_id uuid;
  svc public.service_kind;
begin
  if not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if coalesce(array_length(p_services, 1), 0) = 0 then
    raise exception 'choose at least one service' using errcode = '22023';
  end if;

  insert into public.clients (full_name, email, timezone, primary_coach_id)
  values (btrim(p_full_name), btrim(p_email), p_timezone, caller)
  returning id into new_id;

  if not private.is_admin() then
    insert into public.coach_clients (coach_id, client_id) values (caller, new_id);
  end if;

  for svc in select distinct unnest(p_services) loop
    insert into public.service_enrollments (client_id, service, coach_id) values (new_id, svc, caller);
  end loop;

  if btrim(coalesce(p_notes, '')) <> '' then
    insert into public.private_coach_notes (client_id, body) values (new_id, btrim(p_notes));
  end if;
  return new_id;
end;
$$;

-- Staff list for the admin Staff page, with what is needed to show an invitation's state.
create or replace function public.staff_members()
returns table (
  id uuid,
  name text,
  email text,
  role public.staff_role,
  disabled_at timestamptz,
  invite_expires_at timestamptz,
  last_sign_in_at timestamptz,
  signed_in boolean,
  client_count integer
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'only an administrator can list staff' using errcode = '42501';
  end if;
  return query
    select sr.auth_user_id,
           coalesce(nullif(btrim(p.display_name), ''), u.email::text, 'Unnamed staff member'),
           u.email::text,
           sr.role,
           sr.disabled_at,
           sr.invite_expires_at,
           u.last_sign_in_at,
           u.last_sign_in_at is not null,
           (select count(*)::int from public.clients c where c.primary_coach_id = sr.auth_user_id)
    from public.staff_roles sr
    join auth.users u on u.id = sr.auth_user_id
    left join public.profiles p on p.auth_user_id = sr.auth_user_id
    order by sr.disabled_at is not null, 2;
end;
$$;

-- The last active admin can neither be demoted nor deactivated. Checked here so every path
-- (the Edge Function, SQL run by an operator) is covered.
create or replace function private.keep_one_admin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and old.disabled_at is null
     and (new.role <> 'admin' or new.disabled_at is not null)
     and not exists (
       select 1 from public.staff_roles
       where role = 'admin' and disabled_at is null and auth_user_id <> old.auth_user_id
     ) then
    raise exception 'there must be at least one active administrator' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_roles_keep_one_admin before update on public.staff_roles
  for each row execute function private.keep_one_admin();

revoke all on function public.create_client(text, text, text, public.service_kind[], text) from public, anon;
revoke all on function public.staff_members() from public, anon;
grant execute on function public.create_client(text, text, text, public.service_kind[], text) to authenticated;
grant execute on function public.staff_members() to authenticated;

-- Used only by the request-new-link Edge Function (service role). Looks an account up by email
-- without exposing the auth schema. Disabled clients and deactivated staff are reported as such.
create or replace function public.account_for_email(p_email text)
returns table (
  user_id uuid,
  kind text,
  signed_in boolean,
  disabled boolean,
  invite_sent_at timestamptz,
  display_name text
)
language sql stable security definer set search_path = ''
as $$
  select u.id,
         case when sr.auth_user_id is not null then 'staff' else 'client' end,
         u.last_sign_in_at is not null,
         coalesce(sr.disabled_at is not null, c.status = 'disabled', false),
         coalesce(sr.invite_sent_at, c.invite_sent_at),
         coalesce(nullif(btrim(p.display_name), ''), '')
  from auth.users u
  left join public.staff_roles sr on sr.auth_user_id = u.id
  left join public.clients c on c.auth_user_id = u.id
  left join public.profiles p on p.auth_user_id = u.id
  where lower(u.email) = lower(btrim(p_email)) and (sr.auth_user_id is not null or c.id is not null)
  limit 1;
$$;
revoke all on function public.account_for_email(text) from public, anon, authenticated;
grant execute on function public.account_for_email(text) to service_role;
