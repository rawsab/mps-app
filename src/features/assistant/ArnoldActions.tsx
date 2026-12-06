import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Card } from '@/components/ui';
import { friendlyError } from '@/features/clients/api';
import { programErrorMessage } from '@/features/programs/api';
import { ArrowRightIcon } from '@/components/icons';
import { useAssistantActions, type ActionDone, type ActionProposal } from './api';

/**
 * Arnold proposes; nothing is saved until the coach presses the button (decision 0106). The card shows the
 * exact effect, taken from the database by the function, who is told, and the outcome once it is pressed.
 */
export function ActionCard({ proposal, onNote }: { proposal: ActionProposal; onNote: (text: string) => void }) {
  // Chosen once per card, so pressing the button twice makes the change once (and a payment once).
  const [id] = useState(() => crypto.randomUUID());
  const [outcome, setOutcome] = useState<'saved' | 'skipped' | 'undone' | null>(null);
  const [done, setDone] = useState<ActionDone>({});
  const { confirm, undo } = useAssistantActions();
  const failure = confirm.error ?? undo.error;
  // Database messages are lower case with no full stop.
  const sentence = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
  const message = failure ? sentence(proposal.kind === 'draft_edit' ? programErrorMessage(failure) : friendlyError(failure)) : null;
  const busy = confirm.isPending || undo.isPending;

  return (
    <Card padding="sm" fill="page" className="text-sm">
      <p className="font-semibold text-text">{proposal.title}</p>
      {proposal.headline ? (
        <div className="mt-1">
          <p className="text-3xl font-semibold leading-tight tabular-nums text-text">{proposal.headline.value}</p>
          <p className="text-muted">{proposal.headline.caption}</p>
        </div>
      ) : null}
      <ul className="mt-1 grid gap-0.5 text-text/90">
        {proposal.lines.map((line, i) => <li key={i} className="break-words">{line}</li>)}
      </ul>
      {proposal.changes?.length ? (
        <ol className="mt-2 grid gap-2.5">
          {proposal.changes.map((c, i) => (
            <li key={i} className="grid gap-1">
              <p className="text-text"><span className="font-medium">{c.what}</span> <span className="text-muted">{c.where}</span></p>
              {/* Before in a quiet box, a right arrow, then after in a gold-tinted box, on one row. */}
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 break-words rounded-lg bg-text/[0.05] px-2.5 py-1.5 text-muted"><span className="sr-only">Before: </span>{c.before || 'None'}</div>
                <span aria-hidden className="text-muted"><ArrowRightIcon /></span>
                <div className="min-w-0 flex-1 break-words rounded-lg bg-gold/10 px-2.5 py-1.5 font-medium text-text"><span className="sr-only">After: </span>{c.after || 'Removed'}</div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {proposal.fields?.length ? (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 text-left">
          {proposal.fields.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-xs text-muted/70">{f.label}</dt>
              <dd className="break-words text-text/90">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {proposal.warnings?.length ? <ul className="mt-2 grid gap-0.5 text-text/90">{proposal.warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}</ul> : null}
      {proposal.notifies ? <p className="mt-2 text-muted">{proposal.notifies}</p> : null}

      {outcome === 'saved' ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="font-medium text-success">Done</p>
          {done.link ? <Link to={done.link.to} className="font-medium text-gold-fg hover:underline">{done.link.label}</Link> : null}
          {proposal.undoable ? (
            <Button size="compact" variant="ghost" busy={undo.isPending} onClick={() => undo.mutate(proposal, { onSuccess: () => { setOutcome('undone'); onNote(`Change undone, so it is no longer in effect: ${proposal.savedNote}`); } })}>Undo</Button>
          ) : null}
        </div>
      ) : null}
      {outcome === 'undone' ? <p className="mt-2 text-muted">Undone.</p> : null}
      {outcome === 'skipped' ? <p className="mt-2 text-muted">Not saved.</p> : null}
      {outcome === null || outcome === 'saved' ? (message ? <p role="alert" className="mt-2 text-danger">{message}</p> : null) : null}
      {outcome === null ? (
        <div className="mt-3 flex gap-2">
          <Button size="compact" busy={confirm.isPending} onClick={() => confirm.mutate({ id, proposal }, {
            onSuccess: (result) => { setDone(result); setOutcome('saved'); onNote(`Change saved: ${proposal.savedNote}`); },
          })}>{proposal.confirmLabel}</Button>
          <Button size="compact" variant="ghost" disabled={busy} onClick={() => { setOutcome('skipped'); onNote(`Change not saved: ${proposal.title}. ${proposal.lines[0] ?? ''}`); }}>{proposal.declineLabel}</Button>
        </div>
      ) : null}
    </Card>
  );
}
