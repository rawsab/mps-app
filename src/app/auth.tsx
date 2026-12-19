import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ServiceKind } from '@/domain/programs/contract';
import { requireSupabase } from '@/lib/supabase';
import { photoUrl } from '@/features/profile/api';

export type Viewer = {
  userId: string;
  email: string;
  displayName: string;
  dateOfBirth: string | null;
  phoneNumber: string | null;
  avatarPath: string | null;
  avatarUrl: string | null;
  staffRole: 'admin' | 'coach' | null;
  /** IANA zone: the client record's for clients (it decides their "today"), the profile's for staff. */
  timezone: string;
  /** Staff only: the meeting link shown on their sessions and the late-cancellation window. */
  scheduling: { meetingUrl: string | null; lateCancelHours: number } | null;
  /** Staff only: where clients send e-transfers (decision 0053). */
  etransferEmail: string | null;
  /** Null when the user is not a client, or is a disabled client (RLS hides the record). */
  client: { id: string; fullName: string; status: string } | null;
  services: ServiceKind[];
};

type AuthState = { status: 'loading' } | { status: 'signed_out' } | { status: 'signed_in'; session: Session };

const AuthContext = createContext<AuthState>({ status: 'loading' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = requireSupabase();
    supabase.auth.getSession().then(({ data }) => {
      setState(data.session ? { status: 'signed_in', session: data.session } : { status: 'signed_out' });
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setState(session ? { status: 'signed_in', session } : { status: 'signed_out' });
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/**
 * Resolves what the signed-in user may see. Each read goes through RLS, so this reflects the
 * database's authorization rather than deciding it.
 */
async function loadViewer(session: Session): Promise<Viewer> {
  const supabase = requireSupabase();
  const userId = session.user.id;
  const [role, client, profile] = await Promise.all([
    // A deactivated staff member has no role here; the database already refuses them data (decision 0111).
    supabase.from('staff_roles').select('role').eq('auth_user_id', userId).is('disabled_at', null).maybeSingle(),
    supabase.from('clients').select('id, full_name, status, timezone').eq('auth_user_id', userId).maybeSingle(),
    supabase.from('profiles').select('display_name, date_of_birth, phone_number, avatar_path, timezone, meeting_url, late_cancel_hours, etransfer_email').eq('auth_user_id', userId).maybeSingle(),
  ]);
  for (const r of [role, client, profile]) if (r.error) throw r.error;

  let services: ServiceKind[] = [];
  if (client.data) {
    const enrollments = await supabase.from('service_enrollments').select('service, status').eq('client_id', client.data.id).neq('status', 'ended');
    if (enrollments.error) throw enrollments.error;
    services = enrollments.data.map((e) => e.service as ServiceKind);
    if (client.data.status === 'invited') {
      const { error } = await supabase.rpc('mark_client_active');
      if (error) throw error;
    }
  }
  return {
    userId,
    email: session.user.email ?? '',
    displayName: profile.data?.display_name ?? '',
    dateOfBirth: profile.data?.date_of_birth ?? null,
    phoneNumber: profile.data?.phone_number ?? null,
    avatarPath: profile.data?.avatar_path ?? null,
    // A photo outage should not prevent navigation or access to profile settings.
    avatarUrl: await photoUrl(profile.data?.avatar_path ?? null).catch(() => null),
    staffRole: (role.data?.role as Viewer['staffRole']) ?? null,
    timezone: client.data?.timezone ?? profile.data?.timezone ?? 'UTC',
    scheduling: role.data ? { meetingUrl: profile.data?.meeting_url ?? null, lateCancelHours: profile.data?.late_cancel_hours ?? 24 } : null,
    etransferEmail: role.data ? profile.data?.etransfer_email ?? null : null,
    client: client.data ? { id: client.data.id, fullName: client.data.full_name, status: client.data.status } : null,
    services,
  };
}

export function useViewer() {
  const auth = useAuth();
  const session = auth.status === 'signed_in' ? auth.session : null;
  return useQuery({
    queryKey: ['viewer', session?.user.id],
    queryFn: () => loadViewer(session!),
    enabled: !!session,
    staleTime: 60_000,
    refetchInterval: 30 * 60_000,
  });
}

export async function signOut() {
  await requireSupabase().auth.signOut();
}
