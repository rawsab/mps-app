# 0110: Auth email templates and sender

PRD links: FR-01, FR-11, NFR-02. Follows decision 0067 (hosted test server) and the Resend item in `docs/todo.md`.

- **Emails.** Client or coach invitation, password reset, password changed notice, email change confirmation, email changed notice. All go through Supabase Auth, later with Resend as custom SMTP. Reminders are manual and later (FR-11). Google Calendar invitations stay open (0064, Q16 and Q20).
- **Source.** `scripts/emails/templates.ts` holds the content and one shared layout. `pnpm emails:build` writes `supabase/templates/*.html` (committed, wired in `config.toml`) and a preview in `reports/emails/index.html` with fictional data. A test fails if the committed HTML drifts.
- **Colours are fixed.** Email clients ignore the app's CSS variables, so the layout uses fixed inline colours copied from the app's dark theme (black page, dark card, gold button, tinted detail box, no borders). This is the one exception to "never hard-code colours". The tokens are copied from `src/index.css`.
- **Who created it.** `invite-client` passes the caller's display name as `invited_by` in user metadata. A `staff` flag switches the wording to a coach account. Admin-created staff accounts are not built yet.
- **Sender.** Name "Modern Physique Systems". Address `app@modernphysiquesystems.com` (recommended; the owner may pick `info@`). Not set up yet. Needs DNS records from the owner.
- **Logo.** The header loads `{{ .SiteURL }}/logo/mps-logo-gold.png`, so hosted emails need the hosted site URL set correctly. Locally it only shows when Mailpit can reach the dev server.
- **Not done.** Resend SMTP, hosted redirect URLs, invite versus recovery wording on `/auth/callback`, the expired-invite path, the email-change flow. Supabase's invite link lifetime is `otp_expiry` (1 hour locally), so the invite note does not state a duration.
- **Manual check.** Run `pnpm emails:build`, open `reports/emails/index.html`, and review wording, layout and the phone width.
