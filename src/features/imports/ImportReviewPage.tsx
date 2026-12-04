import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { ConfirmDialog } from '@/components/Dialog';
import { UndoIcon } from '@/components/icons';
import { EditableText } from '@/components/EditableText';
import { IconButton, SegmentedControl, Tabs } from '@/components/controls';
import { LoadingRegion, SkeletonHeader, SkeletonRows } from '@/components/Skeleton';
import { Alert, Badge, Button, Card, PageHeader, Panel, TextField } from '@/components/ui';
import { NormalizedImport, summarize, type IssueCode, type SourceItem } from '@/domain/imports/contract';
import { buildExcerpts, columnLetter, type Excerpt } from '@/domain/imports/excerpt';
import { draftForSave, reviewForCommit, reviewImport, type ImportAction, type ImportDecision, type ImportReview, type ReviewedIssue } from '@/domain/imports/review';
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
  const [review, setReview] = useState<ImportReview>(batch.review);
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
  const counts = summarize(result);
  const draft = draftForSave(reviewed);
  const titleMissing = !review.title.trim();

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
          <label className="flex items-start gap-3 rounded-card border border-gold/50 p-3">
            <input type="radio" checked readOnly className="mt-1 size-4 accent-gold" />
            <span><span className="block font-medium">Program only</span><span className="text-sm text-muted">Weeks, days, exercises and their targets, notes and resources. Saved as a draft.</span></span>
          </label>
          {reviewed.leftOut.sets > 0 ? <p className="text-sm text-muted">The file also holds past results: {reviewed.leftOut.sets} logged set{reviewed.leftOut.sets === 1 ? '' : 's'} on {reviewed.leftOut.sessions} day{reviewed.leftOut.sessions === 1 ? '' : 's'}. Importing past results comes in a later step, so they’re left out for now.</p> : null}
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
        {reviewed.open === 0 ? <Alert tone="success" title="Nothing left to decide">Everything that needs a choice has one.</Alert> : null}
        <IssueList title="Needs a choice" issues={reviewed.issues.filter((i) => i.state === 'open')} items={result.sourceItems} onDecide={decide} />
        <IssueList title="Decided" issues={reviewed.issues.filter((i) => i.state === 'resolved')} items={result.sourceItems} onDecide={decide} />
        <IssueList title="For your information" issues={reviewed.issues.filter((i) => i.state === 'note')} items={result.sourceItems} onDecide={decide} />
        <IssueList title="Set aside" issues={reviewed.issues.filter((i) => i.state === 'not_needed')} items={result.sourceItems} onDecide={decide} collapsed />
        <div><Button onClick={() => setStep('save')}>Next: Save</Button></div>
      </> : null}

      {step === 'save' ? <Panel className="grid gap-4">
        <h2 className="text-lg font-semibold">Save as a draft</h2>
        <TextField label={batch.service === 'mesocycle' ? 'Program Style' : 'Title'} required maxLength={160} value={review.title}
          onChange={(event) => setReview((r) => ({ ...r, title: event.target.value }))} error={titleMissing ? 'Give the program a name.' : undefined} />
        <ul className="list-inside list-disc text-sm">
          <li>A new draft program for {clientName}, on their {batch.service === 'mesocycle' ? 'mesocycle' : 'personal training'} service, with {counts.weeks} week{counts.weeks === 1 ? '' : 's'}, {counts.days} day{counts.days === 1 ? '' : 's'} and {reviewed.program ? reviewed.program.weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.sections.reduce((k, s) => k + s.exercises.length, 0), 0), 0) + reviewed.program.sharedSections.reduce((n, s) => n + s.exercises.length, 0) : 0} exercises.</li>
          <li>{review.decisions.length} choice{review.decisions.length === 1 ? '' : 's'} made in Resolve. Loads without a unit use {review.loadUnit}.</li>
          {reviewed.leftOut.sets ? <li>Past results aren’t imported: {reviewed.leftOut.sets} logged set{reviewed.leftOut.sets === 1 ? '' : 's'}.</li> : null}
          <li>Only staff see the draft. {clientName} sees the program once you publish it. Your current programs don’t change.</li>
          <li>Set counts, muscles and anything left empty can be filled in the editor before publishing.</li>
        </ul>
        {reviewed.open ? <Alert tone="note">{reviewed.open} item{reviewed.open === 1 ? '' : 's'} in Resolve still need{reviewed.open === 1 ? 's' : ''} a choice.</Alert> : null}
        <Alert visible={!!commit.error} title="Program not saved">{importErrorMessage(commit.error)}</Alert>
        <div className="flex flex-wrap gap-2">
          <Button busy={commit.isPending} disabled={!draft || titleMissing || commit.isPending || saveState === 'error'} onClick={() => {
            const final = reviewForCommit(review, reviewed);
            commit.mutate({ key: key.current, review: final, draft: draft! }, {
              onSuccess: (programId) => navigate(`/coach/clients/${batch.client_id}/programs/${programId}`, { state: { importedFrom: batch.file_name } }),
            });
          }}>Save as draft</Button>
          {reviewed.open ? <Button variant="secondary" onClick={() => setStep('resolve')}>Go to Resolve</Button> : null}
        </div>
      </Panel> : null}
    </div>
    {cancelling ? <ConfirmDialog title="Cancel this import?" tone="danger" confirmLabel="Cancel import" cancelLabel="Keep reviewing" pending={cancel.isPending}
      description="Your choices are discarded and nothing is saved. You can import the file again later."
      onClose={() => { if (!cancel.isPending) setCancelling(false); }}
      onConfirm={() => cancel.mutate(undefined, { onSuccess: () => navigate(`/coach/clients/${batch.client_id}`) })}>
      <Alert visible={!!cancel.error} title="Not cancelled">{importErrorMessage(cancel.error)}</Alert>
    </ConfirmDialog> : null}
  </div>;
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

function IssueList({ title, issues, items, onDecide, collapsed = false }: {
  title: string; issues: ReviewedIssue[]; items: SourceItem[]; onDecide: (decision: ImportDecision | null, issueId: string) => void; collapsed?: boolean;
}) {
  if (!issues.length) return null;
  const list = <ul className="grid gap-3">{issues.map((i) => <li key={i.issue.id}><IssueCard reviewed={i} items={items} onDecide={onDecide} /></li>)}</ul>;
  return collapsed
    ? <details className="grid gap-3"><summary className="cursor-pointer font-medium">{title} ({issues.length})</summary><div className="mt-3">{list}</div></details>
    : <section className="grid gap-3"><h2 className="text-lg font-semibold">{title} <span className="text-muted">({issues.length})</span></h2>{list}</section>;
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
        {actions.map((action) => <Button key={action} variant={decision?.action === action ? 'primary' : 'secondary'} onClick={() => choose(action)}>{ACTION_LABELS[action]}</Button>)}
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
