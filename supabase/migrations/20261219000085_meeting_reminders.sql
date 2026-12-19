-- Manual meeting reminders (decision 0113, FR-11): a coach sends a reminder email for one meeting by
-- hand. Never automatic. This table is the audit trail and the rate limit (one per meeting per 12 hours).
-- Only the send-meeting-reminder Edge Function writes it, through public.claim_meeting_reminder (service role only) with the
-- service role; staff can read the history for clients they can access.
create table public.meeting_reminders (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  sent_by uuid references auth.users (id) on delete set null,
  sent_at timestamptz not null default now()
);
create index meeting_reminders_meeting on public.meeting_reminders (meeting_id, sent_at desc);

-- Records a reminder unless one went out in the last 12 hours. Returns null when claimed, else when the
-- next one is allowed. The meeting row lock makes two clicks at once send one email.
create or replace function public.claim_meeting_reminder(p_meeting_id uuid, p_sent_by uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
  m public.meetings;
  last_sent timestamptz;
begin
  select * into m from public.meetings where id = p_meeting_id for update;
  if not found then
    raise exception 'meeting not found' using errcode = 'P0002';
  end if;
  select max(sent_at) into last_sent from public.meeting_reminders where meeting_id = p_meeting_id;
  if last_sent is not null and last_sent > now() - interval '12 hours' then
    return last_sent + interval '12 hours';
  end if;
  insert into public.meeting_reminders (meeting_id, client_id, sent_by) values (m.id, m.client_id, p_sent_by);
  return null;
end;
$$;

alter table public.meeting_reminders enable row level security;
create policy meeting_reminders_select on public.meeting_reminders for select to authenticated
  using (private.staff_can_access_client(client_id));

revoke all on public.meeting_reminders from anon, authenticated;
grant select on public.meeting_reminders to authenticated;
grant select, delete on public.meeting_reminders to service_role;

revoke all on function public.claim_meeting_reminder(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_meeting_reminder(uuid, uuid) to service_role;
