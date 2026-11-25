// Operator-only: create the hosted test server's accounts (decision 0067).
// Matt as admin, plus three active clients with one service each. No programs or logs.
// Passwords are generated here and printed once; nothing secret is written to the repo.
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=sb_secret_... pnpm tsx scripts/provision-test.ts
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY for the hosted test project.');
if (/127\.0\.0\.1|localhost/.test(url)) throw new Error('This script is for the hosted test project. Locally, use pnpm db:reset.');

const admin = createClient(url, secret, { auth: { persistSession: false } });
const timezone = 'America/Toronto';

const staff = { email: 'matt@example.test', name: 'Matt Lizmore' };
const clients = [
  { email: 'client1@example.test', name: 'Test Client One', service: 'mesocycle' },
  { email: 'client2@example.test', name: 'Test Client Two', service: 'personal_training' },
  { email: 'client3@example.test', name: 'Test Client Three', service: 'nutrition' },
] as const;

const password = () => randomBytes(12).toString('base64url');

async function createUser(email: string, name: string) {
  const pw = password();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error || !data.user) throw new Error(`${email}: ${error?.message ?? 'no user returned'}`);
  const { error: profileError } = await admin.from('profiles').update({ timezone }).eq('auth_user_id', data.user.id);
  if (profileError) throw new Error(`${email} profile: ${profileError.message}`);
  return { id: data.user.id, password: pw };
}

const credentials: { role: string; email: string; password: string }[] = [];

const matt = await createUser(staff.email, staff.name);
const { error: roleError } = await admin.from('staff_roles').insert({ auth_user_id: matt.id, role: 'admin' });
if (roleError) throw new Error(`staff role: ${roleError.message}`);
credentials.push({ role: 'admin', email: staff.email, password: matt.password });

for (const c of clients) {
  const user = await createUser(c.email, c.name);
  const { data: client, error } = await admin
    .from('clients')
    .insert({
      auth_user_id: user.id,
      email: c.email,
      full_name: c.name,
      status: 'active',
      activated_at: new Date().toISOString(),
      primary_coach_id: matt.id,
      timezone,
    })
    .select('id')
    .single();
  if (error || !client) throw new Error(`${c.email} client: ${error?.message}`);
  const { error: enrollError } = await admin
    .from('service_enrollments')
    .insert({ client_id: client.id, service: c.service, coach_id: matt.id });
  if (enrollError) throw new Error(`${c.email} enrollment: ${enrollError.message}`);
  credentials.push({ role: `client (${c.service})`, email: c.email, password: user.password });
}

console.table(credentials);
