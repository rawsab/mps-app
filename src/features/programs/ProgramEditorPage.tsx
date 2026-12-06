import { useEffect, useState, type ReactNode } from 'react';
import { Link, useBlocker, useLocation, useParams, useSearchParams } from 'react-router';
import { DismissibleNotice } from '@/components/DismissibleNotice';
import { DraftSaveIndicator as SaveIndicator } from '@/components/DraftSaveIndicator';
import { ArrowUpRightIcon, CautionIcon, CopyIcon, DayIcon, DownloadIcon, FileIcon, TemplatesIcon, LogIcon, ProgramIcon, SectionIcon, SpreadsheetIcon, UserIcon } from '@/components/icons';
import { ClientProgramPreview } from '@/features/training/TrainingPages';
import { scrollBehavior } from './useWeekMotion';
import { Dialog, DialogBody } from '@/components/Dialog';
import { IconButton, Tabs } from '@/components/controls';
import { Alert, Badge, Breadcrumb, Button, ButtonLink, EmptyState, PageHeader, Panel, SectionTitle } from '@/components/ui';
import { clientCrumbs } from '@/features/clients/crumbs';
import { EditableText } from '@/components/EditableText';
import { DuplicateProgramDialog } from './DuplicateProgramDialog';
import { usePendingImportHistory } from '@/features/imports/api';
import { downloadClientCopy, downloadProgram } from './download';
import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { LoadingRegion, SkeletonText, SkeletonHeader, SkeletonTable } from '@/components/Skeleton';
import { gridRows } from '@/domain/programs/grid';
import { validateForPublish, type ProgramDraft } from '@/domain/programs/contract';
import { dayHeading, weekTitle } from '@/domain/programs/labels';
import type { CommitSession } from '@/domain/imports/review';
import { formatDate } from '@/lib/format';
import { SERVICE_SHORT_LABELS } from '@/lib/services';
import { friendlyError } from '@/features/clients/api';
import { useQueryClient } from '@tanstack/react-query';
import { sameProgram } from '@/domain/programs/compare';
import { usePublishedProgram } from '@/features/training/api';
import { programErrorMessage, useProgram } from './api';
import { useCreateTemplate } from '@/features/templates/api';
import { GridView } from './GridView';
import { publishDestination, rejectedDestination } from './programNavigation';
import { ProgramDetailsFields, ProgramView } from './ProgramView';
import { SessionView } from './SessionView';
import { useProgramZoom, ZoomControl } from './ProgramZoom';
import { DraftEditorContext, useDraftEditor, type DraftEditor } from './useDraftEditor';

type View = 'program' | 'grid' | 'session' | 'preview';

export function ProgramEditorPage() {
  const { clientId, programId } = useParams();
  const program = useProgram(programId);

  if (program.isPending) return <EditorSkeleton label="Loading program" />;
  if (program.error) return <Alert title="Could not load program">{friendlyError(program.error)}</Alert>;
  if (!program.data || program.data.client_id !== clientId) {
    return (
      <EmptyState title="Program not found" action={<BackLink to={`/coach/clients/${clientId}`} label="Back to client" />}>
        The program does not exist or its client is not assigned to you.
      </EmptyState>
    );
  }
  // Keyed so opening another program (e.g. a new copy) starts a fresh editor.
  return <Editor key={program.data.id} program={program.data} clientName={program.data.clients?.full_name ?? 'Client'} />;
}

/** The editor's back link, header and spreadsheet while the program or its draft loads. */
export function EditorSkeleton({ label, back }: { label: string; back?: ReactNode }) {
  return (
    <div className="grid gap-5">
      {back ? <div>{back}</div> : null}
      <LoadingRegion label={label} className="grid gap-5">
        {back ? null : <SkeletonText width="w-28" />}
        <SkeletonHeader titleWidth="w-64" subtitle action />
        <SkeletonTable rows={8} />
      </LoadingRegion>
    </div>
  );
}

function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-text">
      <span aria-hidden className="arrow-back">←</span>
      <span>{label}</span>
    </Link>
  );
}

function Editor({ program, clientName }: { program: NonNullable<ReturnType<typeof useProgram>['data']>; clientName: string }) {
  const editor = useDraftEditor({ id: program.id, service: program.service });
  const [params, setParams] = useSearchParams();
  // Spreadsheet is the default; List View, Session and Client preview are opt-in via ?view=.
  const requested = params.get('view');
  const view: View = requested === 'program' || requested === 'session' || requested === 'preview' ? requested : 'grid';
  const { state } = editor;
  const [reviewing, setReviewing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const saveTemplate = useCreateTemplate();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [sessionWindow, setSessionWindow] = useState(false);
  const zoom = useProgramZoom();
  const queryClient = useQueryClient();
  // What the client sees now, so Publish waits for a real change (undoing every edit counts as none).
  const published = usePublishedProgram(program.current_revision_id ? program.id : undefined);
  const focusKey = params.get('focus');
  const hasDraft = state.draft !== null;
  useEffect(() => {
    if (state.publishProblems?.length) setReviewing(true);
  }, [state.publishProblems]);
  useEffect(() => {
    if (view !== 'program' || !focusKey || !state.draft || reviewing) return;
    const frame = requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`[data-edit-key="${CSS.escape(focusKey)}"]`);
      if (field) {
        for (let ancestor = field.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
        }
        field.focus({ preventScroll: true });
        field.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusKey, view, hasDraft, reviewing]);

  // Leaving with unsaved or refused edits asks first, in-app and on reload/close.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => editor.hasUnsavedWork && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!editor.hasUnsavedWork) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editor.hasUnsavedWork]);

  const crumbs = clientCrumbs(program.client_id, clientName);
  const untitled = program.service === 'mesocycle' ? 'Untitled program style' : 'Untitled program';
  const back = <Breadcrumb trail={crumbs} className="" />;
  if (state.saveState === 'loading') return <EditorSkeleton label="Loading draft" back={back} />;
  if (!state.draft) {
    return (
      <div className="grid gap-5">
        <div>{back}</div>
        <Alert title="Could not load the draft">{state.error}</Alert>
      </div>
    );
  }

  const problems = state.publishProblems ?? validateForPublish(state.draft);
  const rejectedCount = Object.keys(state.rejected).length;
  const reviewProblems = [...problems, ...Object.entries(state.rejected).map(([key, edit]) => ({ path: `rejected:${key}`, message: edit.message }))];
  const archived = program.archived_at !== null;
  // Never published: anything saved or typed is new. Published: only a draft that differs from it.
  // If the published version can't be loaded, Publish stays available rather than stuck.
  const unchanged = program.current_revision_id
    ? !published.error && (!published.data || sameProgram(state.draft, published.data.document))
    : state.lockVersion === null && state.saveState === 'saved';
  const publish = async () => {
    await editor.publish();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['programs', program.id] }),
      queryClient.invalidateQueries({ queryKey: ['training', 'programs', program.id] }),
      // Imported workouts are released by the first publish (decision 0084).
      queryClient.invalidateQueries({ queryKey: ['imports', 'pending', program.id] }),
    ]);
  };
  const programStatus =
    state.baseStatus === 'draft'
      ? 'Draft · staff only'
      : state.baseStatus === 'published'
        ? 'Live'
        : 'New program';

  return (
    <DraftEditorContext.Provider value={editor}>
      <div className="grid gap-5" onKeyDown={(e) => {
        if (archived || state.publishing || !(e.ctrlKey || e.metaKey) || e.altKey) return;
        const target = e.target as HTMLElement;
        if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
        const key = e.key.toLowerCase();
        if (key === 'z' || (key === 'y' && e.ctrlKey)) {
          e.preventDefault();
          if (e.shiftKey || key === 'y') editor.redo();
          else editor.undo();
        }
      }}>
        {/* The last step follows the title as it's renamed. */}
        <Breadcrumb trail={crumbs} current={state.draft.title.trim() || untitled} className="" />
        <PageHeader
          title={<EditableText value={state.draft.title.trim() || untitled}
            initial={state.draft.title} label="program name" disabled={archived || state.publishing}
            onSave={(title) => editor.dispatch([{ type: 'updateProgram', patch: { title } }])} />}
          subtitle={
            <span className="flex flex-col gap-2">
              {program.service === 'mesocycle' ? <span className="break-words text-base">{state.draft.programTheme?.trim() || 'Program Theme'}</span> : null}
              <span className="inline-flex flex-wrap items-center gap-2">
              <Badge>{SERVICE_SHORT_LABELS[program.service]}</Badge>
              <span>{programStatus}</span>
              </span>
            </span>
          }
          actions={program.service === 'mesocycle' && program.current_revision_id ? (
            // Logs belong to the published program, so the link appears once something is published.
            <ButtonLink to={`/coach/clients/${program.client_id}/programs/${program.id}/log`}><LogIcon /> Client log</ButtonLink>
          ) : undefined}
        />
        <Panel padding="sm" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-sm:gap-y-1">
            <div className="flex flex-wrap items-center gap-3 max-sm:gap-x-1">
              <div className="flex gap-1" role="group" aria-label="Edit history">
                <Button variant="ghost" disabled={archived || state.publishing || !editor.canUndo} title="Undo (Ctrl/Cmd+Z)"
                  onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.currentTarget.focus(); editor.undo(); }}>
                  <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12" /></svg><span className="max-sm:sr-only"> Undo</span>
                </Button>
                <Button variant="ghost" disabled={archived || state.publishing || !editor.canRedo} title="Redo (Ctrl/Cmd+Shift+Z)"
                  onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.currentTarget.focus(); editor.redo(); }}>
                  <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m16 4 5 5-5 5M21 9H10a6 6 0 0 0 0 12" /></svg><span className="max-sm:sr-only"> Redo</span>
                </Button>
              </div>
              <SaveIndicator state={state.saveState} onRetry={() => void editor.save()} />
            </div>
            <div className="flex flex-wrap items-center gap-2 max-sm:contents">
              {/* Downloads what's on screen, unsaved edits included. */}
              <div className="max-sm:order-1 max-sm:ml-auto"><ActionsMenu label="More actions">
                {/* The copy is made from what's saved, so unsaved edits must land first. */}
                <ActionItem className="whitespace-nowrap" disabled={editor.hasUnsavedWork || state.publishing} onClick={() => setDuplicating(true)}><CopyIcon /> Duplicate…</ActionItem>
                {/* Saves what's on screen as a client-free template (decision 0104). */}
                <ActionItem className="whitespace-nowrap" disabled={saveTemplate.isPending || state.publishing} onClick={() => saveTemplate.mutate({ draft: state.draft!, title: state.draft!.title })}><TemplatesIcon /> Save as template</ActionItem>
                <div role="separator" className="mx-2 my-1 h-px bg-line/60" />
                <ActionItem className="whitespace-nowrap" onClick={() => { setDownloadError(null); downloadClientCopy(state.draft!, clientName).catch((error: unknown) => setDownloadError(error instanceof Error ? error.message : 'The file could not be made.')); }}><DownloadIcon /> {state.draft!.service === 'mesocycle' ? 'Download client copy (.xlsx)' : 'Download client copy (.docx)'}</ActionItem>
                <ActionItem className="whitespace-nowrap" onClick={() => downloadProgram(state.draft!, clientName, 'xlsx')}><SpreadsheetIcon /> Download backup spreadsheet (.xlsx)</ActionItem>
                <ActionItem className="whitespace-nowrap" onClick={() => downloadProgram(state.draft!, clientName, 'json')}><FileIcon /> Download program file (.json)</ActionItem>
              </ActionsMenu></div>
              <Button variant="ghost" className={reviewProblems.length > 0 ? 'max-sm:order-2' : 'max-sm:hidden'} onClick={() => setReviewing(true)}>{reviewProblems.length > 0 ? <CautionIcon /> : null}{reviewProblems.length > 0 ? `${reviewProblems.length} publish ${reviewProblems.length === 1 ? 'issue' : 'issues'}` : 'Ready to publish'}</Button>
              <Button className="max-sm:order-3 max-sm:basis-full" onClick={() => { if (reviewProblems.length > 0) setReviewing(true); else void publish(); }} busy={state.publishing}
                disabled={archived || state.saveState === 'conflict' || (unchanged && !state.publishing)}
                title={unchanged && !archived ? (program.current_revision_id ? 'No changes since the last publish' : 'Make a change to publish') : undefined}>
                Publish
              </Button>
            </div>
        </Panel>

        <Banners programId={program.id} editor={editor} archived={archived} rejectedCount={rejectedCount} />
        <Alert visible={saveTemplate.isSuccess} tone="success" title="Saved as a template">
          This program is now in <Link to={`/coach/templates/${saveTemplate.data}`} className="link">Templates</Link>. Changes you make here from now on do not change it.
        </Alert>
        <Alert visible={!!saveTemplate.error} title="Template not saved">{programErrorMessage(saveTemplate.error)}</Alert>

        <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
        <Tabs label="Editor view" idPrefix="editor-tab" panelId="editor-panel" value={view}
          options={[{ value: 'grid', label: 'Spreadsheet', icon: <SpreadsheetIcon /> }, { value: 'program', label: 'List View', icon: <SectionIcon /> },
            { value: 'session', label: 'Session', icon: <DayIcon /> }, { value: 'preview', label: 'Client preview', icon: <UserIcon /> }]}
          onChange={(next) => setParams((previous) => {
            const params = new URLSearchParams(previous);
            params.set('view', next);
            params.delete('focus');
            return params;
          }, { replace: true })} />
          {view === 'grid' || view === 'session' ? <ZoomControl zoom={zoom.zoom} onChange={zoom.setZoom} /> : null}
        </div>

        <div id="editor-panel" role="tabpanel" aria-labelledby={`editor-tab-${view}`} className="min-w-0" tabIndex={0}>
          {view === 'preview' ? <ClientProgramPreview program={state.draft} service={program.service} clientName={clientName}
            onSaveDayNotes={(dayId, notes) => editor.dispatch([{ type: 'updateDay', id: dayId, patch: { notes } }])?.message ?? null} />
            : view === 'program' ? <ProgramView readOnly={archived} /> : view === 'session' ? <div className="grid max-w-2xl gap-3" style={zoom.style}>
            <Alert visible={!!downloadError} title="Client copy not downloaded">{downloadError}</Alert>
            {sessionWindow ? <Alert tone="info" title="Session is open in its own window">Edit in one window at a time. Changes made there show here after you reload this page.</Alert> : null}
            <SessionView readOnly={archived} header={
              <IconButton label="Open in its own window" title="Open in its own window, to put beside a video call" onClick={() => {
                const url = `/coach/clients/${program.client_id}/programs/${program.id}/session${params.get('day') ? `?day=${params.get('day')}` : ''}`;
                if (window.open(url, `mps-session-${program.id}`, 'popup,width=520,height=900')) setSessionWindow(true);
              }}><ArrowUpRightIcon /></IconButton>
            } />
          </div> : <>
            {/* Same fields as List View's Program details panel, so either view can edit them. */}
            <Panel className="mb-5">
              <section aria-labelledby="grid-program-details" className="min-w-0">
                <h2 id="grid-program-details" className="mb-3 flex items-center gap-2 text-xl font-semibold"><SectionTitle icon={<ProgramIcon />}>Program details</SectionTitle></h2>
                <fieldset disabled={archived} className="min-w-0"><ProgramDetailsFields /></fieldset>
              </section>
            </Panel>
            <div style={zoom.style}><GridView readOnly={archived} /></div>
          </>}
        </div>

        {duplicating ? <DuplicateProgramDialog clientId={program.client_id} programId={program.id} service={program.service} onClose={() => setDuplicating(false)}
          title={state.draft.title.trim() || 'Untitled program'} canReplace={!archived && program.current_revision_id !== null} /> : null}
        {reviewing ? <Dialog title="Publish readiness" onClose={() => setReviewing(false)} footer={<Button variant="secondary" onClick={() => setReviewing(false)}>Close review</Button>}>
          <ReadinessPanel problems={reviewProblems} fromServer={state.publishProblems !== null} onNavigate={(path) => {
            const problem = reviewProblems.find((problem) => problem.path === path);
            const destination = path.startsWith('rejected:')
              ? rejectedDestination(state.draft!, path.slice('rejected:'.length))
              : publishDestination(state.draft!, path, problem?.message.endsWith(': no target') ? 'effort' : 'sets');
            setParams((previous) => {
              const next = new URLSearchParams(previous);
              const hasGridTarget = gridRows(state.draft!).some((row) => row.dayId === destination.item || (destination.item === 'shared' && !row.dayId));
              next.set('view', view === 'grid' && hasGridTarget ? 'grid' : 'program');
              next.set('item', destination.item);
              if (destination.field) next.set('focus', destination.field);
              else next.delete('focus');
              return next;
            }, { replace: true });
            setReviewing(false);
          }} />
        </Dialog> : null}
      </div>

      {blocker.state === 'blocked' ? (
        <Dialog
          title="Leave with unsaved edits?"
          description={
            state.saveState === 'conflict'
              ? 'Someone else changed this draft and yours is not saved. Leaving keeps a copy on this device only.'
              : 'Some edits are not saved yet. A copy stays on this device and is offered when you come back.'
          }
          onClose={() => blocker.reset()}
          footer={
            <>
              <Button variant="secondary" onClick={() => blocker.reset()}>
                Stay
              </Button>
              <Button variant="danger" onClick={() => blocker.proceed()}>
                Leave
              </Button>
            </>
          }
        >
          {rejectedCount > 0 ? (
            <p className="px-4 py-3 text-sm text-muted sm:px-5">
              {rejectedCount} {rejectedCount === 1 ? 'field has' : 'fields have'} text that was not accepted and will be lost.
            </p>
          ) : (
            <span />
          )}
        </Dialog>
      ) : null}
    </DraftEditorContext.Provider>
  );
}

export function Banners({ programId, editor, archived, rejectedCount }: { programId: string; editor: DraftEditor; archived: boolean; rejectedCount: number }) {
  const { state } = editor;
  const pending = usePendingImportHistory(programId).data;
  const [showingPending, setShowingPending] = useState(false);
  // Set by Save as draft on an import's review page (decision 0083).
  const imported = useLocation().state as { importedFrom?: string; past?: boolean } | null;
  const importedFrom = imported?.importedFrom;
  return (
    <>
      <Alert visible={!!pending} tone="info" title="Past workouts waiting">{pending ? <>{`${pending.workouts} imported workout${pending.workouts === 1 ? '' : 's'} with ${pending.sets} logged set${pending.sets === 1 ? '' : 's'} go into the client’s log when you first publish this program. `}<button type="button" className="link" onClick={() => setShowingPending(true)}>Show them</button></> : null}</Alert>
      {showingPending && pending && state.draft ? <PendingWorkoutsDialog sessions={pending.sessions} draft={state.draft} onClose={() => setShowingPending(false)} /> : null}
      <Alert visible={!!importedFrom} tone="success" title={`Imported from ${importedFrom}`}>{imported?.past ? 'Saved as a past program: published and archived, with its workouts in the client’s log.' : 'This is a new draft. Fill in set counts, muscles and anything left empty, then publish when it’s ready.'}</Alert>
      <Alert visible={!!archived} tone="info" title="Archived">This program is archived. Its history is kept, and it can no longer be edited or published.</Alert>
      <Alert visible={!!state.recovery} tone="info" title="Unsaved edits found on this device">
        <p>From {state.recovery ? formatDate(state.recovery.at) : ''}. They were never saved to the server.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button className="min-h-10" onClick={() => void editor.restoreRecovery()}>
            Restore them
          </Button>
          <Button className="min-h-10" variant="secondary" onClick={editor.discardRecovery}>
            Discard
          </Button>
        </div>
      </Alert>
      <Alert visible={state.saveState === 'conflict'} title="This draft changed somewhere else">
        <p>
          Another editor changed or published this program after you opened it. Nothing was overwritten, and your
          edits are still here.
        </p>
        {state.error ? <p className="mt-1">{state.error}</p> : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button className="min-h-10" onClick={() => void editor.resolveConflict('rebase')}>
            Apply my edits to the latest
          </Button>
          <Button className="min-h-10" variant="secondary" onClick={() => void editor.resolveConflict('overwrite')}>
            Replace theirs with mine
          </Button>
          <Button className="min-h-10" variant="danger" onClick={() => void editor.resolveConflict('discard')}>
            Discard mine
          </Button>
        </div>
      </Alert>
      <Alert visible={state.saveState === 'error' && !!state.error} title="Not saved">
        {state.error}{' '}
        <button type="button" className="link font-medium" onClick={() => void editor.save()}>
          Retry now
        </button>
      </Alert>
      <Alert visible={!!(state.saveState !== 'error' && state.saveState !== 'conflict' && state.error)} title="Not published">{state.error}</Alert>
      <DismissibleNotice message={state.publishedNotice} className="[--notice-gap:1.25rem]" />
      <Alert visible={rejectedCount > 0} tone="info">
        {rejectedCount} {rejectedCount === 1 ? 'edit was' : 'edits were'} not accepted and {rejectedCount === 1 ? 'is' : 'are'} marked in red. Fix or press Escape in the field to
        discard.
      </Alert>
    </>
  );
}

function ReadinessPanel({ problems, fromServer, onNavigate }: { problems: { path: string; message: string }[]; fromServer: boolean; onNavigate: (path: string) => void }) {
  return (
    <section aria-labelledby="readiness" className="px-4 pb-4 pt-2 sm:px-5">
      <h2 id="readiness" className="text-base font-semibold">
        Ready to publish?
      </h2>
      {problems.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Yes. Publishing makes this draft the client’s current program. Their completed workout history is preserved.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">{fromServer ? 'The server refused to publish:' : 'Not yet. Fix these first:'}</p>
          <ul className="mt-2 grid gap-0.5 text-sm">
            {problems.map((p, i) => (
              <li key={`${p.path}-${i}`}>
                <button type="button" onClick={() => onNavigate(p.path)} className="flex min-h-10 w-full items-center justify-between gap-3 rounded-card px-2 py-1.5 text-left hover:bg-surface-raised">
                  <CautionIcon /><span className="flex-1">{p.message}</span><span aria-hidden className="text-gold-fg">→</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * Session view on its own, for a small window beside a video call (decision 0072): no sidebar, just
 * the day, undo, the save state and the banners that matter while editing. Same draft and save path.
 */
export function SessionWindowPage() {
  const { clientId, programId } = useParams();
  const program = useProgram(programId);
  if (program.isPending) return <div className="p-3"><EditorSkeleton label="Loading program" /></div>;
  if (program.error) return <div className="p-3"><Alert title="Could not load program">{friendlyError(program.error)}</Alert></div>;
  if (!program.data || program.data.client_id !== clientId) {
    return <div className="p-3"><EmptyState title="Program not found">The program does not exist or its client is not assigned to you.</EmptyState></div>;
  }
  return <SessionWindow key={program.data.id} program={program.data} clientName={program.data.clients?.full_name ?? 'Client'} />;
}

function SessionWindow({ program, clientName }: { program: NonNullable<ReturnType<typeof useProgram>['data']>; clientName: string }) {
  const editor = useDraftEditor({ id: program.id, service: program.service });
  const { state } = editor;
  const zoom = useProgramZoom();
  useEffect(() => {
    document.title = `${clientName} · Session`;
  }, [clientName]);
  useEffect(() => {
    if (!editor.hasUnsavedWork) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editor.hasUnsavedWork]);

  if (state.saveState === 'loading') return <div className="p-3"><EditorSkeleton label="Loading draft" /></div>;
  if (!state.draft) return <div className="p-3"><Alert title="Could not load the draft">{state.error}</Alert></div>;
  const archived = program.archived_at !== null;
  return (
    <DraftEditorContext.Provider value={editor}>
      <div className="grid gap-3 p-3" onKeyDown={(e) => {
        if (archived || !(e.ctrlKey || e.metaKey) || e.altKey) return;
        if ((e.target as HTMLElement).closest('input, textarea, select')) return;
        const key = e.key.toLowerCase();
        if (key === 'z' || (key === 'y' && e.ctrlKey)) {
          e.preventDefault();
          if (e.shiftKey || key === 'y') editor.redo();
          else editor.undo();
        }
      }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 truncate text-sm"><span className="font-semibold">{clientName}</span><span className="text-muted"> · {state.draft.title.trim() || 'Untitled program'}</span></p>
          <div className="flex items-center gap-1">
            <Button variant="ghost" disabled={archived || !editor.canUndo} title="Undo (Ctrl/Cmd+Z)" onClick={() => editor.undo()}>Undo</Button>
            <Button variant="ghost" disabled={archived || !editor.canRedo} title="Redo (Ctrl/Cmd+Shift+Z)" onClick={() => editor.redo()}>Redo</Button>
            <SaveIndicator state={state.saveState} onRetry={() => void editor.save()} />
            <ZoomControl zoom={zoom.zoom} onChange={zoom.setZoom} />
          </div>
        </div>
        <Banners programId={program.id} editor={editor} archived={archived} rejectedCount={Object.keys(state.rejected).length} />
        <div style={zoom.style}><SessionView readOnly={archived} /></div>
      </div>
    </DraftEditorContext.Provider>
  );
}

/** Imported workouts waiting for the first publish, read-only (decision 0084). Fixes happen in the import review, or in the log once published. */
function PendingWorkoutsDialog({ sessions, draft, onClose }: { sessions: CommitSession[]; draft: ProgramDraft; onClose: () => void }) {
  const days = new Map(draft.weeks.flatMap((w, wi) => w.days.map((d, di) => [d.id, `${weekTitle(draft, w, wi)} · ${dayHeading(d, di)}`] as const)));
  const names = new Map([...draft.sharedSections, ...draft.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))].flatMap((s) => s.exercises.map((e) => [e.id, e.name] as const)));
  const load = (s: CommitSession['sets'][number]) => s.loadMode === 'stack' ? `Pin ${s.loadValue}` : s.loadMode === 'bodyweight' ? (s.loadValue === null ? 'BW' : `BW +${s.loadValue} ${s.loadUnit}`)
    : s.loadValue === null ? '—' : `${s.loadMode === 'assisted' ? 'Assisted ' : ''}${s.loadValue} ${s.loadUnit ?? ''}`.trim();
  return <Dialog title="Past workouts waiting" wide onClose={onClose} description="From the import. They go into the client’s log when you first publish. After that, correct any set in the program’s log."
    footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
    <DialogBody className="grid gap-5 text-sm">
      {sessions.map((s, k) => <section key={k} className="grid gap-2">
        <h3 className="font-medium">{days.get(s.dayId) ?? 'A removed day'} <span className="font-normal text-muted">· {formatDate(s.performedOn)}</span></h3>
        <div className="w-fit max-w-full overflow-x-auto rounded-card border border-line">
          <table className="border-separate border-spacing-0">
            <thead><tr>{['Exercise', 'Set', 'Load', 'Reps'].map((h) => <th key={h} scope="col" className="border-b border-line bg-surface-raised px-3 py-1.5 text-left font-normal text-muted">{h}</th>)}</tr></thead>
            <tbody>{s.sets.map((set, n) => <tr key={n}>
              <td className="border-b border-line px-3 py-1.5">{names.get(set.exerciseId) ?? 'A removed exercise'}</td>
              <td className="border-b border-line px-3 py-1.5 tabular-nums">{set.setNumber}</td>
              <td className="border-b border-line px-3 py-1.5 tabular-nums">{load(set)}</td>
              <td className="border-b border-line px-3 py-1.5 tabular-nums">{set.reps ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {s.notes ? <p className="whitespace-pre-wrap text-muted">{s.notes}</p> : null}
      </section>)}
    </DialogBody>
  </Dialog>;
}
