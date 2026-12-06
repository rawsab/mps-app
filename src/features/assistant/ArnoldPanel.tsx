import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Alert, Button, Card, Spinner } from '@/components/ui';
import { Chip, IconButton } from '@/components/controls';
import { CloseIcon, PlusIcon, SendIcon, SparkleIcon } from '@/components/icons';
import { parseAnswer, type Inline } from '@/domain/assistant/answer';
import { lookedAt, type TimeOffProposal } from './api';
import type { Arnold, Turn } from './useArnold';

const STARTERS = [
  'Do I have any meetings tomorrow?',
  'How active were my clients in the last 7 days?',
  'Take next Friday from 1 to 3 PM off.',
];

const bold = (parts: Inline[]) => parts.map((p, i) => (p.bold ? <strong key={i} className="font-semibold text-text">{p.text}</strong> : <span key={i}>{p.text}</span>));

/** A reply drawn from parsed blocks only, never as HTML (decision 0095). */
function AnswerText({ text }: { text: string }) {
  return (
    <div className="grid gap-2 text-sm leading-relaxed text-text/90">
      {parseAnswer(text).map((block, i) => block.type === 'list'
        ? (block.ordered
          ? <ol key={i} className="list-decimal space-y-1 pl-5 marker:text-muted">{block.items.map((item, j) => <li key={j}>{bold(item)}</li>)}</ol>
          : <ul key={i} className="list-disc space-y-1 pl-5 marker:text-muted">{block.items.map((item, j) => <li key={j}>{bold(item)}</li>)}</ul>)
        : <p key={i}>{block.lines.map((line, j) => <span key={j}>{j ? <br /> : null}{bold(line)}</span>)}</p>)}
    </div>
  );
}

/** Phase 2 shows a proposal as text. The confirm button that saves it arrives with phase 3. */
function ProposalCard({ proposal }: { proposal: TimeOffProposal }) {
  return (
    <Card padding="sm" fill="page" className="text-sm">
      <p className="font-semibold text-text">Proposed time off</p>
      <p className="mt-0.5 text-text/90">{proposal.summary}</p>
      {proposal.conflicts.length ? (
        <p className="mt-2 text-muted">Meetings inside it: {proposal.conflicts.map((c) => `${c.client} at ${c.time}`).join(', ')}. Nothing is cancelled.</p>
      ) : null}
      <p className="mt-2 text-muted">Arnold can't save this yet. Add it under Time off &amp; extra hours on the Meetings page.</p>
    </Card>
  );
}

function TurnView({ turn }: { turn: Turn }) {
  if (turn.role === 'user') {
    return <div className="ml-8 justify-self-end whitespace-pre-wrap break-words rounded-card bg-text/[0.06] px-3 py-2 text-sm text-text">{turn.content}</div>;
  }
  const looked = lookedAt(turn.toolsUsed ?? []);
  return (
    <div className="mr-4 grid gap-2">
      <AnswerText text={turn.content} />
      {turn.proposals?.map((p, i) => <ProposalCard key={i} proposal={p} />)}
      {looked.length ? <p className="text-xs text-muted">Looked at {looked.join(', ')}</p> : null}
    </div>
  );
}

/**
 * The side panel for Ask Arnold (decision 0095). Beside the page from lg up, over it below. Coaches
 * only: the layout that holds it is the coach layout, and the function checks the role again.
 */
export function ArnoldPanel({ arnold, open, onClose, width, resizing, resizer }: { arnold: Arnold; open: boolean; onClose: () => void; width: number; resizing: boolean; resizer: ReactNode }) {
  const { turns, busy, error, send, retry, reset } = arnold;
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length, busy, error]);

  const submit = () => {
    if (!draft.trim() || busy) return;
    send(draft);
    setDraft('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
  };

  return (
    // Always mounted, so the chat and its scroll position survive closing. Closed, it is hidden and inert so
    // Tab and screen readers skip it. Below lg it fades and slides over the page; from lg up its width eases
    // open, pushing the page aside the way the sidebar collapse does. The clip keeps the content at full
    // width while the box grows, and the resize strip sits outside the clip so it is not cut in half.
    <div
      inert={!open}
      style={{ '--arnold-w': `${open ? width : 0}px`, '--arnold-inner': `${width}px` } as CSSProperties}
      className={`fixed inset-0 z-40 transition-[opacity,translate,visibility] duration-300 ease-in-out motion-reduce:transition-none ${open ? 'visible translate-x-0 opacity-100' : 'invisible translate-x-4 opacity-0'} lg:visible lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-dvh lg:w-[var(--arnold-w)] lg:shrink-0 lg:translate-x-0 lg:opacity-100 lg:transition-[width] ${resizing ? 'select-none lg:transition-none' : ''}`}
    >
      {resizer}
      <div className="h-full overflow-hidden">
    <aside
      id="arnold-panel"
      aria-label="Ask Arnold"
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      className="flex h-full w-full flex-col bg-sidebar text-text lg:w-[var(--arnold-inner)] lg:border-l lg:border-line/60"
    >
      <header className="flex items-center gap-2 px-4 py-3">
        <span className="text-gold-fg"><SparkleIcon /></span>
        <h2 className="flex-1 text-base font-semibold">Ask Arnold</h2>
        {turns.length ? <IconButton label="New chat" title="New chat" size="sm" disabled={busy} onClick={reset}><PlusIcon /></IconButton> : null}
        <IconButton label="Close Ask Arnold" title="Close" size="sm" onClick={onClose}><CloseIcon /></IconButton>
      </header>

      <div role="log" aria-live="polite" aria-label="Conversation with Arnold" className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {turns.length === 0 ? (
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <p className="text-base font-semibold">Hi, I'm Arnold.</p>
              <p className="text-sm text-muted">Ask me about your meetings, your clients' activity, or blocking off time. I only look things up and propose changes. You make them.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Example questions">
              {STARTERS.map((q) => <Chip key={q} pressed={false} size="md" onClick={() => send(q)}>{q}</Chip>)}
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            {turns.map((turn) => <TurnView key={turn.id} turn={turn} />)}
            {busy ? <Spinner small label="Arnold is working on it" /> : null}
            {error ? (
              <Alert title="Arnold could not answer">
                <p>{error}</p>
                {!busy ? <Button variant="on-alert" size="compact" className="mt-2" onClick={retry}>Try again</Button> : null}
              </Alert>
            ) : null}
          </div>
        )}
        <div ref={end} />
      </div>

      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="grid gap-1.5 p-3">
        <label htmlFor="arnold-input" className="sr-only">Your question for Arnold</label>
        {/* One bar: the field grows with the text and the send button sits inside it on the right. Radii nest: 16px bar, 6px padding, 10px button. */}
        <div className="flex items-end gap-2 rounded-2xl border border-line/60 bg-ink p-1.5 transition-[border-color,box-shadow] duration-150 focus-within:border-gold focus-within:shadow-focus">
          <textarea
            id="arnold-input" ref={input} rows={1} value={draft} maxLength={2000} placeholder="Ask me something..." onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown}
            className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:outline-none"
          />
          <Button type="submit" size="icon" aria-label="Send" title="Send (Enter)" disabled={!draft.trim() || busy}><SendIcon /></Button>
        </div>
        <p className="pl-4.5 text-xs text-muted/40">Arnold can be wrong. Check anything important.</p>
      </form>
    </aside>
      </div>
    </div>
  );
}
