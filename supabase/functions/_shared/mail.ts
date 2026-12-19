// Sends one email that does not go through Supabase Auth. Hosted: Resend's API, with RESEND_API_KEY and
// MAIL_FROM set as function secrets. Local: Mailpit's HTTP API, so a local run can never reach a real inbox.
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? 'Modern Physique Systems <app@modernphysiquesystems.com>';
// shortcut: assumes Docker Desktop's host name for the local Mailpit; change it if the local stack runs elsewhere.
const MAILPIT_URL = Deno.env.get('MAILPIT_URL') ?? 'http://host.docker.internal:54324';

export async function sendMail(mail: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    const res = RESEND_API_KEY
      ? await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: MAIL_FROM, to: [mail.to], subject: mail.subject, html: mail.html }),
        })
      : await fetch(`${MAILPIT_URL}/api/v1/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ From: { Email: 'app@example.test', Name: 'Modern Physique Systems' }, To: [{ Email: mail.to }], Subject: mail.subject, HTML: mail.html }),
        });
    return res.ok;
  } catch {
    return false;
  }
}
