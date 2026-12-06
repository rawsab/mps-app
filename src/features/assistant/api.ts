import { requireSupabase } from '@/lib/supabase';
import type { TimeOffProposal } from '../../../supabase/functions/_shared/assistant';

export type { TimeOffProposal };
export type ArnoldMessage = { role: 'user' | 'assistant'; content: string };
export type ArnoldReply = { answer: string; toolsUsed: string[]; proposals: TimeOffProposal[]; remainingToday: number };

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

/** What each tool looked at, for the "Looked at" line under an answer. */
const TOOL_LABELS: Record<string, string> = {
  list_clients: 'your clients',
  list_meetings: 'your meetings',
  get_activity_summary: 'client activity',
  propose_time_off: 'your calendar',
};

export function lookedAt(toolsUsed: string[]): string[] {
  return [...new Set(toolsUsed.map((t) => TOOL_LABELS[t] ?? t))];
}
