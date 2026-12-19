/** FR-01 / NFR-01 (decision 0111): adding people and sending invitations through the real Edge Functions.
 * Needs `pnpm exec supabase functions serve` and a freshly seeded database. Emails go to local Mailpit. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

function localConfig() {
  if (process.env.SUPABASE_TEST_URL && process.env.SUPABASE_TEST_PUBLISHABLE_KEY) {
    return { url: process.env.SUPABASE_TEST_URL, key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY };
  }
  const config = execSync('pnpm exec supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const get = (key: string) => new RegExp(`^${key}="?([^"\\n]+)"?`, 'm').exec(config)?.[1] ?? '';
  return { url: get('API_URL'), key: get('PUBLISHABLE_KEY') || get('ANON_KEY') };
}

const { url, key } = localConfig();
const redirectTo = 'http://127.0.0.1:5173/auth/callback';
const suffix = crypto.randomUUID().slice(0, 8);

async function signIn(email: string) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: 'local-dev-only-password' });
  if (error) throw error;
  return client;
}

/** The status and JSON body of a function call, whether it succeeded or not. */
async function call(client: SupabaseClient, name: string, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke(name, { body: { redirectTo, ...body } });
  if (!error) return { status: 200, body: data as Record<string, unknown> };
  const response = (error as { context?: Response }).context;
  return { status: response?.status ?? 0, body: (await response?.json().catch(() => ({}))) as Record<string, unknown> };
}

describe('adding people', () => {
  it('a coach creates a client and invites them, but only their own', async () => {
    const coach = await signIn('priya.nair@example.test');
    const created = await coach.rpc('create_client', {
      p_full_name: 'Invite Test',
      p_email: `invite.${suffix}@example.test`,
      p_timezone: 'America/Toronto',
      p_services: ['nutrition'],
      p_notes: '',
    });
    expect(created.error).toBeNull();
    const id = created.data as string;
    expect((await call(coach, 'invite-client', { clientId: id })).status).toBe(200);

    const other = await signIn('liam.oconnor@example.test');
    expect((await call(other, 'invite-client', { clientId: id })).status).toBe(403);
    expect((await call(other, 'send-reset', { clientId: id })).status).toBe(403);
  });

  it('a client cannot use the account functions', async () => {
    const client = await signIn('maya.chen@example.test');
    expect((await call(client, 'invite-client', { clientId: crypto.randomUUID() })).status).toBe(401);
    expect((await call(client, 'manage-staff', { action: 'invite' })).status).toBe(401);
  });

  it('only an admin manages staff', async () => {
    const coach = await signIn('priya.nair@example.test');
    expect((await call(coach, 'manage-staff', { action: 'invite', name: 'X', email: `x.${suffix}@example.test`, role: 'admin' })).status).toBe(403);
    expect((await call(coach, 'send-reset', { staffId: crypto.randomUUID() })).status).toBe(403);
    expect((await coach.rpc('staff_members')).error).not.toBeNull();
  });

  it('an admin invites a coach, changes their role and deactivates them', async () => {
    const admin = await signIn('matt@example.test');
    const email = `coach.${suffix}@example.test`;
    expect((await call(admin, 'manage-staff', { action: 'invite', name: 'New Coach', email, role: 'coach' })).status).toBe(200);
    expect((await call(admin, 'manage-staff', { action: 'invite', name: 'New Coach', email, role: 'coach' })).status).toBe(409);

    const listed = await admin.rpc('staff_members');
    const member = (listed.data as { id: string; email: string; role: string; signed_in: boolean }[]).find((m) => m.email === email);
    expect(member).toMatchObject({ role: 'coach', signed_in: false });

    expect((await call(admin, 'manage-staff', { action: 'set_role', staffId: member!.id, role: 'admin' })).status).toBe(200);
    expect((await call(admin, 'manage-staff', { action: 'set_role', staffId: member!.id, role: 'coach' })).status).toBe(200);
    expect((await call(admin, 'manage-staff', { action: 'deactivate', staffId: member!.id })).status).toBe(200);
    expect((await call(admin, 'manage-staff', { action: 'reactivate', staffId: member!.id })).status).toBe(200);
  });

  it('the only admin cannot demote or deactivate themselves', async () => {
    const admin = await signIn('matt@example.test');
    const me = (await admin.auth.getUser()).data.user!.id;
    expect((await call(admin, 'manage-staff', { action: 'deactivate', staffId: me })).status).toBe(409);
    expect((await call(admin, 'manage-staff', { action: 'set_role', staffId: me, role: 'coach' })).status).toBe(409);
  });

  it('request-new-link answers the same for an unknown address', async () => {
    const anon = createClient(url, key, { auth: { persistSession: false } });
    const unknown = await call(anon, 'request-new-link', { email: `nobody.${suffix}@example.test` });
    expect(unknown).toEqual({ status: 200, body: { status: 'ok' } });
    expect((await call(anon, 'request-new-link', { email: 'not-an-email' })).status).toBe(400);
  });
});
