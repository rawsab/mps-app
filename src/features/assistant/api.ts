import { useMutation, useQueryClient } from '@tanstack/react-query';
import { requireSupabase } from '@/lib/supabase';
import type { TimeOffProposal } from '../../../supabase/functions/_shared/assistant';

export type { TimeOffProposal };
export type ArnoldMessage = { role: 'user' | 'assistant'; content: string };
/** One step Arnold took to answer, for the list above the reply. */
export type ArnoldStep = { tool: string; ok: boolean; label: string; detail: string };
export type ArnoldReply = { answer: string; steps: ArnoldStep[]; proposals: TimeOffProposal[]; remainingToday: number };

/** The function allows 12 messages. The last one is always the coach's. */
export const MAX_SENT_MESSAGES = 12;

/** Asks the `assistant` Edge Function (decision 0094). It runs as the signed-in coach and checks their role itself. */
export async function askArnold(messages: ArnoldMessage[]): Promise<ArnoldReply> {
  const { data, error } = await requireSupabase().functions.invoke<ArnoldReply>('assistant', {
    body: { messages: messages.slice(-MAX_SENT_MESSAGES) },
  });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error((detail as { error?: string } | null)?.error ?? 'Arnold is unavailable right now. Try again in a moment.');
  }
  if (!data) throw new Error('Arnold did not answer. Try again.');
  return data;
}

/**
 * Saves a proposal the coach confirmed (decision 0096). The database function saves the time off the same way
 * the Meetings page does and records the change. The id is chosen once per card, so a second press saves once.
 */
export function useSaveProposedTimeOff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, proposal }: { id: string; proposal: TimeOffProposal }) => {
      const { error } = await requireSupabase().rpc('confirm_assistant_time_off', {
        p_id: id, p_starts_at: proposal.startsAt, p_ends_at: proposal.endsAt, p_note: proposal.note,
      });
      if (error) throw error;
    },
    // The calendar and the open times follow the coach's time off.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['meetings'] }),
  });
}
