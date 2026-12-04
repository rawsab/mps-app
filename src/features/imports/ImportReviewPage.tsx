import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { ConfirmDialog } from '@/components/Dialog';
import { TrashIcon, UndoIcon } from '@/components/icons';
import { DisclosureSummary } from '@/components/DisclosureSummary';
import { EditableText } from '@/components/EditableText';
import { Checkbox, IconButton, SegmentedControl, Tabs } from '@/components/controls';
import { LoadingRegion, SkeletonHeader, SkeletonRows } from '@/components/Skeleton';
import { Alert, Badge, Button, Card, controlClass, PageHeader, Panel, TextField } from '@/components/ui';
import { NormalizedImport, summarize, type IssueCode, type SourceItem } from '@/domain/imports/contract';
import { buildExcerpts, columnLetter, type Excerpt } from '@/domain/imports/excerpt';
import { commitPayload, ImportReview, reviewForCommit, reviewImport, type ImportAction, type ImportDecision, type ImportPlacement, type ReviewedIssue, type ReviewedSession } from '@/domain/imports/review';
import type { Load } from '@/domain/measurements/load';
import type { ProgramDraft } from '@/domain/programs/contract';
import { useClient } from '@/features/clients/api';
import { ProgramSpreadsheet } from '@/features/training/ProgramSpreadsheet';
import { formatDateTime } from '@/lib/format';
import { importErrorMessage, saveImportReview, useCancelImport, useCommitImport, useImportBatch, type ImportBatch } from './api';

type Step = 'review' | 'resolve' | 'save';

/** Steps 2 to 4 of an import (decision 0083): review, resolve, save as a draft. */
export function ImportReviewPage() {
  const { clientId, batchId } = useParams();
  const batch = useImportBatch(batchId);
  const client = useClient(clientId);
  const back = `/coach/clients/${clientId}`;
  if (batch.isPending) return <LoadingRegion label="Loading the import"><SkeletonHeader subtitle /><SkeletonRows count={4} /></LoadingRegion>;
  if (!batch.data) return <div className="grid gap-4"><Alert title="Import not found">{batch.error ? importErrorMessage(batch.error) : 'It may have been cancelled and cleared after 7 days.'}</Alert><Link className="link" to={back}>Back to the client</Link></div>;
  const b = batch.data;
  const name = client.data?.full_name ?? 'Client';
  if (b.status !== 'reviewing') {
    return <div className="grid gap-5">
      <PageHeader title={`Import ${b.file_name}`} subtitle={name} />
      {b.status === 'committed'
        ? <Alert tone="success" title="Saved as a draft program">Saved on {formatDateTime(b.committed_at!)}. {b.program_id ? <Link className="link" to={`/coach/clients/${clientId}/programs/${b.program_id}`}>Open the program</Link> : 'The program has since been deleted.'}</Alert>
        : <Alert tone="note" title="Import cancelled">Nothing was saved. You can import the file again from the client’s page.</Alert>}
      <Link className="link w-fit" to={back}>Back to {name}</Link>
    </div>;
  }
  const parsed = NormalizedImport.safeParse(b.result);
  if (!parsed.success) return <Alert title="This import can’t be shown">Its saved data is from another version. Cancel it and import the file again.</Alert>;
  return <ImportReviewWorkspace key={b.id} batch={b} result={parsed.data} clientName={name} />;
}

function ImportReviewWorkspace({ batch, result, clientName }: { batch: ImportBatch; result: NormalizedImport; clientName: string }) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('review');
  // Choices saved before phases B and C lack the newer fields; parsing fills their defaults.
  const [review, setReview] = useState<ImportReview>(() => ImportReview.parse(batch.review));
  const [version, setVersion] = useState(batch.review_version);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const reviewed = useMemo(() => reviewImport(result, review), [result, review]);
  const commit = useCommitImport(batch.id);
  const cancel = useCancelImport(batch.id);
  const key = useRef(crypto.randomUUID());
  const first = useRef(true);

  // Choices save shortly after each change, so a reload or another device keeps them.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      saveImportReview(batch.id, version, review).then((next) => { setVersion(next); setSaveState('saved'); setSaveError(null); })
        .catch((error) => { setSaveState('error'); setSaveError(importErrorMessage(error)); });
    }, 700);
    return () => window.clearTimeout(timer);
    // Saving follows the review only; the version moves with each save.
  }, [review]);

  const decide = (decision: ImportDecision | null, issueId: string) => setReview((current) => ({
    ...current, decisions: [...current.decisions.filter((d) => d.issueId !== issueId), ...(decision ? [decision] : [])],
  }));
  // Corrections to a logged set: a patch merges into its edit; null takes the edit away.
  const editSet = (key: string, patch: SetEdit | null) => setReview((current) => {
    const setEdits = { ...current.setEdits };
    const next = patch === null ? {} : { ...setEdits[key], ...patch };
    for (const k of Object.keys(next) as (keyof SetEdit)[]) if (next[k] === undefined || next[k] === false) delete next[k];
    if (Object.keys(next).length) setEdits[key] = next; else delete setEdits[key];
    return { ...current, setEdits };
  });
  // Open items with a suggestion: the gold first choice. Ones that need a typed value are left alone.
  const suggested = reviewed.issues.filter((i) => i.state === 'open' && ['accept', 'keep', 'notes'].includes(i.actions[0] ?? ''));
  const decideAll = (accept: boolean) => setReview((current) => {
    const ids = new Set(suggested.map((i) => i.issue.id));
    const choices = suggested.map((i): ImportDecision => accept ? { issueId: i.issue.id, action: i.actions[0]! }
      : i.actions.includes('separate') ? { issueId: i.issue.id, action: 'separate' } : { issueId: i.issue.id, action: 'exclude', reason: 'Suggestion declined' });
    return { ...current, decisions: [...current.decisions.filter((d) => !ids.has(d.issueId)), ...choices] };
  });
  const counts = summarize(result);
  const payload = commitPayload(review, reviewed);
  const titleMissing = !review.title.trim();
  const withResults = review.scope === 'program_and_results';
  const missingSetCounts = reviewed.program ? [...reviewed.program.sharedSections, ...reviewed.program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))]
    .reduce((n, s) => n + s.exercises.filter((e) => !e.prescription.setCount).length, 0) : 0;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  return <div className="grid min-w-0 gap-5">
    <Link to={`/coach/clients/${batch.client_id}`} className="-my-3 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-muted hover:text-text"><span aria-hidden>←</span>{clientName}</Link>
    <PageHeader
      title={<EditableText value={review.title.trim() || (batch.service === 'mesocycle' ? 'Untitled program style' : 'Untitled program')} initial={review.title}
        label={batch.service === 'mesocycle' ? 'program style' : 'program name'} onSave={(text) => setReview((r) => ({ ...r, title: text.trim().slice(0, 160) }))} />}
      subtitle={`Importing ${batch.file_name} · ${clientName} · ${batch.service === 'mesocycle' ? 'Mesocycle' : 'Personal training'} program`}
      actions={<div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted" role="status">{saveState === 'saving' ? 'Saving choices…' : saveState === 'error' ? 'Choices not saved' : 'Choices saved'}</span>
        <Button variant="secondary" onClick={() => setCancelling(true)}>Cancel import</Button>
      </div>} />
    <Alert visible={saveState === 'error'} title="Choices not saved">{saveError} <button type="button" className="link" onClick={() => window.location.reload()}>Reload</button></Alert>
    <Tabs label="Import steps" idPrefix="import-step" panelId="import-panel" value={step} onChange={setStep} options={[
      { value: 'review', label: '1. Review' },
      { value: 'resolve', label: <span className="inline-flex items-center gap-1.5">2. Resolve{reviewed.open ? <Badge size="sm" tone="gold-soft">{reviewed.open}</Badge> : null}</span> },
      { value: 'save', label: '3. Save' },
    ]} />
    <div id="import-panel" role="tabpanel" aria-labelledby={`import-step-${step}`} className="grid min-w-0 gap-5" tabIndex={0}>
      {step === 'review' ? <>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card padding="md"><p className="text-sm text-muted">Weeks</p><p className="mt-1 text-2xl font-semibold tabular-nums">{counts.weeks}</p></Card>
          <Card padding="md"><p className="text-sm text-muted">Days</p><p className="mt-1 text-2xl font-semibold tabular-nums">{counts.days}</p></Card>
          <Card padding="md"><p className="text-sm text-muted">Exercises</p><p className="mt-1 text-2xl font-semibold tabular-nums">{counts.exercises}</p></Card>
        </div>
        <NameCheck result={result} clientName={clientName} />
        <Panel className="grid gap-3">
          <h2 className="text-lg font-semibold">What to import</h2>
          <div role="radiogroup" aria-label="What to import" className="grid gap-2">
            <RadioOption name="scope" checked={!withResults} onChange={() => setReview((r) => ({ ...r, scope: 'program' }))}
              title="Program only" description="Weeks, days, exercises and their targets, notes and resources." />
            {reviewed.logged.sets > 0 ? <RadioOption name="scope" checked={withResults} onChange={() => setReview((r) => ({ ...r, scope: 'program_and_results' }))}
              title="Program and past results"
              description={`Also the logged weights and reps: ${plural(reviewed.logged.sets, 'set')} on ${plural(reviewed.logged.sessions, 'day')}, as completed workouts in ${clientName}’s log. Each workout needs a date, which you confirm in Save.`} /> : null}
          </div>
          {withResults && reviewed.logged.feedback ? <p className="text-sm text-muted">Muscle feedback scores in the file ({reviewed.logged.feedback}) aren’t imported.</p> : null}
        </Panel>
        <FileDetails batch={batch} result={result} />
        {reviewed.program ? <Panel className="grid gap-4">
          <div><h2 className="text-lg font-semibold">Preview</h2><p className="text-sm text-muted">The program as it will be saved, with your choices so far. Exercises that still need a choice show as read from the file.</p></div>
          {/* Every-workout sections show once, with the first week. */}
          {reviewed.program.weeks.map((week, index) => <ProgramSpreadsheet key={week.id} program={{ ...reviewed.program!, sharedSections: index === 0 ? reviewed.program!.sharedSections : [] }} service={batch.service} weekId={week.id} />)}
        </Panel> : null}
        <div><Button onClick={() => setStep('resolve')}>Next: Resolve</Button></div>
      </> : null}

      {step === 'resolve' ? <>
        <Panel className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-medium">Loads without a unit</h2><p className="text-sm text-muted">Numbers written without lb or kg use this unit. Loads with a unit keep theirs.</p></div>
          <SegmentedControl label="Unit for loads without one" value={review.loadUnit} onChange={(loadUnit) => setReview((r) => ({ ...r, loadUnit }))}
            options={[{ value: 'lb', label: 'lb' }, { value: 'kg', label: 'kg' }]} />
        </Panel>
        {reviewed.logged.sets > 0 && (missingSetCounts > 0 || reviewed.setCountsFilled > 0) ? <Panel className="grid gap-1">
          <Checkbox label={<span className="text-text">Fill in missing set counts from the logged sets</span>} checked={review.setCountsFromLogs}
            onChange={(event) => setReview((r) => ({ ...r, setCountsFromLogs: event.target.checked }))} />
          <p className="text-sm text-muted">{review.setCountsFromLogs
            ? `${plural(reviewed.setCountsFilled, 'exercise')} take the most sets logged for them in one workout.`
            : 'The template has no set counts, so they stay empty for you to fill in the editor.'}{missingSetCounts ? ` ${plural(missingSetCounts, 'exercise')} still without one.` : ''}</p>
        </Panel> : null}
        {reviewed.open === 0 ? <Alert tone="success" title="Nothing left to decide">Everything that needs a choice has one.</Alert> : null}
        <IssueList title="Needs a choice" issues={reviewed.issues.filter((i) => i.state === 'open')} items={result.sourceItems} onDecide={decide}
          actions={suggested.length ? <>
            {/* Side by side when there's room, otherwise in a menu. */}
            <div className="hidden flex-wrap gap-2 sm:flex">
              <Button onClick={() => decideAll(true)}>Accept all suggestions</Button>
              <Button variant="secondary" onClick={() => decideAll(false)}>Decline all suggestions</Button>
            </div>
            <div className="sm:hidden">
              <ActionsMenu label="All suggestions">
                <ActionItem onClick={() => decideAll(true)}>Accept all suggestions</ActionItem>
                <ActionItem onClick={() => decideAll(false)}>Decline all suggestions</ActionItem>
              </ActionsMenu>
            </div>
          </> : null} />
        <IssueList title="Decided" issues={reviewed.issues.filter((i) => i.state === 'resolved')} items={result.sourceItems} onDecide={decide} collapsed />
        <IssueList title="For your information" issues={reviewed.issues.filter((i) => i.state === 'note')} items={result.sourceItems} onDecide={decide} collapsed />
        <IssueList title="Set aside" issues={reviewed.issues.filter((i) => i.state === 'not_needed')} items={result.sourceItems} onDecide={decide} collapsed />
        <div><Button onClick={() => setStep('save')}>Next: Save</Button></div>
      </> : null}

      {step === 'save' ? <>
        <Panel className="grid gap-4">
          <h2 className="text-lg font-semibold">Name and place</h2>
          <TextField label={batch.service === 'mesocycle' ? 'Program Style' : 'Title'} required maxLength={160} value={review.title}
            onChange={(event) => setReview((r) => ({ ...r, title: event.target.value }))} error={titleMissing ? 'Give the program a name.' : undefined} />
          <div role="radiogroup" aria-label="Where it goes" className="grid gap-2">
            {PLACEMENTS.map((p) => <RadioOption key={p.value} name="placement" checked={review.placement === p.value}
              onChange={() => setReview((r) => ({ ...r, placement: p.value }))} title={p.title} description={p.description(clientName)} />)}
          </div>
          <TextField label="Week 1 started on" type="date" min="1900-01-01" max="9998-01-01" required={withResults || review.placement === 'past'} value={review.startDate ?? ''}
            onChange={(event) => setReview((r) => ({ ...r, startDate: event.target.value || null }))} className="sm:max-w-56"
            hint={withResults ? 'Sets each week’s start date and each past workout’s date. The file has no dates of its own.' : 'Sets each week’s start date. Optional for a draft.'} />
        </Panel>
        {withResults && reviewed.history.length ? <Panel className="grid gap-3">
          <div><h2 className="text-lg font-semibold">Past workouts</h2>
            <p className="text-sm text-muted">Each day with logged sets becomes a completed workout. Dates follow from Week 1’s start, one day apart; change any that differ. They show in {clientName}’s log {review.placement === 'past' ? 'when you save' : 'when you first publish the program'}.</p></div>
          <ul className="divide-y divide-line">
            {reviewed.history.map((s) => <li key={s.dayPath} className="grid gap-2 py-2"><div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0"><p className="font-medium">{s.label}</p><p className="text-sm text-muted">{plural(s.sets.filter((set) => !set.removed).length, 'set')}{s.startTime ? ` · ${s.startTime}${s.endTime ? `–${s.endTime}` : ''}` : ''}{s.notes ? ' · notes' : ''}</p></div>
              <TextField label={`Date for ${s.label}`} type="date" min="1900-01-01" max="9998-01-01" value={s.date ?? ''} className="w-44"
                onChange={(event) => setReview((r) => {
                  const dayDates = { ...r.dayDates };
                  if (!event.target.value || event.target.value === s.suggestedDate) delete dayDates[s.dayPath];
                  else dayDates[s.dayPath] = event.target.value;
                  return { ...r, dayDates };
                })} />
              </div>
              <PastWorkoutSets session={s} program={reviewed.program} onEdit={editSet} />
            </li>)}
          </ul>
        </Panel> : null}
        <Panel className="grid gap-4">
          <h2 className="text-lg font-semibold">Summary</h2>
          <ul className="list-inside list-disc text-sm">
            <li>A new {review.placement === 'past' ? 'past' : 'draft'} program for {clientName}, on their {batch.service === 'mesocycle' ? 'mesocycle' : 'personal training'} service: {plural(counts.weeks, 'week')}, {plural(counts.days, 'day')} and {plural(reviewed.program ? reviewed.program.weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.sections.reduce((k, s) => k + s.exercises.length, 0), 0), 0) + reviewed.program.sharedSections.reduce((n, s) => n + s.exercises.length, 0) : 0, 'exercise')}.</li>
            <li>{plural(review.decisions.length, 'choice')} made in Resolve. Loads without a unit use {review.loadUnit}.{reviewed.setCountsFilled ? ` ${plural(reviewed.setCountsFilled, 'set count')} filled from the logged sets.` : ''}</li>
            {withResults ? <li>{plural(reviewed.history.length, 'past workout')} with {plural(reviewed.history.reduce((n, s) => n + s.sets.filter((set) => !set.removed).length, 0), 'logged set')}, added to {clientName}’s log as your entries {review.placement === 'past' ? 'now' : 'when the program is first published'}.</li>
              : reviewed.logged.sets ? <li>Past results aren’t imported: {plural(reviewed.logged.sets, 'logged set')}.</li> : null}
            <li>{PLACEMENT_SUMMARY[review.placement](clientName)}</li>
          </ul>
          {reviewed.open ? <Alert tone="note">{plural(reviewed.open, 'item')} in Resolve still need{reviewed.open === 1 ? 's' : ''} a choice.</Alert> : null}
          {reviewed.saveProblems.filter((p) => p !== 'Give the program a name.').map((problem) => <Alert key={problem} tone="note">{problem}</Alert>)}
          <Alert visible={!!commit.error} title="Program not saved">{importErrorMessage(commit.error)}</Alert>
          <div className="flex flex-wrap gap-2">
            <Button busy={commit.isPending} disabled={!payload || commit.isPending || saveState === 'error'} onClick={() => {
              const final = reviewForCommit(review, reviewed);
              commit.mutate({ key: key.current, review: final, draft: payload!.draft, history: payload!.history }, {
                onSuccess: (programId) => navigate(`/coach/clients/${batch.client_id}/programs/${programId}`, { state: { importedFrom: batch.file_name, past: review.placement === 'past' } }),
              });
            }}>{review.placement === 'past' ? 'Save as past program' : 'Save as draft'}</Button>
            {reviewed.open ? <Button variant="secondary" onClick={() => setStep('resolve')}>Go to Resolve</Button> : null}
          </div>
        </Panel>
      </> : null}
    </div>
    {cancelling ? <ConfirmDialog title="Cancel this import?" tone="danger" confirmLabel="Cancel import" cancelLabel="Keep reviewing" pending={cancel.isPending}
      description="Your choices are discarded and nothing is saved. You can import the file again later."
      onClose={() => { if (!cancel.isPending) setCancelling(false); }}
      onConfirm={() => cancel.mutate(undefined, { onSuccess: () => navigate(`/coach/clients/${batch.client_id}`) })}>
      <Alert visible={!!cancel.error} title="Not cancelled">{importErrorMessage(cancel.error)}</Alert>
    </ConfirmDialog> : null}
  </div>;
}

type SetEdit = ImportReview['setEdits'][string];

/**
 * The weights and reps read for one past workout, to check and correct before saving (decision
 * 0084): type over a load or reps (read as in the Spreadsheet), remove a set, or undo either.
 */
function PastWorkoutSets({ session, program, onEdit }: { session: ReviewedSession; program: ProgramDraft | null; onEdit: (key: string, patch: SetEdit | null) => void }) {
  const names = new Map((program ? [...program.sharedSections, ...program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))] : [])
    .flatMap((s) => s.exercises.map((e) => [e.id, e.name] as const)));
  const changed = session.sets.filter((set) => set.edited || set.removed).length;
  const cell = 'border-b border-line px-2 py-1';
  const input = `${controlClass} h-9 border-line px-2 text-sm`;
  return <details open={changed > 0 || session.sets.some((set) => set.error) || undefined}>
    <DisclosureSummary className="cursor-pointer list-none text-sm text-gold-fg">Check weights and reps{changed ? ` · ${changed} changed` : ''}</DisclosureSummary>
    <div className="mt-2 w-fit max-w-full overflow-x-auto rounded-card border border-line">
      <table className="border-separate border-spacing-0 text-sm">
        <thead><tr>{['Exercise', 'Set', 'Load', 'Reps', ''].map((h, k) => <th key={k} scope="col" className="border-b border-line bg-surface-raised px-2 py-1.5 text-left font-normal text-muted">{h}</th>)}</tr></thead>
        <tbody>{session.sets.map((set) => <tr key={set.key} className={set.removed ? 'text-muted line-through' : ''}>
          <td className={`${cell} min-w-40`}>{names.get(set.exerciseId) ?? 'Exercise'}{set.fromExerciseId !== set.exerciseId ? <span className="block text-xs text-muted no-underline">logged as its alternative</span> : null}</td>
          <td className={`${cell} tabular-nums`}>{set.setNumber}</td>
          <td className={cell}>{set.removed ? loadText(set.load) : <input aria-label={`Load, ${names.get(set.exerciseId)} set ${set.setNumber}`} key={`${set.key}:${loadText(set.load)}`}
            defaultValue={set.load ? loadText(set.load) : ''} placeholder="—" className={`${input} w-28 ${set.error ? 'border-danger' : ''}`}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (set.original.load ? loadText(set.original.load) : '') || set.edited) onEdit(set.key, { load: v === (set.original.load ? loadText(set.original.load) : '') ? undefined : v }); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}</td>
          <td className={cell}>{set.removed ? set.reps ?? '—' : <input aria-label={`Reps, ${names.get(set.exerciseId)} set ${set.setNumber}`} key={`${set.key}:${set.reps}`} inputMode="decimal"
            defaultValue={set.reps ?? ''} placeholder="—" className={`${input} w-20 ${set.error ? 'border-danger' : ''}`}
            onBlur={(e) => { const v = e.target.value.trim(); const was = set.original.reps === null ? '' : String(set.original.reps); if (v !== was || set.edited) onEdit(set.key, { reps: v === was ? undefined : v }); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}</td>
          <td className={`${cell} whitespace-nowrap`}>
            {set.edited || set.error ? <IconButton label="Undo correction" title="Undo correction" size="sm" onClick={() => onEdit(set.key, { load: undefined, reps: undefined })}><UndoIcon /></IconButton> : null}
            {set.removed
              ? <Button variant="ghost" onClick={() => onEdit(set.key, { removed: undefined })}>Restore</Button>
              : <IconButton label="Remove set" title="Remove set" size="sm" tone="danger" onClick={() => onEdit(set.key, { removed: true })}><TrashIcon /></IconButton>}
          </td>
        </tr>)}</tbody>
      </table>
    </div>
    {session.sets.filter((set) => set.error && !set.removed).map((set) => <p key={set.key} role="alert" className="mt-1 text-sm text-danger">Set {set.setNumber} of {names.get(set.exerciseId)}: {set.error}</p>)}
  </details>;
}

function loadText(load: Load | null): string {
  if (!load) return '—';
  switch (load.mode) {
    case 'external': return `${load.value.min}${load.unit ? ` ${load.unit}` : ''}`;
    case 'assisted': return `Assisted ${load.value.min}${load.unit ? ` ${load.unit}` : ''}`;
    case 'bodyweight': return load.added ? `BW +${load.added.value} ${load.added.unit ?? ''}`.trim() : 'BW';
    case 'stack': return `Pin ${load.value.min}`;
    case 'band': return `Band: ${load.label}`;
    default: return '—';
  }
}

const PLACEMENTS: { value: ImportPlacement; title: string; description: (client: string) => string }[] = [
  { value: 'current', title: 'Current program', description: () => 'A draft that becomes the current program when you first publish it. The program that’s current now is archived then, and stays current until you publish.' },
  { value: 'another', title: 'Another program', description: () => 'A draft beside the current program, which stays current.' },
  { value: 'past', title: 'Past program', description: (client) => `Published and archived now, so ${client} can look back at it under Archived programs. Needs publishing rights and a complete program.` },
];

const PLACEMENT_SUMMARY: Record<ImportPlacement, (client: string) => string> = {
  current: (client) => `Only staff see the draft. When you first publish it, ${client} sees it as their current program, and the program that’s current now is archived.`,
  another: (client) => `Only staff see the draft. ${client}’s current program stays current.`,
  past: (client) => `${client} can see it under Archived programs straight away. Their current program stays current.`,
};

function RadioOption({ name, checked, onChange, title, description }: { name: string; checked: boolean; onChange: () => void; title: string; description: string }) {
  return <label className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 ${checked ? 'border-gold/50' : 'border-line hover:border-muted'}`}>
    <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 size-4 accent-gold" />
    <span><span className="block font-medium">{title}</span><span className="text-sm text-muted">{description}</span></span>
  </label>;
}

/** A Name label that doesn't match the client is only a warning; the file never picks the client. */
function NameCheck({ result, clientName }: { result: NormalizedImport; clientName: string }) {
  const label = result.sourceItems.find((i) => /^\s*name\s*:/i.test(i.raw.value ?? ''));
  const named = label?.raw.value?.replace(/^\s*name\s*:\s*/i, '').trim();
  if (!named) return null;
  const simple = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  if (simple(clientName).includes(simple(named)) || simple(named).includes(simple(clientName))) return null;
  return <Alert tone="note" title="Different name in the file">The file says “{named}”, and you’re importing for {clientName}. Check it’s the right file. The program goes to {clientName} either way.</Alert>;
}

function FileDetails({ batch, result }: { batch: ImportBatch; result: NormalizedImport }) {
  const doc = result.document;
  const rows: [string, string | null | undefined][] = [
    ['File', `${batch.file_name} (${Math.max(1, Math.round(batch.size_bytes / 1024))} KB)`],
    ['Title in the file', doc?.title],
    ['Created by', doc?.creator],
    ['Last edited by', doc?.lastModifiedBy],
    ['Last edited', doc?.modified ? formatDateTime(doc.modified) : null],
    ['Saved with', doc?.application],
  ];
  const s = summarize(result);
  return <Panel className="grid gap-3">
    <h2 className="text-lg font-semibold">File details</h2>
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
      {rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="break-words">{v}</dd></div>)}
    </dl>
    <p className="text-sm text-muted">Every filled cell or paragraph is accounted for: {s.mapped} used, {s.excluded} left out with a reason (branding, calculations, file details), {s.unresolved} waiting on a choice. Staff only.</p>
  </Panel>;
}

const ISSUE_TITLES: Record<IssueCode, string> = {
  RIR_DATE_CONVERTED: 'RIR read as a date',
  RANGE_UNRECOGNIZED: 'Value not recognised',
  LOAD_UNIT_UNKNOWN: 'Load without a unit',
  LOAD_ANNOTATION: 'Load with extra text',
  LOAD_UNRECOGNIZED: 'Load not recognised',
  BAND_LOAD: 'Band',
  EXERCISE_ALTERNATIVE: 'Alternative exercises',
  PER_SET_TARGETS_AMBIGUOUS: 'A value for each set',
  SET_COUNT_CONFLICT: 'Sets and reps disagree',
  HISTORY_DATE_REQUIRED: 'Past results without dates',
  HEADER_DATE_MISMATCH: 'Dates disagree',
  NUTRITION_TARGET_DATES: 'Nutrition target dates',
  LEGACY_CALCULATION_DISCREPANCY: 'Calculation differs',
  TIME_WITHOUT_DATE: 'Time without a date',
  UNRECOGNIZED_CONTENT: 'Content the template doesn’t have',
  UNSUPPORTED_LAYOUT: 'Not an MPS template',
  DUPLICATE_RESOURCE: 'Already in the app',
};

const ACTION_LABELS: Record<ImportAction, string> = {
  accept: 'Use the suggestion',
  separate: 'Keep as separate exercises',
  edit: 'Type the value',
  notes: 'Put in exercise notes',
  keep: 'Keep as read',
  exclude: 'Leave out',
};

/** The issue's cells as they sit in the file, with their neighbours; the cells in question are outlined in gold. */
function SourceExcerpt({ excerpt }: { excerpt: Excerpt }) {
  if (excerpt.kind === 'text') {
    return <figure className="grid gap-1 text-sm"><figcaption className="text-xs text-muted">{excerpt.label}</figcaption>
      <blockquote className="whitespace-pre-wrap break-words rounded-card border border-gold bg-gold/10 px-3 py-2">{excerpt.text || '(empty)'}</blockquote></figure>;
  }
  const sheet = excerpt.kind === 'sheet';
  const cell = 'max-w-56 truncate border-b border-r border-line px-2 py-1.5 text-left';
  return <figure className="grid min-w-0 gap-1">
    <figcaption className="text-xs text-muted">{sheet ? `Sheet “${excerpt.sheet}”` : `Table ${excerpt.table + 1}`}</figcaption>
    {/* The frame ends with the cells; a fade on the right says the sheet carries on. */}
    <div className="relative w-fit max-w-full">
    <div className="min-w-0 overflow-x-auto rounded-card border border-line">
      <table className="border-separate border-spacing-0 text-sm">
        {sheet ? <thead><tr>
          <th className="border-b border-r border-line bg-surface-raised px-2 py-1" aria-label="Row" />
          {excerpt.columns.map((col) => <th key={col} scope="col" className="min-w-16 border-b border-r border-line bg-surface-raised px-2 py-1 text-center text-xs font-normal text-muted last:border-r-0">{columnLetter(col)}</th>)}
        </tr></thead> : null}
        <tbody>
          {excerpt.rows.map(({ row, cells }) => <tr key={row}>
            <th scope="row" className="border-b border-r border-line bg-surface-raised px-2 py-1.5 text-right text-xs font-normal tabular-nums text-muted">{sheet ? row : row + 1}</th>
            {cells.map((c, k) => <td key={k} title={c.text || undefined}
              className={`${cell} last:border-r-0 ${c.highlighted ? 'bg-gold/10 font-medium text-text outline outline-2 -outline-offset-2 outline-gold' : 'text-muted'} ${c.formula ? 'italic' : ''}`}>
              {c.text}
            </td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
      {sheet && excerpt.moreRight ? <div aria-hidden className="pointer-events-none absolute inset-y-px right-px w-12 rounded-r-card bg-gradient-to-r from-transparent to-surface" /> : null}
    </div>
    {excerpt.more > 0 ? <p className="text-xs text-muted">and {excerpt.more} more row{excerpt.more === 1 ? '' : 's'} below</p> : null}
  </figure>;
}

function IssueList({ title, issues, items, onDecide, collapsed = false, actions }: {
  title: string; issues: ReviewedIssue[]; items: SourceItem[]; onDecide: (decision: ImportDecision | null, issueId: string) => void; collapsed?: boolean;
  /** Shown on the heading's line, such as Accept all suggestions. */
  actions?: ReactNode;
}) {
  if (!issues.length) return null;
  const list = <ul className="grid gap-3">{issues.map((i) => <li key={i.issue.id}><IssueCard reviewed={i} items={items} onDecide={onDecide} /></li>)}</ul>;
  return collapsed
    ? <details><DisclosureSummary className="cursor-pointer list-none text-lg font-semibold">{title} <span className="text-muted">({issues.length})</span></DisclosureSummary><div className="mt-3">{list}</div></details>
    : <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{title} <span className="text-muted">({issues.length})</span></h2>{actions}</div>
      {list}
    </section>;
}

function IssueCard({ reviewed, items, onDecide }: { reviewed: ReviewedIssue; items: SourceItem[]; onDecide: (decision: ImportDecision | null, issueId: string) => void }) {
  const { issue, state, actions, decision, error, outcome } = reviewed;
  const [choosing, setChoosing] = useState<ImportAction | null>(null);
  const [text, setText] = useState(decision?.text ?? '');
  const [reason, setReason] = useState(decision?.reason ?? 'Not needed in the app');
  const excerpts = useMemo(() => buildExcerpts(items, issue.sourceItemIds), [items, issue.sourceItemIds]);
  const decided = state === 'resolved' && !!decision;
  const choose = (action: ImportAction) => {
    if (action === 'edit' || action === 'exclude') { setChoosing(action); return; }
    onDecide({ issueId: issue.id, action }, issue.id);
  };
  return <Card padding="md" className="grid gap-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="font-medium">{ISSUE_TITLES[issue.code]}</p>
        <p className="mt-1 break-words text-sm">{issue.message}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {state === 'open' ? <Badge tone="gold">Needs a choice</Badge> : state === 'resolved' ? <Badge tone="success">Done</Badge> : state === 'note' ? <Badge>Note</Badge> : <Badge tone="raised">Set aside</Badge>}
        {/* A decided item keeps its choices in a menu, with Undo one click away. */}
        {decided ? <>
          <IconButton label="Undo choice" title="Undo choice" size="sm" onClick={() => { onDecide(null, issue.id); setChoosing(null); }}><UndoIcon /></IconButton>
          <ActionsMenu label="Change choice" size="sm">
            {actions.map((action) => <ActionItem key={action} onClick={() => choose(action)}>
              <span aria-hidden className="inline-grid size-4 place-items-center">{decision?.action === action ? '✓' : ''}</span>{ACTION_LABELS[action]}
            </ActionItem>)}
          </ActionsMenu>
        </> : null}
      </div>
    </div>
    {excerpts.length ? <div className="grid gap-2">{excerpts.map((excerpt, k) => <SourceExcerpt key={k} excerpt={excerpt} />)}</div> : null}
    {issue.proposal && actions.includes('accept') ? <p className="text-sm"><span className="text-muted">Suggestion:</span> {issue.proposal}</p> : null}
    {outcome ? <p className="text-sm text-muted">{outcome}</p> : null}
    {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    {state !== 'not_needed' && actions.length ? <div className="grid gap-2">
      {!decided ? <div className="flex flex-wrap gap-2">
        {/* The suggested choice (listed first) is gold; leaving something out never is. */}
        {actions.map((action, k) => <Button key={action} variant={k === 0 && action !== 'exclude' ? 'primary' : 'secondary'} onClick={() => choose(action)}>{ACTION_LABELS[action]}</Button>)}
        {decision ? <Button variant="ghost" onClick={() => { onDecide(null, issue.id); setChoosing(null); }}>Undo choice</Button> : null}
      </div> : null}
      {choosing === 'edit' ? <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); onDecide({ issueId: issue.id, action: 'edit', text }, issue.id); setChoosing(null); }}>
        <TextField label={`Value for ${issue.target?.column === 'effort' ? 'reps or time' : issue.target?.column ?? 'this field'}`} value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} className="min-w-0 flex-1 basis-48"
          hint="Typed as in the Spreadsheet, for example 1-2, 10 / 8 / 6 or 40 lb." />
        <Button type="submit" disabled={!text.trim()}>Apply</Button>
      </form> : null}
      {choosing === 'exclude' ? <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); onDecide({ issueId: issue.id, action: 'exclude', reason }, issue.id); setChoosing(null); }}>
        <TextField label="Why it’s left out" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} className="min-w-0 flex-1 basis-48" />
        <Button type="submit" disabled={!reason.trim()}>Leave out</Button>
      </form> : null}
    </div> : null}
  </Card>;
}
