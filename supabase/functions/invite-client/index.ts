// Invite a client (FR-01). Runs server-side with the service role; the caller must be an admin or
// the coach the client is assigned to. The auth user created by the invitation is bound to the
// intended client record here, so a browser-supplied email or id can never claim a client record.
import { allowedRedirect, canActOnClient, inviteExpiry, readJson, serve, serviceClient, staffCaller, UUID } from '../_shared/http.ts';

serve(async (req, reply) => {
  // 1. Identify the caller with their own token and check the protected role table.
  const caller = await staffCaller(req);
  if (!caller) return reply(401, { error: 'Sign in required' });

  // 2. Validate input.
  const body = await readJson(req);
  if (!body) return reply(400, { error: 'Invalid request body' });
  if (typeof body.clientId !== 'string' || !UUID.test(body.clientId)) return reply(400, { error: 'clientId must be a UUID' });
  const redirectTo = allowedRedirect(body.redirectTo);
  if (!redirectTo) return reply(400, { error: 'redirectTo is not an allowed callback URL' });

  // 3. Privileged work with the service role, scoped to the one validated client id.
  const admin = serviceClient();
  if (!(await canActOnClient(admin, caller, body.clientId))) return reply(403, { error: 'You can only invite your own clients' });
  const { data: client, error: clientError } = await admin
    .from('clients')
    .select('id, email, full_name, status, auth_user_id')
    .eq('id', body.clientId)
    .maybeSingle();
  if (clientError) return reply(500, { error: 'Could not load client' });
  if (!client) return reply(404, { error: 'Client not found' });
  if (client.status === 'disabled') return reply(409, { error: 'Client access is disabled. Reactivate before inviting.' });
  if (client.status === 'active') return reply(409, { error: 'Client already has an active account' });

  // The email names who created the account (decision 0110).
  const { data: inviter } = await admin.from('profiles').select('display_name').eq('auth_user_id', caller.id).maybeSingle();

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(client.email, {
    redirectTo,
    data: { display_name: client.full_name, invited_by: inviter?.display_name ?? '' },
  });
  if (inviteError || !invited.user) {
    const exists = /already (been )?registered|already exists/i.test(inviteError?.message ?? '');
    // Never bind an existing account by matching email; that needs an explicit operator decision.
    return reply(exists ? 409 : 502, {
      error: exists ? 'An account with this email already exists and is not linked to this client.' : 'The invitation could not be sent',
    });
  }

  const stamp = { invite_sent_at: new Date().toISOString(), invite_expires_at: inviteExpiry() };
  if (client.auth_user_id) {
    if (client.auth_user_id !== invited.user.id) return reply(409, { error: 'Client is linked to a different account' });
    await admin.from('clients').update(stamp).eq('id', client.id);
    console.log(JSON.stringify({ action: 'client_invite_resent', client_id: client.id, actor: caller.id }));
    return reply(200, { status: 'resent' });
  }

  // Bind only if still unbound, so two concurrent invitations cannot both claim the record.
  const { data: bound, error: bindError } = await admin
    .from('clients')
    .update({ auth_user_id: invited.user.id, status: 'invited', ...stamp })
    .eq('id', client.id)
    .is('auth_user_id', null)
    .select('id');
  if (bindError || !bound?.length) {
    await admin.auth.admin.deleteUser(invited.user.id);
    return reply(409, { error: 'Client was linked by another request; no new account was kept' });
  }
  // Operational log without personal data (NFR-08). A durable audit table arrives with M3/M8.
  console.log(JSON.stringify({ action: 'client_invited', client_id: client.id, actor: caller.id }));
  return reply(200, { status: 'invited' });
});
