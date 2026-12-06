import { useMutation, useQueryClient } from '@tanstack/react-query';
import { requireSupabase } from '@/lib/supabase';
import { ProgramDraft } from '@/domain/programs/contract';
import { fetchProgramDraft, saveProgramDraft, useCopyProgramToClient, useDuplicateProgram, useSetCurrentProgram } from '@/features/programs/api';
import { useStartFromTemplate } from '@/features/templates/api';
import { applyEdits, type Edit } from '../../../supabase/functions/_shared/assistant-draft';
import type { ActionProposal, PageContext, Proposal, TimeOffProposal, Widget } from '../../../supabase/functions/_shared/assistant';

export type { ActionProposal, PageContext, Proposal, TimeOffProposal, Widget };
export type ArnoldMessage = { role: 'user' | 'assistant'; content: string };
/** One step Arnold took to answer, for the list above the reply. */
export type ArnoldStep = { tool: string; ok: boolean; label: string; detail: string };
export type ArnoldReply = { answer: string; steps: ArnoldStep[]; proposals: Proposal[]; widgets: Widget[]; remainingToday: number };

/** The function allows 12 messages. The last one is always the coach's. */
export const MAX_SENT_MESSAGES = 12;

/** Asks the `assistant` Edge Function (decision 0094). It runs as the signed-in coach and checks their role itself. */
export async function askArnold(messages: ArnoldMessage[], context: PageContext | null): Promise<ArnoldReply> {
  const { data, error } = await requireSupabase().functions.invoke<ArnoldReply>('assistant', {
    body: { messages: messages.slice(-MAX_SENT_MESSAGES), context },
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

// ---------------------------------------------------------------------------
// Changes the coach confirms (decision 0106). A proposal names a kind and carries ids and values; each
// kind maps to one fixed app function here, so a proposal can never name a function to run.
// ---------------------------------------------------------------------------
type Args = Record<string, unknown>;
export type ActionDone = { link?: { to: string; label: string } };

async function rpc(name: string, args: Args): Promise<unknown> {
  const { data, error } = await requireSupabase().rpc(name, args);
  if (error) throw error;
  return data;
}

/** Ids and values for the audit row; long text is cut so the row stays small. */
const detailOf = (args: Args) => JSON.parse(JSON.stringify(args, (_k, v) => (typeof v === 'string' && v.length > 200 ? v.slice(0, 200) : v))) as Args;

/**
 * Runs a confirmed proposal. The change is reserved first (one place for the daily limit, and a second press
 * cannot run it twice), then the app function the normal screen uses runs as the coach, then the change is marked.
 */
export function useAssistantActions() {
  const queryClient = useQueryClient();
  const duplicate = useDuplicateProgram();
  const copyToClient = useCopyProgramToClient();
  const fromTemplate = useStartFromTemplate();
  const setCurrent = useSetCurrentProgram();

  const execute = async (p: ActionProposal, id: string): Promise<ActionDone> => {
    const a = p.args;
    const str = (k: string) => String(a[k] ?? '');
    const programLink = (clientId: string, programId: string) => ({ link: { to: `/coach/clients/${clientId}/programs/${programId}`, label: 'Open the draft' } });
    switch (p.kind) {
      case 'meeting_note': await rpc('save_meeting_notes', { p_meeting_id: str('meetingId'), p_notes: str('notes') }); return {};
      case 'attendance': await rpc('record_attendance_many', { p_meeting_ids: a.meetingIds, p_status: str('status') }); return {};
      case 'mark_read': await rpc('mark_activity_read', {}); return {};
      case 'meeting_add': await rpc('add_meeting', { p_client_id: str('clientId'), p_services: a.services, p_starts_at: str('startsAt'), p_duration_minutes: a.durationMinutes, p_programs: {}, p_notes: '' }); return { link: { to: `/coach/clients/${str('clientId')}/meetings`, label: 'Open meetings' } };
      case 'meeting_reschedule': await rpc('update_meeting', { p_meeting_id: str('meetingId'), p_starts_at: str('startsAt'), p_duration_minutes: a.durationMinutes }); return {};
      case 'meeting_cancel': await rpc('cancel_meeting', { p_meeting_id: str('meetingId'), p_reason: str('reason') }); return {};
      case 'request_response': {
        const accept = a.accept === true, reply = str('reply');
        if (a.requestKind === 'meeting_request') await rpc('respond_to_meeting_request', { p_request_id: str('requestId'), p_accept: accept, p_response: reply });
        else if (accept) await rpc('accept_service_request', { p_request_id: str('requestId') });
        else await rpc('decline_service_request', { p_request_id: str('requestId'), p_response: reply });
        return {};
      }
      case 'duplicate_program': {
        const programId = str('programId'), clientId = str('clientId');
        const created = a.toEnrollmentId ? await copyToClient.mutateAsync({ programId, enrollmentId: str('toEnrollmentId') }) : await duplicate.mutateAsync({ programId, replace: a.replace === true });
        return programLink(clientId, created);
      }
      case 'assign_template': return programLink(str('clientId'), await fromTemplate.mutateAsync({ templateId: str('templateId'), enrollmentId: str('enrollmentId') }));
      case 'set_current_program': await setCurrent.mutateAsync({ enrollmentId: str('enrollmentId'), programId: str('programId') }); return {};
      case 'draft_edit': {
        // The same edit list the card showed, checked like any editor save. It is saved against the lock version the card was
        // made from, so if the draft changed since (in the editor, or by another save) nothing is written and the coach is told.
        const snapshot = await fetchProgramDraft(str('programId'));
        if (!snapshot.draft) throw new Error('This program has no content to edit.');
        const { draft } = applyEdits(snapshot.draft as never, a.edits as Edit[], () => crypto.randomUUID());
        await saveProgramDraft(str('programId'), (a.lockVersion as number | null | undefined) ?? null, ProgramDraft.parse(draft));
        return programLink(str('clientId'), str('programId'));
      }
      case 'payment':
        await rpc('record_payment', { p_id: id, p_client_id: str('clientId'), p_amount_cents: a.amountCents, p_received_on: str('receivedOn'), p_method: str('method'), p_note: str('note'), p_charge_ids: [] });
        return { link: { to: `/coach/clients/${str('clientId')}/billing`, label: 'Open billing' } };
    }
  };

  const confirm = useMutation({
    mutationFn: async ({ id, proposal }: { id: string; proposal: ActionProposal }) => {
      const reserved = (await rpc('reserve_assistant_change', { p_id: id, p_kind: proposal.kind, p_summary: `${proposal.title}: ${proposal.headline ? `${proposal.headline.value} ${proposal.headline.caption}` : (proposal.lines[0] ?? '')}`, p_detail: detailOf(proposal.args) })) as { reserved: boolean };
      if (!reserved.reserved) throw new Error('This change was already made, or is being made.');
      try {
        const done = await execute(proposal, id);
        await rpc('finish_assistant_change', { p_id: id, p_outcome: 'saved' });
        return done;
      } catch (e) {
        await rpc('finish_assistant_change', { p_id: id, p_outcome: 'failed' }).catch(() => undefined);
        throw e;
      }
    },
    onSettled: () => queryClient.invalidateQueries(),
  });

  /** Reverses what the app can reverse: attendance, a cancellation, a move. */
  const undo = useMutation({
    mutationFn: async (p: ActionProposal) => {
      const a = p.args;
      if (p.kind === 'attendance') for (const id of a.meetingIds as string[]) await rpc('undo_attendance', { p_meeting_id: id });
      else if (p.kind === 'meeting_cancel') await rpc('reinstate_meeting', { p_meeting_id: String(a.meetingId) });
      else if (p.kind === 'meeting_reschedule') await rpc('update_meeting', { p_meeting_id: String(a.meetingId), p_starts_at: String(a.previousStartsAt), p_duration_minutes: a.durationMinutes });
      else throw new Error('This change cannot be undone here.');
    },
    onSettled: () => queryClient.invalidateQueries(),
  });

  return { confirm, undo };
}
