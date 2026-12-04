-- When each client last signed in (decision 0071, Matt's 2026-12-03 list). Staff only, for the
-- clients they can access. Reads auth.users, so it is a security definer function; nothing else from
-- auth.users is returned. Null means the client has no account yet or has never signed in.
-- This is the last sign-in, not the last visit: a signed-in session can stay open for weeks.
create or replace function public.list_client_sign_ins()
returns table (client_id uuid, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  return query
    select c.id, u.last_sign_in_at
    from public.clients c
    left join auth.users u on u.id = c.auth_user_id
    where private.staff_can_access_client(c.id);
end;
$$;

revoke all on function public.list_client_sign_ins() from public, anon, authenticated;
grant execute on function public.list_client_sign_ins() to authenticated;
