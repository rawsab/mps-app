// Staff accounts (decision 0111). Admin only. The role is decided here from the validated request
// and written with the service role; a browser can never grant or change one (decision 0002).
import { allowedRedirect, EMAIL, inviteExpiry, readJson, serve, serviceClient, staffCaller, UUID } from '../_shared/http.ts';

const ROLES = ['admin', 'coach'];

serve(async (req, reply) => {
  const caller = await staffCaller(req);
  if (!caller) return reply(401, { error: 'Sign in required' });
  if (caller.role !== 'admin') return reply(403, { error: 'Only an admin can manage staff' });

  const body = await readJson(req);
  if (!body) return reply(400, { error: 'Invalid request body' });
  const action = body.action;
  const redirectTo = allowedRedirect(body.redirectTo);
  const admin = serviceClient();
  const log = (name: string, staffId: string) => console.log(JSON.stringify({ action: name, staff_id: staffId, actor: caller.id }));

  async function inviteEmail(email: string, displayName: string) {
    const { data: inviter } = await admin.from('profiles').select('display_name').eq('auth_user_id', caller!.id).maybeSingle();
    return admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: redirectTo!,
      data: { display_name: displayName, invited_by: inviter?.display_name ?? '', staff: true },
    });
  }

  if (action === 'invite') {
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!EMAIL.test(email)) return reply(400, { error: 'Enter a valid email address' });
    if (name.length < 1 || name.length > 120) return reply(400, { error: 'Enter a name up to 120 characters' });
    if (typeof body.role !== 'string' || !ROLES.includes(body.role)) return reply(400, { error: 'Choose a role' });
    if (!redirectTo) return reply(400, { error: 'redirectTo is not an allowed callback URL' });

    // An email that already belongs to a client or staff member is never reused or promoted.
    const { data: existing } = await admin.rpc('account_for_email', { p_email: email });
    if ((existing as unknown[] | null)?.length) return reply(409, { error: 'An account with this email already exists.' });

    const { data: invited, error } = await inviteEmail(email, name);
    if (error || !invited.user) {
      const exists = /already (been )?registered|already exists/i.test(error?.message ?? '');
      // An existing account is never promoted by email match.
      return reply(exists ? 409 : 502, { error: exists ? 'An account with this email already exists.' : 'The invitation could not be sent' });
    }
    const { error: roleError } = await admin.from('staff_roles').insert({
      auth_user_id: invited.user.id,
      role: body.role,
      granted_by: caller.id,
      invite_sent_at: new Date().toISOString(),
      invite_expires_at: inviteExpiry(),
    });
    if (roleError) {
      await admin.auth.admin.deleteUser(invited.user.id);
      return reply(500, { error: 'The account could not be created' });
    }
    log('staff_invited', invited.user.id);
    return reply(200, { status: 'invited' });
  }

  // Every other action names one staff member.
  if (typeof body.staffId !== 'string' || !UUID.test(body.staffId)) return reply(400, { error: 'staffId must be a UUID' });
  const staffId = body.staffId;
  const { data: staff } = await admin
    .from('staff_roles')
    .select('role, disabled_at')
    .eq('auth_user_id', staffId)
    .maybeSingle();
  if (!staff) return reply(404, { error: 'Staff member not found' });

  if (action === 'resend') {
    if (staff.disabled_at) return reply(409, { error: 'Reactivate this account first' });
    if (!redirectTo) return reply(400, { error: 'redirectTo is not an allowed callback URL' });
    const { data: user } = await admin.auth.admin.getUserById(staffId);
    if (!user.user?.email) return reply(404, { error: 'Staff member not found' });
    if (user.user.last_sign_in_at) return reply(409, { error: 'This person already has an account. Send a password reset instead.' });
    const { error } = await inviteEmail(user.user.email, String(user.user.user_metadata?.display_name ?? ''));
    if (error) return reply(502, { error: 'The invitation could not be sent' });
    await admin.from('staff_roles').update({ invite_sent_at: new Date().toISOString(), invite_expires_at: inviteExpiry() }).eq('auth_user_id', staffId);
    log('staff_invite_resent', staffId);
    return reply(200, { status: 'resent' });
  }

  if (action === 'set_role') {
    if (typeof body.role !== 'string' || !ROLES.includes(body.role)) return reply(400, { error: 'Choose a role' });
    // The database refuses to demote the last active admin (23514).
    const { error } = await admin.from('staff_roles').update({ role: body.role }).eq('auth_user_id', staffId);
    if (error) return reply(error.code === '23514' ? 409 : 500, { error: error.code === '23514' ? error.message : 'Could not change the role' });
    log('staff_role_changed', staffId);
    return reply(200, { status: 'updated' });
  }

  if (action === 'deactivate' || action === 'reactivate') {
    const off = action === 'deactivate';
    if (off && staffId === caller.id) return reply(409, { error: 'You cannot deactivate your own account' });
    const { error } = await admin.from('staff_roles').update({ disabled_at: off ? new Date().toISOString() : null }).eq('auth_user_id', staffId);
    if (error) return reply(error.code === '23514' ? 409 : 500, { error: error.code === '23514' ? error.message : 'Could not update the account' });
    // The ban stops new tokens; disabled_at already cuts data access for any token still alive.
    await admin.auth.admin.updateUserById(staffId, { ban_duration: off ? '876000h' : 'none' });
    log(off ? 'staff_deactivated' : 'staff_reactivated', staffId);
    return reply(200, { status: off ? 'deactivated' : 'reactivated' });
  }

  return reply(400, { error: 'Unknown action' });
});
