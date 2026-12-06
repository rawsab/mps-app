import { useCallback, useRef, useState } from 'react';
import { toApiMessages } from '@/domain/assistant/messages';
import { askArnold, type ArnoldMessage, type ArnoldStep, type TimeOffProposal } from './api';

export type Turn = ArnoldMessage & { id: number; note?: boolean; steps?: ArnoldStep[]; proposals?: TimeOffProposal[] };

/**
 * One chat with Arnold. It lives in the coach layout, so the conversation survives closing the panel
 * and moving between pages, and is gone on reload (nothing is stored). A failed question keeps the
 * coach's message so Try again can send it once more.
 */
export function useArnold() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(1);
  // A second send while one is running would answer out of order.
  const running = useRef(false);

  const run = useCallback(async (conversation: Turn[]) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const reply = await askArnold(toApiMessages(conversation));
      setTurns([...conversation, { id: nextId.current++, role: 'assistant', content: reply.answer, steps: reply.steps, proposals: reply.proposals }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const send = useCallback((text: string) => {
    const content = text.trim();
    if (!content || running.current) return;
    const conversation: Turn[] = [...turns, { id: nextId.current++, role: 'user', content }];
    setTurns(conversation);
    void run(conversation);
  }, [turns, run]);

  const retry = useCallback(() => { void run(turns); }, [turns, run]);
  // What the coach did in the chat (saved or skipped a proposal). It shows as a small line and goes to the model
  // as an app update, so a later "did that save?" is answered from fact.
  const note = useCallback((content: string) => setTurns((all) => [...all, { id: nextId.current++, role: 'user', content, note: true }]), []);
  const reset = useCallback(() => { if (!running.current) { setTurns([]); setError(null); } }, []);

  return { turns, busy, error, send, retry, reset, note };
}

export type Arnold = ReturnType<typeof useArnold>;
