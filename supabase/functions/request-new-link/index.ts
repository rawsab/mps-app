// Public: the "link expired" page asks for a fresh email (FR-01). It always answers 200 with the
// same body, so it cannot be used to find out which addresses have accounts. A person who never
// signed in gets a new invitation; everyone else gets a password reset link. One email a minute.
import { allowedRedirect, anonClient, EMAIL, inviteExpiry, readJson, serve, serviceClient } from '../_shared/http.ts';

const THROTTLE_MS = 60_000;

serve(async (req, reply) => {
  const body = await readJson(req);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const redirectTo = allowedRedirect(body?.redirectTo);
  if (!EMAIL.test(email) || !redirectTo) return reply(400, { error: 'Enter your email address.' });

  const done = () => reply(200, { status: 'ok' });
  const admin = serviceClient();
  const { data } = await admin.rpc('account_for_email', { p_email: email });
  const account = (data as { user_id: string; kind: 'staff' | 'client'; signed_in: boolean; disabled: boolean; invite_sent_at: string | null; display_name: string }[] | null)?.[0];
  if (!account || account.disabled) return done();
  if (account.invite_sent_at && Date.now() - Date.parse(account.invite_sent_at) < THROTTLE_MS) return done();

  const stamp = { invite_sent_at: new Date().toISOString(), invite_expires_at: inviteExpiry() };
  if (account.signed_in) {
    await anonClient().auth.resetPasswordForEmail(email, { redirectTo });
  } else {
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { display_name: account.display_name, invited_by: '', ...(account.kind === 'staff' ? { staff: true } : {}) },
    });
  }
  await admin
    .from(account.kind === 'staff' ? 'staff_roles' : 'clients')
    .update(stamp)
    .eq('auth_user_id', account.user_id);
  console.log(JSON.stringify({ action: 'new_link_requested', user_id: account.user_id }));
  return done();
});
