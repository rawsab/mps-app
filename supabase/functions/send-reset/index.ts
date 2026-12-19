// Sends a password reset email on someone's behalf (decision 0111). An admin can reset anyone;
// a coach only their own clients. Disabled and never-activated accounts are refused so the email
// cannot be used to get around an invitation or a deactivation.
import { allowedRedirect, anonClient, canActOnClient, readJson, serve, serviceClient, staffCaller, UUID } from '../_shared/http.ts';

serve(async (req, reply) => {
  const caller = await staffCaller(req);
  if (!caller) return reply(401, { error: 'Sign in required' });

  const body = await readJson(req);
  if (!body) return reply(400, { error: 'Invalid request body' });
  const redirectTo = allowedRedirect(body.redirectTo);
  if (!redirectTo) return reply(400, { error: 'redirectTo is not an allowed callback URL' });
  const admin = serviceClient();

  let userId: string | null = null;
  if (typeof body.clientId === 'string' && UUID.test(body.clientId)) {
    if (!(await canActOnClient(admin, caller, body.clientId))) return reply(403, { error: 'You can only reset your own clients' });
    const { data: client } = await admin.from('clients').select('auth_user_id, status').eq('id', body.clientId).maybeSingle();
    if (!client) return reply(404, { error: 'Client not found' });
    if (client.status === 'disabled') return reply(409, { error: 'Client access is disabled' });
    userId = client.auth_user_id;
  } else if (typeof body.staffId === 'string' && UUID.test(body.staffId)) {
    if (caller.role !== 'admin') return reply(403, { error: 'Only an admin can reset staff passwords' });
    const { data: staff } = await admin.from('staff_roles').select('disabled_at').eq('auth_user_id', body.staffId).maybeSingle();
    if (!staff) return reply(404, { error: 'Staff member not found' });
    if (staff.disabled_at) return reply(409, { error: 'This account is deactivated' });
    userId = body.staffId;
  } else {
    return reply(400, { error: 'Name a client or a staff member' });
  }
  if (!userId) return reply(409, { error: 'This person has no account yet. Send an invitation instead.' });

  const { data: user } = await admin.auth.admin.getUserById(userId);
  if (!user.user?.email) return reply(404, { error: 'Account not found' });
  if (!user.user.last_sign_in_at) return reply(409, { error: 'This person has not accepted their invitation yet. Resend the invitation instead.' });

  const { error } = await anonClient().auth.resetPasswordForEmail(user.user.email, { redirectTo });
  if (error) return reply(502, { error: 'The email could not be sent' });
  console.log(JSON.stringify({ action: 'password_reset_sent', user_id: userId, actor: caller.id }));
  return reply(200, { status: 'sent' });
});
