// Sends a reminder email for one meeting, by hand (decision 0113, FR-11). Only the meeting's coach or an
// admin can send it, once per meeting every 12 hours. Never runs on a schedule.
import { appOrigin, readJson, serve, serviceClient, staffCaller, UUID } from '../_shared/http.ts';
import { sendMail } from '../_shared/mail.ts';
import { MEETING_REMINDER_HTML, MEETING_REMINDER_SUBJECT } from '../_shared/meeting-reminder-email.ts';

const escapeHtml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fill(template: string, values: Record<string, string>, raw: Record<string, string> = {}, escape = escapeHtml): string {
  return template.replace(/\{\{ \.(\w+) \}\}/g, (_, key: string) => raw[key] ?? escape(values[key] ?? ''));
}

serve(async (req, reply) => {
  const caller = await staffCaller(req);
  if (!caller) return reply(401, { error: 'Sign in required' });
  const body = await readJson(req);
  if (!body || typeof body.meetingId !== 'string' || !UUID.test(body.meetingId)) return reply(400, { error: 'Name a meeting' });

  const admin = serviceClient();
  const { data: meeting } = await admin
    .from('meetings')
    .select('id, client_id, coach_id, title, starts_at, status')
    .eq('id', body.meetingId)
    .maybeSingle();
  if (!meeting) return reply(404, { error: 'Meeting not found' });
  if (caller.role !== 'admin' && meeting.coach_id !== caller.id) return reply(403, { error: 'Only the meeting’s coach or an admin can send a reminder' });
  if (meeting.status !== 'scheduled' || new Date(meeting.starts_at) <= new Date()) return reply(409, { error: 'Reminders go out for upcoming meetings only' });

  const [{ data: client }, { data: coach }] = await Promise.all([
    admin.from('clients').select('email, full_name, status, timezone').eq('id', meeting.client_id).maybeSingle(),
    meeting.coach_id ? admin.from('profiles').select('display_name, meeting_url').eq('auth_user_id', meeting.coach_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!client) return reply(404, { error: 'Client not found' });
  if (client.status === 'disabled') return reply(409, { error: 'Client access is disabled' });

  const retryAt = await admin.rpc('claim_meeting_reminder', { p_meeting_id: meeting.id, p_sent_by: caller.id });
  if (retryAt.error) return reply(502, { error: 'The reminder could not be recorded' });
  if (retryAt.data) return reply(429, { error: 'A reminder for this meeting was already sent in the last 12 hours', retryAt: retryAt.data });

  const when = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'short', timeZone: client.timezone }).format(new Date(meeting.starts_at))
    + ` (${new Intl.DateTimeFormat('en-US', { timeZoneName: 'short', timeZone: client.timezone }).formatToParts(new Date(meeting.starts_at)).find((p) => p.type === 'timeZoneName')?.value ?? client.timezone})`;
  const coachName = coach?.display_name ?? 'Modern Physique Systems';
  const title = meeting.title ?? 'Session';
  const videoUrl = coach?.meeting_url as string | null | undefined;
  const values = { Title: title, When: when, Coach: coachName, Name: client.full_name.split(' ')[0] ?? client.full_name, AppURL: `${appOrigin(req)}/meetings` };
  // The link is built here so the template never needs a conditional; the URL is escaped for the attribute and the text.
  const raw = { VideoLine: videoUrl ? `Join by video: <a href="${escapeHtml(videoUrl)}" style="color:inherit">${escapeHtml(videoUrl)}</a>` : '' };

  const sent = await sendMail({
    to: client.email,
    subject: fill(MEETING_REMINDER_SUBJECT, values, {}, (v) => v),
    html: fill(MEETING_REMINDER_HTML, values, raw),
  });
  if (!sent) {
    // Release the claim so the coach can try again.
    await admin.from('meeting_reminders').delete().eq('meeting_id', meeting.id).eq('sent_by', caller.id).gte('sent_at', new Date(Date.now() - 60_000).toISOString());
    return reply(502, { error: 'The email could not be sent' });
  }
  console.log(JSON.stringify({ action: 'meeting_reminder_sent', meeting_id: meeting.id, actor: caller.id }));
  return reply(200, { status: 'sent' });
});
