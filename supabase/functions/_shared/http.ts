// Shared plumbing for the account functions (invite-client, manage-staff, send-reset, request-new-link).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ALLOWED_ORIGINS = (Deno.env.get('APP_ORIGINS') ?? 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// Mirrors the Auth link lifetime (`otp_expiry`). Set INVITE_LIFETIME_SECONDS to match it on a hosted project.
export const INVITE_LIFETIME_SECONDS = Number(Deno.env.get('INVITE_LIFETIME_SECONDS') ?? 3600);

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function serviceClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export function anonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
}

function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!;
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export type Reply = (status: number, body: Record<string, unknown>) => Response;

/** Handles OPTIONS and non-POST, then calls `handle`. */
export function serve(handle: (req: Request, reply: Reply) => Promise<Response>) {
  Deno.serve((req) => {
    const headers = { ...cors(req.headers.get('Origin')), 'Content-Type': 'application/json' };
    const reply: Reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST') return Promise.resolve(reply(405, { error: 'Method not allowed' }));
    return handle(req, reply);
  });
}

export type Caller = { id: string; role: 'admin' | 'coach' };

/** Identifies the caller from their own token and reads their role. Deactivated staff are refused. */
export async function staffCaller(req: Request): Promise<Caller | null> {
  const authorization = req.headers.get('Authorization');
  if (!authorization) return null;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authorization } } });
  const { data: userData, error } = await asCaller.auth.getUser();
  if (error || !userData.user) return null;
  const { data: role } = await asCaller
    .from('staff_roles')
    .select('role, disabled_at')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();
  if (!role || role.disabled_at) return null;
  return { id: userData.user.id, role: role.role as Caller['role'] };
}

/** The app origin a link may point to: the caller's own origin if allowed, else the first allowed one. */
export function appOrigin(req: Request): string {
  const origin = req.headers.get('Origin');
  return origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!;
}

/** Only the app's own callback URL may receive a link. */
export function allowedRedirect(redirectTo: unknown): string | null {
  if (typeof redirectTo !== 'string') return null;
  return ALLOWED_ORIGINS.some((origin) => redirectTo === `${origin}/auth/callback`) ? redirectTo : null;
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function inviteExpiry(): string {
  return new Date(Date.now() + INVITE_LIFETIME_SECONDS * 1000).toISOString();
}

/** A coach may act only on clients assigned to them; an admin on any. */
export async function canActOnClient(admin: SupabaseClient, caller: Caller, clientId: string): Promise<boolean> {
  if (caller.role === 'admin') return true;
  const { data } = await admin.from('coach_clients').select('client_id').eq('coach_id', caller.id).eq('client_id', clientId).maybeSingle();
  return !!data;
}
