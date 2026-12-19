# 0111: Adding people and sending invitations

PRD links: FR-01, FR-02, NFR-01, NFR-08. Follows decisions 0002 (identity binding) and 0110 (email templates).

- **Owner request (2026-12-08).** Coaches and admins need a way to add people and send invites.
- **Discrepancy with the PRD.** PRD section 4 says coaches do not manage client access by default and that a staff-management screen is not needed for the MVP. The owner chose: coaches create and invite their own clients, and admins add and manage staff. The PRD stays as written until the owner approves editing it.
- **Coaches and clients.** `create_client` (security definer, any active staff) creates the client, enrollments and optional private note in one transaction. The caller becomes primary coach; a coach also gets the `coach_clients` row that lets them see the client. `invite-client` accepts an admin or the client's assigned coach. Coaches still cannot change services or disable a client.
- **Staff.** Admins use the Staff page (`/coach/staff`). Everything goes through the `manage-staff` Edge Function: invite (name, email, role), resend, change role, deactivate, reactivate. The role comes from the server only. An email that already belongs to a client or staff member is refused (409), never promoted or linked.
- **Deactivation.** `staff_roles.disabled_at`. `private.is_admin`, `is_staff` and `staff_can_access_client` ignore disabled rows, so access ends at once even with a live token. The function also bans the auth user so no new token is issued. A trigger refuses to demote or deactivate the last active admin.
- **Invitation state.** `clients` and `staff_roles` have `invite_sent_at` and `invite_expires_at`, written only by the functions. The expiry comes from the `INVITE_LIFETIME_SECONDS` function secret (default 3600, matching local `otp_expiry`). The UI shows "Invite expired" from it. Set the secret to match `otp_expiry` on a hosted project.
- **Password resets.** `send-reset`: admin for anyone, a coach for their own clients. Refused for people who have not signed in yet (resend the invitation instead) and for disabled accounts.
- **Expired links.** `request-new-link` is public (`verify_jwt = false`). It always answers 200, so it cannot reveal which addresses have accounts, and sends one email a minute per account: a new invitation if the person never signed in, otherwise a reset link. The callback page shows the email form when a link has expired and says "Reset your password" or "Set your password" from the link type.
- **Clients created by an admin** now have the admin as primary coach (before, none).
- **Not done.** Resend SMTP wiring and the hosted `otp_expiry`, a command-palette entry for Staff, regenerating the Help search index (`pnpm help:index` needs Cloudflare credentials), the email-change flow.
- **Manual checks.**
  1. As a coach (`priya.nair@example.test`), the Clients page shows **New client** with **Send the invitation email now** ticked. Create a client and find the email in Mailpit (`http://127.0.0.1:54324`).
  2. The row menu offers **Resend invitation**, or **Send password reset** for an active client. The client page has **Send password reset** under Client settings; **Disable** is admin only.
  3. As admin (`matt@example.test`), **Staff** is in the sidebar. Add a coach, resend, change role, deactivate and reactivate. Coaches do not see **Staff**.
  4. Open an old invitation link: the page offers a new link by email.
  5. Check light and dark on the Staff page and the expired link page, at phone width too.
