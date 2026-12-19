# 0113: Manual meeting reminders

PRD links: FR-11, FR-07. The PRD promises no guaranteed reminder system, so a reminder is only ever sent by hand. Owner answers 2026-12-19.

- **Who and how often.** The meeting's coach or an admin, from the meeting dialog (**Send reminder**), for an upcoming scheduled meeting only. One reminder per meeting every 12 hours. A disabled client is refused.
- **Content.** Meeting title (or "Session"), the time in the client's time zone, the coach's video link when they have one, and an **Open the app** button to the client's Meetings page.
- **Where.** Edge Function `send-meeting-reminder` checks the caller, then `public.claim_meeting_reminder` (service role only) locks the meeting row, applies the 12-hour limit and records the send in `meeting_reminders` (staff can read it, nobody writes it from the browser). If the email fails, the record is removed so the coach can try again. Migration `20261219000085`, pgTAP `066_meeting_reminders.test.sql`.
- **Mail.** This is the first email that does not go through Supabase Auth. `_shared/mail.ts` posts to Resend when the function secret `RESEND_API_KEY` is set (sender from `MAIL_FROM`, default `app@modernphysiquesystems.com`) and otherwise to Mailpit's HTTP API, so local runs never reach a real inbox.
- **Template.** `MEETING_REMINDER` in `scripts/emails/templates.ts`, same look as the auth emails. `pnpm emails:build` writes it to `supabase/functions/_shared/meeting-reminder-email.ts`; the function fills the placeholders with escaped values.
- **Hosted, not done yet.** Needs `supabase db push`, `supabase secrets set RESEND_API_KEY=...`, `supabase functions deploy send-meeting-reminder --use-api`, and a frontend deploy.
- **Manual checks.** Open an upcoming meeting as its coach: **Send reminder** shows. The email lands in Mailpit with the right time and link. A second click within 12 hours shows the 12-hour message. As another coach the button is hidden. Past, cancelled or requested-change meetings show no button.
