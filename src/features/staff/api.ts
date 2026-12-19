import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { requireSupabase } from '@/lib/supabase';
import { callAccountFunction } from '@/features/clients/api';

export type StaffRole = 'admin' | 'coach';

export type StaffMember = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  disabled_at: string | null;
  invite_expires_at: string | null;
  last_sign_in_at: string | null;
  signed_in: boolean;
  client_count: number;
};

export type StaffState = 'active' | 'invited' | 'expired' | 'deactivated';

/** What the Staff page shows for a person (decision 0111). */
export function staffState(member: Pick<StaffMember, 'disabled_at' | 'signed_in' | 'invite_expires_at'>, now = Date.now()): StaffState {
  if (member.disabled_at) return 'deactivated';
  if (member.signed_in) return 'active';
  return member.invite_expires_at && Date.parse(member.invite_expires_at) < now ? 'expired' : 'invited';
}

export function useStaff() {
  return useQuery({
    queryKey: ['staff'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('staff_members');
      if (error) throw error;
      return data as StaffMember[];
    },
  });
}

type StaffAction =
  | { action: 'invite'; name: string; email: string; role: StaffRole }
  | { action: 'resend' | 'deactivate' | 'reactivate'; staffId: string }
  | { action: 'set_role'; staffId: string; role: StaffRole };

/** Every change goes through the `manage-staff` function, which checks the caller is an admin. */
export function useManageStaff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: StaffAction) => callAccountFunction('manage-staff', input),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff'] }),
      queryClient.invalidateQueries({ queryKey: ['transfer-coach-options'] }),
    ]),
  });
}

export function useSendStaffReset() {
  return useMutation({ mutationFn: (staffId: string) => callAccountFunction('send-reset', { staffId }) });
}
