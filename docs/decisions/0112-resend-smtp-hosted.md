# 0112: Resend SMTP on the hosted test server

PRD links: FR-01, FR-11, NFR-02. Follows decisions 0067, 0110 and 0111.

- **Domain.** `modernphysiquesystems.com` is verified in Resend for sending (DKIM, SPF and the `send` MX). The root MX stays on Google Workspace, so Resend's optional receiving MX is not added. The domain shows "Partially Failed" in Resend because of that record; sending is unaffected.
- **Sender.** "Modern Physique Systems" `<app@modernphysiquesystems.com>`.
- **Config.** `[remotes.test.auth.email.smtp]` in `supabase/config.toml` (host `smtp.resend.com`, port 465, user `resend`, password `env(RESEND_API_KEY)` read from the gitignored `supabase/.env`). Local development still uses Mailpit. Pushed with `supabase config push` (auth only).
- **Lifetime.** Links last 24 hours: `otp_expiry = 86400` and the function secret `INVITE_LIFETIME_SECONDS=86400`. They must match.
- **Rate limit.** Hosted `auth.rate_limit.email_sent = 60` an hour. The local value of 2 would otherwise be pushed.
- **Also pushed.** The five email templates and subjects, and the password-changed and email-changed notices.
- **Deployed 2026-12-18.** Migration `20261208000084`, and the functions `invite-client`, `manage-staff`, `send-reset`, `request-new-link`. The hosted frontend is not redeployed yet, so the Staff page is not on `mps-test`.
- **Open.** The first real test email has not arrived (see `docs/todo.md`, "Resume here"). The API key was shown in a chat transcript and should be rotated.
