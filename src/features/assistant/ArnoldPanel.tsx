import { Link } from 'react-router';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Alert, Button, Card, Spinner } from '@/components/ui';
import { Chip, IconButton } from '@/components/controls';
import { AlertCircleIcon, CalendarIcon, ClientsIcon, CloseIcon, PencilIcon, ReviewsIcon, TrashIcon, SendIcon, SparkleIcon } from '@/components/icons';
import { parseAnswer, type Inline } from '@/domain/assistant/answer';
import { WORKING_PHRASES, nextPhrase } from '@/domain/assistant/phrases';
import { RobotBenchPress } from './ArnoldArt';
import { friendlyError } from '@/features/clients/api';
import { useSaveProposedTimeOff, type ArnoldStep, type Proposal, type TimeOffProposal } from './api';
import { ActionCard } from './ArnoldActions';
import { WidgetView } from './ArnoldWidgets';
import type { Arnold, Turn } from './useArnold';

/** How long each waiting line stays before the next one. */
const PHRASE_MS = 2800;
/** Matches the `arnold-out` animation, so the chat is cleared as it finishes fading. */
const CLEAR_MS = 150;

const STARTERS = [
  'What does my day look like?',
  'Which clients owe a balance?',
  'How active were my clients in the last 7 days?',
  'Take next Friday from 1 to 3 PM off.',
];

const bold = (parts: Inline[]) => parts.map((p, i) => {
  const text = p.code ? <code className="rounded bg-text/[0.08] px-1 py-0.5 font-mono text-[0.85em]">{p.text}</code> : p.italic ? <em>{p.text}</em> : p.text;
  const styled = p.bold ? <strong className="font-semibold text-text">{text}</strong> : text;
  return p.href
    ? <Link key={i} to={p.href} className="text-gold-fg underline decoration-1 underline-offset-2 hover:decoration-2">{styled}</Link>
    : <span key={i}>{styled}</span>;
});

/** A reply drawn from parsed blocks only, never as HTML (decision 0095). */
function AnswerText({ text }: { text: string }) {
  return (
    <div className="grid gap-2 text-sm leading-relaxed text-text/90">
      {parseAnswer(text).map((block, i) => block.type === 'rule'
        ? <hr key={i} className="my-1 h-px border-0 bg-text/15" />
        : block.type === 'table'
        ? (
          <div key={i} className="-mx-1 overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>{block.header.map((cell, c) => <th key={c} scope="col" className={`bg-text/[0.06] px-2.5 py-1.5 text-xs font-medium text-muted ${c === 0 ? 'rounded-l-lg' : ''} ${c === block.header.length - 1 ? 'rounded-r-lg' : ''}`}>{bold(cell)}</th>)}</tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c} className="px-2.5 py-1.5 align-top tabular-nums">{bold(cell)}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        )
        : block.type === 'list'
        ? (block.ordered
          ? <ol key={i} className="list-decimal space-y-1 pl-5 marker:text-muted">{block.items.map((item, j) => <li key={j} className={block.depths[j] ? 'ml-5' : undefined}>{bold(item)}</li>)}</ol>
          : <ul key={i} className="list-disc space-y-1 pl-5 marker:text-muted">{block.items.map((item, j) => <li key={j} className={block.depths[j] ? 'ml-5' : undefined}>{bold(item)}</li>)}</ul>)
        : <p key={i}>{block.lines.map((line, j) => <span key={j}>{j ? <br /> : null}{bold(line)}</span>)}</p>)}
    </div>
  );
}

/** Arnold proposes; nothing is saved until the coach presses Add time off (decision 0096). */
function ProposalCard({ proposal, onNote }: { proposal: TimeOffProposal; onNote: (text: string) => void }) {
  // Chosen once per card, so pressing the button twice saves once.
  const [id] = useState(() => crypto.randomUUID());
  const [outcome, setOutcome] = useState<'saved' | 'skipped' | null>(null);
  const save = useSaveProposedTimeOff();
  const conflicts = proposal.conflicts.map((c) => `${c.client} at ${c.time}`).join(', ');
  return (
    <Card padding="sm" fill="page" className="text-sm">
      <p className="font-semibold text-text">Proposed time off</p>
      <p className="mt-0.5 text-text/90">{proposal.summary}</p>
      {conflicts ? <p className="mt-2 text-muted">Meetings inside it: {conflicts}. They stay scheduled; nothing is cancelled.</p> : null}
      {outcome === 'saved' ? <p className="mt-2 font-medium text-success">Added to your time off.</p> : null}
      {outcome === 'skipped' ? <p className="mt-2 text-muted">Not saved.</p> : null}
      {outcome === null ? (
        <>
          {save.error ? <p role="alert" className="mt-2 text-danger">{friendlyError(save.error)}</p> : null}
          <div className="mt-3 flex gap-2">
            <Button size="compact" busy={save.isPending} onClick={() => save.mutate({ id, proposal }, {
              onSuccess: () => { setOutcome('saved'); onNote(`Time off saved: ${proposal.summary}. No meetings were changed.`); },
            })}>Add time off</Button>
            <Button size="compact" variant="ghost" disabled={save.isPending} onClick={() => { setOutcome('skipped'); onNote(`Time off not saved: ${proposal.summary}`); }}>Not now</Button>
          </div>
        </>
      ) : null}
    </Card>
  );
}

function ProposalView({ proposal, onNote }: { proposal: Proposal; onNote: (text: string) => void }) {
  return proposal.kind === 'time_off' ? <ProposalCard proposal={proposal} onNote={onNote} /> : <ActionCard proposal={proposal} onNote={onNote} />;
}

const STEP_ICONS: Record<string, ReactNode> = {
  list_clients: <ClientsIcon />,
  list_meetings: <CalendarIcon />,
  get_activity_summary: <ReviewsIcon />,
  propose_time_off: <PencilIcon />,
};

/** A step's icon: a proposal is a pencil, a lookup of meetings a calendar, and so on; anything else gets the sparkle. */
const stepIcon = (tool: string): ReactNode => STEP_ICONS[tool] ?? (tool.startsWith('propose_') ? <PencilIcon /> : /meeting|schedule|open_times|attendance/.test(tool) ? <CalendarIcon /> : /client|activity|trend|history|changes/.test(tool) ? <ClientsIcon /> : /request|unread/.test(tool) ? <ReviewsIcon /> : <SparkleIcon />);

/** What Arnold did to answer, one step per row with a line down to the next, above the reply. */
function Steps({ steps }: { steps: ArnoldStep[] }) {
  return (
    <ol aria-label="What Arnold did" className="grid text-xs text-muted/70">
      {steps.map((step, i) => (
        <li key={i} style={{ animationDelay: `${i * 90}ms` }} className="arnold-rise relative flex gap-2 pb-2.5 last:pb-0">
          {i < steps.length - 1 ? <span aria-hidden className="absolute bottom-0 left-2 top-5 w-px -translate-x-1/2 bg-text/15" /> : null}
          <span aria-hidden className="mt-px grid size-4 shrink-0 place-items-center [&_svg]:size-3.5">{stepIcon(step.tool)}</span>
          <span className="min-w-0">
            {step.label}
            {step.ok ? null : <span className="text-danger/80"> · did not work</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The waiting line: a spinner and a gym-flavoured phrase that changes every few seconds. Screen readers hear one steady message. */
export function Working() {
  const [phrase, setPhrase] = useState<string>(WORKING_PHRASES[0]);
  useEffect(() => {
    const timer = window.setInterval(() => setPhrase((current) => nextPhrase(current)), PHRASE_MS);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div role="status" className="arnold-rise flex items-center gap-2 text-sm text-muted">
      <Spinner small />
      <span className="sr-only">Arnold is working on it</span>
      <span aria-hidden key={phrase} className="arnold-phrase">{phrase}</span>
    </div>
  );
}

function TurnView({ turn, onNote }: { turn: Turn; onNote: (text: string) => void }) {
  if (turn.note) return <p className="arnold-rise text-center text-xs text-muted/70">{turn.content}</p>;
  if (turn.role === 'user') {
    return <div className="arnold-rise ml-8 justify-self-end whitespace-pre-wrap break-words rounded-card bg-text/[0.06] px-3 py-2 text-sm text-text">{turn.content}</div>;
  }
  return (
    <div data-turn={turn.id} className="arnold-rise mr-4 grid gap-2">
      {turn.steps?.length ? <Steps steps={turn.steps} /> : null}
      <AnswerText text={turn.content} />
      {turn.widgets?.map((w, i) => <WidgetView key={i} widget={w} />)}
      {turn.proposals?.map((p, i) => <ProposalView key={i} proposal={p} onNote={onNote} />)}
    </div>
  );
}

/**
 * The side panel for Ask Arnold (decision 0095). Beside the page from lg up, over it below. Coaches
 * only: the layout that holds it is the coach layout, and the function checks the role again.
 */
export function ArnoldPanel({ arnold, open, onClose, width, resizing, resizer }: { arnold: Arnold; open: boolean; onClose: () => void; width: number; resizing: boolean; resizer: ReactNode }) {
  const { turns, busy, error, send, retry, reset, note } = arnold;
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [clearing, setClearing] = useState(false);
  // Crossing the lg breakpoint flips opacity and visibility, which would play the close fade on a panel nobody opened.
  const [windowResizing, setWindowResizing] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const onResize = () => { setWindowResizing(true); window.clearTimeout(timer); timer = window.setTimeout(() => setWindowResizing(false), 150); };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); window.clearTimeout(timer); };
  }, []);
  const clear = () => {
    if (clearing || busy) return;
    // Fade the conversation out, then empty it. Reduced motion clears at once.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return reset();
    setClearing(true);
    window.setTimeout(() => { reset(); setClearing(false); }, CLEAR_MS);
  };

  // Focus and scrolling stay inside the panel: scrollIntoView and a plain focus() would also scroll the page behind it.
  useEffect(() => { if (open) input.current?.focus({ preventScroll: true }); }, [open]);
  // A new reply scrolls to its first line, so a long answer with cards is read from the top. Anything else (a question, the waiting line, an error) scrolls to the end.
  useEffect(() => {
    const box = log.current;
    if (!box) return;
    const last = turns.at(-1);
    const reply = last && last.role === 'assistant' && !last.note && !busy && !error ? box.querySelector<HTMLElement>(`[data-turn="${last.id}"]`) : null;
    box.scrollTo({ top: reply ? Math.max(0, reply.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8) : box.scrollHeight });
  }, [turns.length, busy, error]);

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
      className={`fixed inset-0 z-40 transition-[opacity,translate,visibility] duration-300 ease-in-out motion-reduce:transition-none ${open ? 'visible translate-x-0 opacity-100' : 'invisible translate-x-4 opacity-0'} lg:visible lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-dvh lg:w-[var(--arnold-w)] lg:shrink-0 lg:translate-x-0 lg:opacity-100 lg:transition-[width] ${resizing ? 'select-none lg:transition-none' : ''} ${windowResizing ? 'transition-none lg:transition-none' : ''}`}
    >
      {resizer}
      <div className="h-full overflow-hidden">
    <aside
      id="arnold-panel"
      aria-label="Ask Arnold"
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      className="flex h-full w-full flex-col bg-sidebar text-text lg:w-[var(--arnold-inner)] lg:border-l lg:border-line/60"
    >
      <header className="mx-3 mt-3 flex items-center gap-2 rounded-2xl bg-ink p-1 pl-3">
        <span className="text-gold-fg"><SparkleIcon /></span>
        <h2 className="flex-1 text-base font-semibold">Ask Arnold</h2>
        {turns.length ? <IconButton label="Clear chat" title="Clear chat" size="sm" disabled={busy || clearing} onClick={clear}><TrashIcon /></IconButton> : null}
        <IconButton label="Close Ask Arnold" title="Close" size="sm" onClick={onClose}><CloseIcon /></IconButton>
      </header>

      <div ref={log} role="log" aria-live="polite" aria-label="Conversation with Arnold" className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {turns.length === 0 ? (
          <div className="arnold-rise flex min-h-full flex-col gap-4">
            <div className="grid gap-1.5">
              <p className="text-base font-semibold">Hi, I'm Arnold.</p>
              <p className="text-sm text-muted/70">What can I help with? I can look things up, show you how to use the app, and prepare changes for you to approve.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Example questions">
              {STARTERS.map((q) => <Chip key={q} pressed={false} size="md" onClick={() => send(q)}>{q}</Chip>)}
            </div>
            <RobotBenchPress />
          </div>
        ) : (
          <div className={`grid gap-4 ${clearing ? 'arnold-out' : ''}`}>
            {turns.map((turn) => <TurnView key={turn.id} turn={turn} onNote={note} />)}
            {busy ? <Working /> : null}
            {error ? (
              <Alert title="Arnold could not answer" icon={<AlertCircleIcon />}>
                <p>{error}</p>
                {!busy ? <Button variant="on-alert" size="compact" className="mt-2" onClick={retry}>Try again</Button> : null}
              </Alert>
            ) : null}
          </div>
        )}
      </div>

      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="grid gap-1.5 p-3">
        <label htmlFor="arnold-input" className="sr-only">Your question for Arnold</label>
        {/* One bar: the field grows with the text and the send button sits inside it on the right. Radii nest: 16px bar, 6px padding, 10px button. */}
        <div className="flex items-end gap-2 rounded-2xl border border-line/60 bg-ink p-1.5 transition-[border-color,box-shadow] duration-150 focus-within:border-gold focus-within:shadow-focus">
          <textarea
            id="arnold-input" ref={input} rows={1} value={draft} maxLength={2000} placeholder="Ask me something..." onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown}
            className="arnold-input field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-text placeholder:text-muted/60 focus:outline-none"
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
