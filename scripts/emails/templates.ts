/**
 * Auth emails (decision 0110). The HTML in supabase/templates/ is generated from this file by
 * `pnpm emails:build`; edit here, never there. Placeholders are Supabase's Go-template variables.
 * Email clients ignore the app's CSS variables, so colours are fixed inline (see the decision).
 */
export interface EmailSpec {
  /** File name in supabase/templates/ and the config.toml key. */
  key: 'invite' | 'recovery' | 'password_changed' | 'email_change' | 'email_changed';
  subject: string;
  preheader: string;
  heading: string;
  paragraphs: string[];
  /** A tinted box under the text for the one fact the reader should check. */
  detail?: { label: string; value: string };
  button?: string;
  note?: string;
}

const WHO = '{{ if .Data.invited_by }}{{ .Data.invited_by }}{{ else }}Modern Physique Systems{{ end }}';

export const EMAILS: EmailSpec[] = [
  {
    key: 'invite',
    subject: 'Set up your Modern Physique Systems account',
    preheader: 'Choose a password to start using your account.',
    heading: 'Welcome to Modern Physique Systems',
    paragraphs: [
      'Hi {{ .Data.display_name }},',
      `${WHO} created your {{ if .Data.staff }}coach{{ else }}client{{ end }} account. Choose a password to finish setting it up.`,
    ],
    detail: { label: 'Your sign-in email', value: '{{ .Email }}' },
    button: 'Set up my account',
    note: `The link works once. If it has expired, ask ${WHO} to send a new one.`,
  },
  {
    key: 'recovery',
    subject: 'Reset your Modern Physique Systems password',
    preheader: 'Use this link to choose a new password.',
    heading: 'Reset your password',
    paragraphs: [
      'We got a request to reset the password for {{ .Email }}.',
      'Use the button below to choose a new password.',
    ],
    button: 'Choose a new password',
    note: 'If you did not ask for this, you can ignore this email. Your password stays the same.',
  },
  {
    key: 'password_changed',
    subject: 'Your Modern Physique Systems password was changed',
    preheader: 'The password for your account was just changed.',
    heading: 'Your password was changed',
    paragraphs: ['The password for {{ .Email }} was just changed.'],
    note: 'If this was not you, reset your password right away from the sign-in page and tell your coach.',
  },
  {
    key: 'email_change',
    subject: 'Confirm your new email address',
    preheader: 'Confirm this address to use it for sign-in.',
    heading: 'Confirm your new email address',
    paragraphs: [
      'Your sign-in email is changing from {{ .Email }}. Confirm the change with the button below.',
    ],
    detail: { label: 'New sign-in email', value: '{{ .NewEmail }}' },
    button: 'Confirm new email',
    note: 'If you did not ask for this, ignore this email. Nothing changes until you confirm.',
  },
  {
    key: 'email_changed',
    subject: 'Your Modern Physique Systems email was changed',
    preheader: 'The sign-in email for your account was just changed.',
    heading: 'Your email address was changed',
    paragraphs: ['The sign-in email for your account was just changed.'],
    detail: { label: 'New sign-in email', value: '{{ .Email }}' },
    note: 'If this was not you, contact your coach right away.',
  },
];

// Same values as the app's dark theme in src/index.css (ink, surface, surface-raised, text, muted, gold).
const INK = '#0a0a0a', CARD = '#171717', RAISED = '#202020', TEXT = '#f2f2f2', BODY = '#d4d4d4', MUTED = '#a3a3a3', GOLD = '#c8a55d';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function renderHtml(e: EmailSpec): string {
  const ps = e.paragraphs
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:${BODY}">${p}</p>`)
    .join('');
  const detail = e.detail
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td bgcolor="${RAISED}" style="background:${RAISED};border-radius:10px;padding:14px 18px"><div style="font-size:12px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:${MUTED}">${e.detail.label}</div><div style="margin-top:4px;font-size:16px;font-weight:500;color:${TEXT};word-break:break-all">${e.detail.value}</div></td></tr></table>`
    : '';
  const button = e.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td bgcolor="${GOLD}" style="background:${GOLD};border-radius:10px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:500;color:${INK};text-decoration:none">${e.button}</a></td></tr></table>`
    : '';
  const note = e.note
    ? `<p style="margin:24px 0 0;font-size:14px;line-height:1.55;color:${MUTED}">${e.note}</p>`
    : '';
  const fallback = e.button
    ? `<p style="margin:14px 0 0;font-size:12px;line-height:1.55;color:${MUTED}">Button not working? Paste this link into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:${MUTED};word-break:break-all">{{ .ConfirmationURL }}</a></p>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>${e.subject}</title></head>
<body style="margin:0;padding:0;background:${INK};font-family:${FONT}" bgcolor="${INK}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${INK}" style="background:${INK}"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 24px"><img src="{{ .SiteURL }}/logo/mps-logo-gold.png" alt="Modern Physique Systems" height="34" style="display:block;height:34px;width:auto;border:0"></td></tr>
<tr><td bgcolor="${CARD}" style="background:${CARD};border-radius:12px;padding:36px 32px">
<h1 style="margin:0 0 18px;font-size:28px;line-height:1.2;font-weight:300;letter-spacing:-.01em;color:${TEXT}">${e.heading}</h1>
${ps}${detail}${button}${note}${fallback}
</td></tr>
<tr><td style="padding:22px 4px 0;font-size:12px;line-height:1.5;color:${MUTED}">Modern Physique Systems<br>You got this email because of activity on your account.</td></tr>
</table></td></tr></table></body></html>
`;
}

/** Minimal Go-template stand-in: `{{ .A.b }}` and `{{ if .A.b }}x{{ else }}y{{ end }}` (no nesting). Enough for these emails. */
export function fillTemplate(html: string, vars: Record<string, unknown>): string {
  const get = (path: string): unknown => path.split('.').filter(Boolean).reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], vars);
  return html
    .replace(/\{\{ if (\.[\w.]+) \}\}(.*?)(?:\{\{ else \}\}(.*?))?\{\{ end \}\}/gs, (_, p: string, a: string, b = '') => (get(p) ? a : b))
    .replace(/\{\{ (\.[\w.]+) \}\}/g, (_, p: string) => String(get(p) ?? ''));
}
