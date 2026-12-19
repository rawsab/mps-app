/**
 * Writes supabase/templates/*.html from scripts/emails/templates.ts, and a preview of every email
 * (with fictional data) to reports/emails/index.html. Run: pnpm emails:build, then open the preview.
 */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { EMAILS, fillTemplate, renderHtml } from './templates';

const person = { display_name: 'Jordan Rivera', invited_by: 'Matt Lizmore' };
const base = { SiteURL: '.', ConfirmationURL: 'https://example.test/auth/callback?token=preview', Email: 'jordan@example.test', NewEmail: 'jordan.rivera@example.test' };
const variants = [
  { file: 'invite-client', key: 'invite', label: 'Invitation (client)', data: person },
  { file: 'invite-staff', key: 'invite', label: 'Invitation (coach)', data: { ...person, staff: true } },
  ...(['recovery', 'password_changed', 'email_change', 'email_changed'] as const).map((key) => ({ file: key, key, label: key, data: person })),
];

mkdirSync('supabase/templates', { recursive: true });
mkdirSync('reports/emails', { recursive: true });
cpSync('public/logo', 'reports/emails/logo', { recursive: true });
for (const e of EMAILS) writeFileSync(`supabase/templates/${e.key}.html`, renderHtml(e));

const cards = variants.map((v) => {
  const spec = EMAILS.find((e) => e.key === v.key)!;
  writeFileSync(`reports/emails/${v.file}.html`, fillTemplate(renderHtml(spec), { ...base, Data: v.data }));
  const subject = fillTemplate(spec.subject, { ...base, Data: v.data });
  return `<section><h2>${v.label}</h2><p>Subject: <b>${subject}</b></p><div class="row"><iframe src="${v.file}.html" width="600" height="${spec.button ? 640 : 480}"></iframe><iframe src="${v.file}.html" width="375" height="${spec.button ? 760 : 560}"></iframe></div></section>`;
});
writeFileSync('reports/emails/index.html', `<!doctype html><meta charset="utf-8"><title>Email preview</title><style>body{font:15px system-ui;margin:24px;background:#e9e7e0}section{margin-bottom:40px}.row{display:flex;gap:24px;flex-wrap:wrap}iframe{border:1px solid #bbb;background:#fff}</style><h1>Email preview (fictional data)</h1>${cards.join('')}`);
console.log('Wrote supabase/templates/*.html and reports/emails/index.html');
