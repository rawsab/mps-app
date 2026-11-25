# 0067 — Hosted test server

Date: 2026-11-25 · Status: accepted (owner request) · Built · Builds on 0001, 0002

- **Request.** Put the app online so Matt can try it, with no demo data: a login for Matt and three active clients.
- **Authorization.** The owner asked for it and created the hosted accounts under Modern Physique Systems: the Supabase organization and the Cloudflare account.

## What runs where

- **Supabase:** project `mps-test` (ref `yqdharnznodkhiqafddk`) in `ca-central-1`, on the Free plan. The region keeps client data in Canada, near Toronto clients. Supabase can't move a project, so production should probably use the same region. Matt decides (PRD §15.7).
  - `supabase db push` applied every migration. No seed files ran.
  - `invite-client` is deployed, and `APP_ORIGINS` is the site URL.
  - Auth settings come from `supabase/config.toml` through `[remotes.test]` (`supabase config push`): sign-up off, 10-character passwords, and the site URL and callback for the hosted app. The storage vector setting was not pushed; it needs the Pro plan.
- **Cloudflare:** the Worker `mps-test` serves `dist/` as static assets at https://mps-test.mps-app.workers.dev (`wrangler.jsonc`). Wrangler now sends new Pages projects to Workers, so the site uses Workers static assets instead of a Pages project. SPA mode (`not_found_handling`) replaces `public/_redirects`. Workers rejects that file's catch-all rule as a loop.

## Accounts

- `scripts/provision-test.ts`, run once by the operator with the project's secret key in the shell:
  - `matt@example.test` (admin).
  - Three active clients: `client1@example.test` (mesocycle), `client2@example.test` (personal training) and `client3@example.test` (nutrition). Matt is their primary coach.
  - The script generates the passwords. They are handed to the owner, not stored in the repo.
- **Exception to decision 0002.** These clients are bound to their accounts by the operator script, not by `invite-client`. The owner made this operator decision for the test server so the clients start active without an email. The app and the browser still have no way to bind accounts.
- Emails stay on `example.test`, so nothing can reach a real inbox.

## Not set up yet

- **Email.** Resend SMTP isn't configured. Supabase's built-in mail only sends to the project team, so invitations and password resets won't arrive. Setting up Resend comes next. Matt can then test invites with a real address he can read.
- Google Calendar sync (decision 0064).

## Redeploying

```sh
VITE_SUPABASE_URL=https://yqdharnznodkhiqafddk.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key> pnpm build
pnpm dlx wrangler@4.168.0 deploy
pnpm exec supabase db push             # new migrations (the repo is linked to mps-test)
pnpm exec supabase functions deploy invite-client --use-api
```

Shell values win over `.env.local`, so the local stack's values don't leak into the build.

## Manual checks

- [ ] https://mps-test.mps-app.workers.dev loads, and a deep link such as `/clients` loads after a refresh.
- [ ] Matt signs in and sees three active clients, each with one service, and no programs.
- [ ] Each client signs in and sees only their own service.
- [ ] The sign-in screen doesn't show "Local test accounts".
