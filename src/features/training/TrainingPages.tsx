import { useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { useViewer } from '@/app/auth';
import { DisclosureSummary } from '@/components/DisclosureSummary';
import { ConfirmDialog } from '@/components/Dialog';
import { ScrollStripButtons, useScrollStrip } from '@/components/ScrollStrip';
import { UseNotice } from '@/components/LegalFooter';
import { CheckCircleIcon, ChevronIcon, NotesIcon, PencilIcon, PlusIcon, ProgramIcon, SectionIcon, SpreadsheetIcon } from '@/components/icons';
import { Chip, IconButton, Tabs } from '@/components/controls';
import { clientCrumbs } from '@/features/clients/crumbs';
import { Alert, Badge, Breadcrumb, Button, type Crumb, EmptyState, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonHeader, SkeletonRows, SkeletonTable } from '@/components/Skeleton';
import { dayView, locateDay, prescriptionView, weekSummaries, type DayBlock, type DayView } from '@/domain/programs/clientView';
import type { Exercise, ProgramDraft, ServiceKind } from '@/domain/programs/contract';
import { programServiceIcon, programServiceIconStyle } from '@/features/programs/ProgramsCard';
import { todayIn } from '@/features/scheduling/time';
import { formatDate } from '@/lib/format';
import { clientProgramPath, clientSections, SERVICE_LABELS, SERVICE_SHORT_LABELS } from '@/lib/services';
import { isExerciseLogged, type TrainingSession } from '@/domain/training/volume';
import { logErrorMessage, trainingErrorMessage, usePublishedProgram, usePublishedPrograms, useDeleteCycle, useStartSession, useTrainingLog, useArchivedPrograms, type PublishedProgramSummary } from './api';
import { useClient } from '@/features/clients/api';
import { ProgramSpreadsheet } from './ProgramSpreadsheet';
import { TrainingProgressBar } from './TrainingProgress';
import { ResourceBody } from './ResourceBody';
import { ExerciseSetLog, SessionDate, SessionWrapUp, SetTotals } from './SetLog';
import { StimulusFatigue } from './StimulusFatigue';

const programName = (title: string) => title.trim() || 'Your program';

type TrainingService = Exclude<ServiceKind, 'nutrition'>;

/** The client's current published programs for one service (M3 step 5), then archived ones (decision 0060). Drafts never appear. */
export function ProgramListPage({ service }: { service: TrainingService }) {
  const programs = usePublishedPrograms();
  const listed = programs.data?.filter((p) => p.service === service);
  return (
    <div>
      <Breadcrumb root="Home" current={SERVICE_SHORT_LABELS[service]} />
      <PageHeader title={SERVICE_SHORT_LABELS[service]} />
      {programs.isPending ? (
        <Panel>
          <SectionHeading icon={<ProgramIcon />} className="mb-2">Your programs</SectionHeading>
          <LoadingRegion label="Loading programs"><div className="-mb-3"><SkeletonRows count={2} leading="avatar" size="lg" divided /></div></LoadingRegion>
        </Panel>
      ) : null}
      <Alert visible={!!programs.error} title="Could not load your programs">{trainingErrorMessage(programs.error)}</Alert>
      {listed?.length === 0 ? (
        <>
          <EmptyState title="No program yet">Your coach hasn’t published a program for you. It will appear here once they do.</EmptyState>
          <ArchivedPrograms service={service} className="mt-6" />
        </>
      ) : null}
      {listed?.length ? <ProgramsPanel service={service} programs={listed} /> : null}
    </div>
  );
}

/** "Your programs": a service's published programs, then its archived ones. Also on the Mesocycle dashboard (decision 0075). */
export function ProgramsPanel({ service, programs }: { service: TrainingService; programs: PublishedProgramSummary[] }) {
  return (
    <Panel>
      <section aria-labelledby="program-list">
        <SectionHeading id="program-list" icon={<ProgramIcon />} className="mb-2">Your programs</SectionHeading>
        {/* The last row's own padding stands in for the box's at the bottom. */}
        <div className="-mb-3">
          <ul className="divide-y divide-line">
            {programs.map((p) => <PublishedProgramRow key={p.programId} program={p} />)}
          </ul>
          <ArchivedPrograms service={service} className="mt-3" />
        </div>
      </section>
    </Panel>
  );
}

/**
 * A service's archived programs, collapsed under the current ones (decision 0060). Hidden while
 * loading and when there are none; a failed load says so, since the list is otherwise invisible.
 */
export function ArchivedPrograms({ service, className = '' }: { service: TrainingService; className?: string }) {
  const archived = useArchivedPrograms();
  const listed = archived.data?.filter((p) => p.service === service) ?? [];
  if (archived.error) return <Alert title="Could not load your archived programs" className={className}>{trainingErrorMessage(archived.error)}</Alert>;
  if (!listed.length) return null;
  return (
    <details className={`rounded-card ${className}`}>
      <DisclosureSummary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium text-muted hover:text-text [&::-webkit-details-marker]:hidden">
        Archived programs<Badge size="sm">{listed.length}</Badge>
      </DisclosureSummary>
      <ul className="divide-y divide-line">
        {listed.map((p) => <PublishedProgramRow key={p.programId} program={p} />)}
      </ul>
    </details>
  );
}

/** One published program in a client list: service icon, title, theme, length and last publish. */
export function PublishedProgramRow({ program: p }: { program: PublishedProgramSummary }) {
  return (
    <li>
      <Link to={clientProgramPath(p.service, p.programId)} className="row-link group flex min-h-16 items-center gap-3 rounded-card px-2 py-3 hover:bg-surface-raised">
        <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4 ${programServiceIconStyle(p.service)} ${p.archivedAt ? 'opacity-50' : ''}`}>{programServiceIcon(p.service)}</span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{programName(p.title)}</p>
          {p.service === 'mesocycle' && p.programTheme.trim() ? <p className="mt-0.5 break-words text-sm text-muted">{p.programTheme}</p> : null}
          <p className="text-xs text-muted">
            {p.weekCount} {p.weekCount === 1 ? 'week' : 'weeks'} · {p.archivedAt ? `archived ${formatDate(p.archivedAt)}` : `updated ${formatDate(p.publishedAt)}`}
          </p>
        </div>
        {p.isCurrent ? <Badge tone="gold">Current</Badge> : null}
        <span aria-hidden className="text-muted group-hover:text-text">→</span>
      </Link>
    </li>
  );
}

/**
 * The client's route. Coaches open the same view from the editor (see TrainingProgramView).
 * A program opened under the other service's section moves to its own, keeping the week and day.
 */
export function TrainingProgramPage({ service }: { service: TrainingService }) {
  const { programId } = useParams();
  const { search } = useLocation();
  const program = usePublishedProgram(programId);
  const actual = program.data?.service;
  if (actual && actual !== service) return <Navigate to={`${clientProgramPath(actual, programId)}${search}`} replace />;
  return <TrainingProgramView programId={programId!} backTo={clientProgramPath(service)} backLabel={SERVICE_SHORT_LABELS[service]} />;
}

/** The program view's header, week and day picker, and day content while the program loads. */
function ProgramViewSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label}>
      <SkeletonHeader titleWidth="w-56" subtitle />
      <Skeleton className="mb-4 h-11 max-w-md" />
      <SkeletonTable toolbar={false} rows={5} />
    </LoadingRegion>
  );
}

/** Old `/training` links (before decision 0051) open the program's own section. */
export function LegacyTrainingRedirect() {
  const { programId } = useParams();
  const { search } = useLocation();
  const viewer = useViewer();
  const program = usePublishedProgram(programId);
  if (!programId) {
    const fallback = clientSections(viewer.data?.services ?? []).mesocycle ? 'mesocycle' : 'personal_training';
    return <Navigate to={clientProgramPath(fallback)} replace />;
  }
  if (program.isPending) return <ProgramViewSkeleton label="Opening program" />;
  // An unreadable program shows its error on the mesocycle route, as it did before.
  return <Navigate to={`${clientProgramPath(program.data?.service ?? 'mesocycle', programId)}${search}`} replace />;
}

/** Coach route: the client's published program and log, editable by staff with access (FR-07). */
export function CoachTrainingLogPage() {
  const { clientId, programId } = useParams();
  // Activity links pass where they came from; otherwise the log is reached from the editor.
  const from = useLocation().state as { backTo?: string; backLabel?: string } | null;
  const client = useClient(clientId);
  return <TrainingProgramView programId={programId!} backTo={from?.backTo ?? `/coach/clients/${clientId}/programs/${programId}`}
    backLabel={from?.backLabel ? `Back to ${from.backLabel}` : 'Back to editor'} staff clientTimeZone={client.data?.timezone}
    crumbs={from?.backTo ? undefined : clientCrumbs(clientId!, client.data?.full_name)} />;
}

/**
 * Week → day view of the current published revision. Selection lives in the URL so reloads keep it.
 * Mesocycles add set logging, set totals and optional Stimulus & Fatigue answers; a logged day shows its session's own revision.
 * `view=sheet` swaps the day view for a read-only spreadsheet of the selected week.
 */
export function TrainingProgramView({ programId, backTo, backLabel, staff = false, clientTimeZone, crumbs }: {
  programId: string; backTo: string; backLabel: string; staff?: boolean;
  /** Staff only: the trail up to the client; the program and "Client log" follow it. Without it, a plain back link. */
  crumbs?: Crumb[] | undefined;
  /** Staff only: the client's zone, so progress counts the client's today rather than the coach's. */
  clientTimeZone?: string | undefined;
}) {
  const viewer = useViewer();
  const program = usePublishedProgram(programId);
  const logging = program.data?.service === 'mesocycle' || program.data?.service === 'personal_training';
  const log = useTrainingLog(programId, logging);
  const [params, setParams] = useSearchParams();

  // Clients get the same trail as the coach pages; staff arrive from several places, so they keep a plain back link.
  const backFor = (current?: string) => staff && crumbs
    ? <Breadcrumb trail={[...crumbs, { label: current ?? 'Program', to: backTo }]} current="Client log" />
    : staff
    ? <Link to={backTo} className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-text">← {backLabel}</Link>
    : <Breadcrumb root="Home" trail={[{ label: backLabel, to: backTo }]} current={current} />;
  const back = backFor();
  if (program.isPending) return <div>{back}<ProgramViewSkeleton label="Loading program" /></div>;
  if (program.error) return <div>{back}<Alert title="Could not open this program">{trainingErrorMessage(program.error)}</Alert></div>;

  const { document: doc, service, archivedAt, publishedAt } = program.data;
  const today = !staff && service === 'mesocycle' ? todayIn(viewer.data?.timezone ?? 'UTC') : undefined;
  // Staff land on the first week rather than today's day, but still see the client's progress.
  const progressToday = staff ? (service === 'mesocycle' && clientTimeZone ? todayIn(clientTimeZone) : undefined) : today;
  const located = locateDay(doc, params.get('week'), params.get('day'), today);
  // A repeating program has one log per cycle; the newest cycle is shown unless another is picked (decision 0100).
  const newestCycle = Math.max(1, ...(log.data?.map((x) => x.cycle) ?? []));
  const pickedCycle = Number(params.get('cycle'));
  const cycle = Number.isInteger(pickedCycle) && pickedCycle >= 1 && pickedCycle <= newestCycle + 1 && (pickedCycle <= newestCycle || doc.repeats) ? pickedCycle : newestCycle;
  const sessions = log.data?.filter((x) => x.cycle === cycle);
  // Always written once there is more than one cycle, or picking Cycle 1 would fall back to the newest.
  const cycleParam: Record<string, string> = doc.repeats || newestCycle > 1 ? { cycle: String(cycle) } : {};
  const sheet = params.get('view') === 'sheet';
  const select = (weekId: string, dayId: string | null, nextSheet = sheet) =>
    setParams({ week: weekId, ...(dayId ? { day: dayId } : {}), ...(nextSheet ? { view: 'sheet' } : {}), ...cycleParam }, { replace: true, preventScrollReset: true });

  return (
    <div>
      {backFor(programName(doc.title))}
      <PageHeader
        title={programName(doc.title)}
        subtitle={<>
          {service === 'mesocycle' && doc.programTheme?.trim() ? <span className="block text-base text-text">{doc.programTheme}</span> : null}
          <span className="block">{SERVICE_LABELS[service]} · updated {formatDate(publishedAt)}</span>
        </>}
      />
      <Alert visible={!!staff} className="mb-4" tone="note" title="Client log">You’re viewing the published program as the client sees it. Changes you make are saved to the client’s record and marked as coach edits.</Alert>
      <Alert visible={!!archivedAt} className="mb-4" tone="info" title="Archived program">Your coach archived this program on {archivedAt ? formatDate(archivedAt) : ''}. It’s kept here for reference.</Alert>
      {doc.coachNotes.trim() ? <Notes title="Program notes" body={doc.coachNotes} /> : null}
      {progressToday && sessions ? <TrainingProgressBar program={doc} sessions={sessions} today={progressToday} title="Progress" className="mb-6" /> : null}

      {logging && (doc.repeats || newestCycle > 1) ? <CyclePicker programId={programId} cycle={cycle} newest={newestCycle} canDelete={staff && !!sessions?.length && new Set(log.data?.map((x) => x.cycle)).size > 1} onDeleted={() => setParams({ ...(params.get('week') ? { week: params.get('week')! } : {}), cycle: String(Math.max(1, cycle - 1)) }, { replace: true, preventScrollReset: true })} canStartNext={!!doc.repeats && !archivedAt && !!log.data?.some((x) => x.cycle === newestCycle)} onSelect={(next) => setParams({ ...(params.get('week') ? { week: params.get('week')! } : {}), cycle: String(next) }, { replace: true, preventScrollReset: true })} /> : null}

      {located ? <ViewTabs sheet={sheet} onSelect={(next) => select(located.week.id, located.day?.id ?? null, next)} /> : null}
      {located ? <div id="training-view-panel" role="tabpanel" aria-labelledby={`training-view-${sheet ? 'sheet' : 'workout'}`} tabIndex={0}>{sheet ? (
        <>
          <WeekPicker program={doc} weekId={located.week.id} onSelect={(weekId) => select(weekId, null)} />
          {logging ? <p className="mb-4 text-sm text-muted">Shows the current program. A workout you’ve already started keeps the targets it began with.</p> : null}
          <ProgramSpreadsheet program={doc} service={service} weekId={located.week.id} />
        </>
      ) : (
        <>
          <WeekPicker program={doc} weekId={located.week.id} onSelect={(weekId) => select(weekId, null)} />
          <DayPicker program={doc} weekId={located.week.id} dayId={located.day?.id ?? null} completed={new Set(sessions?.filter((s) => s.status === 'completed').map((s) => s.dayId))} onSelect={(dayId) => select(located.week.id, dayId)} />
          {located.day ? (() => {
            const session = sessions?.find((s) => s.dayId === located.day!.id) ?? null;
            // A started session keeps the day as prescribed when it began (its revision's snapshot).
            const day = session ? session.day : located.day;
            return <>
              {logging ? <LogHeader programId={programId} dayId={located.day.id} cycle={cycle} session={session} pending={log.isPending} error={log.error} archived={!!archivedAt} staff={staff} /> : null}
              {logging && session ? <SessionDate programId={programId} session={session} readOnly={false} /> : null}
              <Day view={dayView(doc, located.week, day)} log={logging && session ? { programId, session, swap: service === 'personal_training' } : null} />
              {service === 'mesocycle' && sessions ? <SetTotals program={doc} sessions={sessions} dayId={located.day.id} /> : null}
              {service === 'mesocycle' && session && sessions ? <StimulusFatigue programId={programId} program={doc} sessions={sessions} session={session} staff={staff} /> : null}
              {logging && session ? <SessionWrapUp programId={programId} session={session} readOnly={false} /> : null}
            </>;
          })() : <p className="mt-6 text-sm text-muted">This week has no workouts.</p>}
        </>
      )}</div> : (
        <EmptyState title="No workouts yet">This program doesn’t have any weeks yet.</EmptyState>
      )}

      {doc.resources.length ? <Resources program={doc} /> : null}
      <UseNotice className="mt-16 border-t border-line pt-6" />
    </div>
  );
}

/**
 * The client's program view for an unpublished draft, read-only (FR-05 "preview the client experience
 * before publishing", decision 0077): the same notes, Workout and Spreadsheet tabs, week and day
 * pickers and exercise cards, with no logging. Week, day and tab live in local state, so the editor's
 * own URL parameters stay untouched.
 */
export function ClientProgramPreview({ program: doc, service, clientName, onSaveDayNotes }: {
  program: ProgramDraft; service: TrainingService; clientName: string;
  /** Gives each day's Coach's Notes a pencil. Returns a message when the note is refused. */
  onSaveDayNotes?: (dayId: string, notes: string) => string | null;
}) {
  const [place, setPlace] = useState<{ weekId: string | null; dayId: string | null; sheet: boolean }>({ weekId: null, dayId: null, sheet: false });
  const located = locateDay(doc, place.weekId, place.dayId);
  const select = (weekId: string, dayId: string | null, sheet = place.sheet) => setPlace({ weekId, dayId, sheet });
  return (
    <div className="max-w-3xl">
      <Alert tone="note" className="mb-5" title={`What ${clientName} will see`}>Unpublished changes show here. The client sees them once you publish. Logging is off in this preview.</Alert>
      <header className="mb-6">
        <h2 className="text-2xl font-semibold">{programName(doc.title)}</h2>
        {service === 'mesocycle' && doc.programTheme?.trim() ? <p className="text-base">{doc.programTheme}</p> : null}
        <p className="text-sm text-muted">{SERVICE_LABELS[service]}</p>
      </header>
      {doc.coachNotes.trim() ? <Notes title="Program notes" body={doc.coachNotes} /> : null}
      {located ? <ViewTabs sheet={place.sheet} onSelect={(sheet) => select(located.week.id, located.day?.id ?? null, sheet)} /> : null}
      {located ? <div id="training-view-panel" role="tabpanel" aria-labelledby={`training-view-${place.sheet ? 'sheet' : 'workout'}`} tabIndex={0}>
        <WeekPicker program={doc} weekId={located.week.id} onSelect={(weekId) => select(weekId, null)} />
        {place.sheet ? <ProgramSpreadsheet program={doc} service={service} weekId={located.week.id} /> : <>
          <DayPicker program={doc} weekId={located.week.id} dayId={located.day?.id ?? null} completed={new Set()} onSelect={(dayId) => select(located.week.id, dayId)} />
          {located.day ? <Day view={dayView(doc, located.week, located.day)} log={null} onSaveNotes={onSaveDayNotes ? (notes) => onSaveDayNotes(located.day!.id, notes) : undefined} /> : <p className="mt-6 text-sm text-muted">This week has no workouts.</p>}
        </>}
      </div> : <EmptyState title="No workouts yet">This program doesn’t have any weeks yet.</EmptyState>}
      {doc.resources.length ? <Resources program={doc} /> : null}
    </div>
  );
}

/** Cycles of a repeating program: pick an earlier one to read it, or start the next (decision 0100). */
function CyclePicker({ programId, cycle, newest, canDelete, onDeleted, canStartNext, onSelect }: {
  programId: string; cycle: number; newest: number; canStartNext: boolean; onSelect: (cycle: number) => void;
  /** Staff only, and never the last cycle. */
  canDelete: boolean; onDeleted: () => void;
}) {
  const deleteCycle = useDeleteCycle(programId);
  const [confirming, setConfirming] = useState(false);
  const shown = Math.max(newest, cycle);
  const strip = useScrollStrip(shown + 1);
  // Fade whichever side has more cycles to scroll to, with a mask so it suits any background (as in DaySegments).
  const fade = `linear-gradient(to right, ${strip.back ? 'transparent, #000 2.5rem' : '#000'}, ${strip.forward ? '#000 calc(100% - 2.5rem), transparent' : '#000'})`;
  return (
    <div className="-mt-1.5 mb-2.5 flex items-center gap-2">
      <ul ref={strip.ref} aria-label="Cycle" className="-ml-4 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1.5 pl-4 pr-1"
        style={strip.back || strip.forward ? { maskImage: fade, WebkitMaskImage: fade } : undefined}>
        {Array.from({ length: shown }, (_, i) => i + 1).map((n) => (
          <li key={n} className="shrink-0"><Chip size="md" pressed={n === cycle} onClick={() => onSelect(n)}>Cycle {n}</Chip></li>
        ))}
        {canStartNext && cycle <= newest ? <li className="shrink-0"><Button variant="ghost" className="min-h-10 px-3" onClick={() => onSelect(newest + 1)}><PlusIcon />Start cycle {newest + 1}</Button></li> : null}
      </ul>
      <ScrollStripButtons strip={strip} backLabel="Earlier cycles" forwardLabel="Later cycles" />
      {canDelete ? <Button variant="ghost-danger" className="min-h-10 shrink-0 px-3" onClick={() => setConfirming(true)}>Delete cycle {cycle}</Button> : null}
      {confirming ? (
        <ConfirmDialog title={`Delete cycle ${cycle}?`} confirmLabel="Delete cycle" tone="danger" pending={deleteCycle.isPending}
          description={`This removes every workout, set and note logged in cycle ${cycle}. Later cycles move down a number. It can't be undone.`}
          onClose={() => { setConfirming(false); deleteCycle.reset(); }}
          onConfirm={() => deleteCycle.mutate(cycle, { onSuccess: () => { setConfirming(false); onDeleted(); } })}>
          {deleteCycle.error ? <p role="alert" className="text-sm text-danger">{logErrorMessage(deleteCycle.error)}</p> : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/** Day-by-day workout or the whole week as a spreadsheet; both read the same published program. */
function ViewTabs({ sheet, onSelect }: { sheet: boolean; onSelect: (sheet: boolean) => void }) {
  return (
    <Tabs label="Program view" idPrefix="training-view" panelId="training-view-panel" className="mb-4" value={sheet ? 'sheet' : 'workout'}
      onChange={(next) => onSelect(next === 'sheet')}
      options={[{ value: 'workout', label: 'Workout', icon: <SectionIcon /> }, { value: 'sheet', label: 'Spreadsheet', icon: <SpreadsheetIcon /> }]} />
  );
}

function WeekPicker({ program, weekId, onSelect }: { program: ProgramDraft; weekId: string; onSelect: (id: string) => void }) {
  const weeks = weekSummaries(program);
  if (weeks.length < 2) return null;
  return (
    <div role="group" aria-label="Week" className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
      {weeks.map((w) => (
        <Chip key={w.id} size="md" className="shrink-0" pressed={w.id === weekId} onClick={() => onSelect(w.id)}>
          {w.name}
        </Chip>
      ))}
    </div>
  );
}

function DayPicker({ program, weekId, dayId, completed, onSelect }: { program: ProgramDraft; weekId: string; dayId: string | null; completed: Set<string>; onSelect: (id: string) => void }) {
  const week = weekSummaries(program).find((w) => w.id === weekId)!;
  if (week.days.length === 0) return null;
  return (
    <nav aria-label={`${week.name} days`} className="mb-6">
      <p className="mb-2 text-sm text-muted">{week.name}{week.startDate ? ` · starts ${formatDate(week.startDate)}` : ''}</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {week.days.map((d) => {
          const selected = d.id === dayId;
          const done = completed.has(d.id);
          // Completed days turn green (stronger when selected) and lead with a check.
          const tone = done
            ? selected ? 'bg-success/20' : 'bg-success/10 hover:bg-success/15'
            : selected ? 'bg-gold/15' : 'bg-surface-raised hover:bg-surface-selected';
          return (
            <li key={d.id}>
              <button type="button" aria-current={selected ? 'true' : undefined} onClick={() => onSelect(d.id)}
                className={`flex min-h-14 w-full items-center gap-2.5 rounded-card px-3 py-2 text-left transition-colors ${tone}`}>
                {done ? <span className="text-success"><CheckCircleIcon /></span> : null}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`text-xs ${done ? 'text-success' : selected ? 'text-gold-fg' : 'text-muted'}`}>{d.name}{done ? <span className="sr-only"> (completed)</span> : null}</span>
                  <span className="w-full truncate text-sm font-medium">{d.focus || 'Workout'}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** `swap`: personal training clients can write down a different exercise (decision 0099). */
type DayLog = { programId: string; session: TrainingSession; swap: boolean } | null;

/** Start (or explain) the log for the selected day. */
function LogHeader({ programId, dayId, cycle, session, pending, error, archived, staff }: { programId: string; dayId: string; cycle: number; session: TrainingSession | null; pending: boolean; error: unknown; archived: boolean; staff: boolean }) {
  const start = useStartSession(programId);
  if (error) return <div className="mb-4"><Alert title="Could not load the workout log">{logErrorMessage(error)}</Alert></div>;
  if (pending || session) return null;
  if (archived) return <p className="mb-4 text-sm text-muted">This program is archived, so new workouts can’t be logged.</p>;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface-raised p-3">
      <p className="text-sm">{staff ? 'The client hasn’t logged this day yet.' : 'Ready to train? Log your weight and reps for each set.'}</p>
      <Button busy={start.isPending} onClick={() => start.mutate({ dayId, cycle })}>{staff ? 'Start log for client' : 'Log this workout'}</Button>
      {start.error ? <p role="alert" className="w-full text-xs text-danger">{logErrorMessage(start.error)}</p> : null}
    </div>
  );
}

/**
 * The coach's note for a day, above its exercises. A darker box than the workout sections, with no outline.
 * Without a note it fades to "Coach hasn't added notes yet." `onSave` is given only on the coach's side
 * (the client preview), where a pencil edits the note.
 */
function DayNotes({ notes, onSave }: { notes: string; onSave?: ((notes: string) => string | null) | undefined }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const pencil = onSave ? (
    <IconButton label="Edit coach’s notes" size="sm" onClick={() => { setText(notes); setProblem(null); setEditing(true); setOpen(true); }}><PencilIcon /></IconButton>
  ) : null;
  if (editing && onSave) {
    return (
      <section aria-label="Coach’s Notes" className="mb-6 grid gap-3 rounded-card bg-ink px-3 pb-3">
        <label className="grid gap-0.5 font-medium">
          <span className="flex min-h-11 items-center gap-2 py-2"><span className="text-muted"><NotesIcon /></span>Coach’s Notes</span>
          <textarea autoFocus rows={4} value={text} maxLength={5000} onChange={(e) => setText(e.target.value)}
            placeholder="For the whole day, such as what to focus on. The client sees it with this day."
            className="min-h-24 w-full rounded-card border border-line/60 bg-surface px-3 py-2 text-sm font-normal text-text focus:border-gold focus:outline-none" />
        </label>
        {problem ? <p role="alert" className="text-xs text-danger">{problem}</p> : null}
        <div className="flex gap-2">
          <Button className="min-h-10 px-4" onClick={() => { const error = onSave(text.trim()); if (error) setProblem(error); else setEditing(false); }}>Save</Button>
          <Button variant="ghost" className="min-h-10 px-3" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </section>
    );
  }
  if (!notes) {
    return (
      <div className="mb-6 flex min-h-11 items-center gap-2 rounded-card bg-ink px-3 py-2 text-sm">
        <span className="flex min-w-0 flex-1 items-center gap-2 opacity-50"><NotesIcon /><span className="min-w-0 break-words">Coach hasn’t added notes yet.</span></span>
        {pencil}
      </div>
    );
  }
  const toggle = () => setOpen((v) => !v);
  return (
    <section aria-label="Coach’s Notes" className="mb-6 rounded-card bg-ink px-3">
      <div className="flex min-h-11 items-center gap-1">
        <button type="button" aria-expanded={open} onClick={toggle} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 text-left font-medium">
          <span className="text-muted"><NotesIcon /></span>Coach’s Notes
        </button>
        {pencil}
        <button type="button" tabIndex={-1} aria-hidden onClick={toggle} className="inline-flex size-9 shrink-0 items-center justify-center text-muted"><ChevronIcon open={open} /></button>
      </div>
      {open ? <p className="whitespace-pre-line break-words pb-3 text-sm">{notes}</p> : null}
    </section>
  );
}

function Day({ view, log, onSaveNotes }: { view: DayView; log: DayLog; onSaveNotes?: ((notes: string) => string | null) | undefined }) {
  return (
    <article aria-labelledby={`day-${view.id}`}>
      <header className="mb-4 border-b border-line pb-3">
        <h2 id={`day-${view.id}`} className="text-xl font-semibold">{view.name}{view.focus ? <span className="text-muted"> · {view.focus}</span> : null}</h2>
        {view.scheduledDate ? <p className="mt-1 text-sm text-muted">{formatDate(view.scheduledDate)}</p> : null}
      </header>
      <DayNotes key={view.id} notes={view.notes} onSave={onSaveNotes} />
      {view.before.map((b) => <Block key={b.id} block={b} shared log={null} />)}
      {/* Numbering runs on across a day's blocks so it reads as one workout order. */}
      {view.blocks.map((b, i) => <Block key={b.id} block={b} log={log} start={1 + view.blocks.slice(0, i).reduce((n, x) => n + x.groups.length, 0)} />)}
      {view.exerciseCount === 0 ? <p className="mb-6 text-sm text-muted">No exercises for this day.</p> : null}
      {view.after.map((b) => <Block key={b.id} block={b} shared log={null} />)}
    </article>
  );
}

function Block({ block, shared, log, start = 1 }: { block: DayBlock; shared?: boolean; log: DayLog; start?: number }) {
  const body = (
    <>
      {block.instructions ? <p className="mb-3 whitespace-pre-line text-sm text-muted">{block.instructions}</p> : null}
      {/* A gold rail joins the cards; each card's marker gives its place in the workout order. */}
      <ol start={start} className="relative grid gap-3 pl-10 before:absolute before:top-6 before:bottom-0 before:left-[14px] before:w-0.5 before:bg-gold/60 before:[mask-image:linear-gradient(to_bottom,black_calc(100%-4rem),transparent)]">
        {block.groups.map((g, i) => g.superset ? (
          <li key={g.key} className={`relative rounded-card p-3 ${boxFill(g.exercises, log)}`}>
            <OrderMarker n={start + i} />
            <p className="mb-2 text-xs font-medium text-gold-fg"><span className="uppercase tracking-wide">Superset</span><span className="text-gold-fg/70"> · Do these back to back</span></p>
            <ol className="grid divide-y divide-line">{g.exercises.map((e) => <li key={e.id} className="py-2 first:pt-0 last:pb-0"><ExerciseItem exercise={e} log={log} /></li>)}</ol>
          </li>
        ) : (
          <li key={g.key} className={`relative rounded-card p-3 ${boxFill(g.exercises, log)}`}><OrderMarker n={start + i} /><ExerciseItem exercise={g.exercises[0]!} log={log} /></li>
        ))}
      </ol>
    </>
  );
  // Every-workout sections repeat on each day, so they start collapsed.
  if (shared) {
    return (
      <details className="mb-6 rounded-card bg-surface-raised px-3">
        <DisclosureSummary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 font-medium [&::-webkit-details-marker]:hidden">
          {block.title || 'Every workout'}<span className="text-xs font-normal text-muted">every workout</span>
        </DisclosureSummary>
        <div className="pb-3">{body}</div>
      </details>
    );
  }
  return (
    <section className="mb-6">
      {block.title ? <h3 className="mb-2 font-semibold">{block.title}</h3> : null}
      {body}
    </section>
  );
}

/** The <ol> already announces order, so the visual number is hidden from screen readers. */
function OrderMarker({ n }: { n: number }) {
  return (
    <span aria-hidden className="absolute top-2.5 -left-10 grid size-7 place-items-center rounded-full border-2 border-gold bg-ink text-xs font-semibold tabular-nums">
      {n}
    </span>
  );
}

const exerciseLogged = (exercise: Exercise, log: DayLog) => !!log && isExerciseLogged(exercise, log.session.sets);

/** A box turns green once every exercise in it is logged. */
const boxFill = (exercises: readonly Exercise[], log: DayLog) =>
  exercises.every((e) => exerciseLogged(e, log)) ? 'bg-success/10' : 'bg-surface-raised';

function ExerciseItem({ exercise, log }: { exercise: Exercise; log: DayLog }) {
  const p = prescriptionView(exercise.prescription);
  const logged = exerciseLogged(exercise, log);
  const swapped = log?.session.swaps.find((x) => x.exerciseId === exercise.id)?.name;
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="flex min-w-0 items-center gap-2 break-words font-medium">
          {logged ? <span className="text-success"><CheckCircleIcon /></span> : null}
          {exercise.name}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {logged ? <Badge tone="success">Logged</Badge> : null}
          {p.sets ? <p className="text-sm text-muted">{p.sets}</p> : null}
        </div>
      </div>
      {swapped ? <p className="mt-0.5 break-words text-sm text-gold-fg">Did instead: {swapped}</p> : null}
      {exercise.alternatives.length ? <p className="mt-0.5 break-words text-sm text-muted">Or: {exercise.alternatives.map((a) => a.name).join(', ')}</p> : null}
      {p.lines.length ? (
        <dl className="mt-1.5 grid gap-0.5 text-sm">
          {p.lines.map((line, i) => (
            <div key={i} className="flex gap-2">
              {line.label ? <dt className="w-12 shrink-0 text-muted">{line.label}</dt> : <dt className="sr-only">Target</dt>}
              <dd className="min-w-0 break-words">{line.text}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {exercise.notes.trim() ? <p className="mt-1.5 whitespace-pre-line break-words text-sm text-muted">{exercise.notes}</p> : null}
      {exercise.demoUrl ? (
        <a href={exercise.demoUrl} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex min-h-11 items-center text-sm text-gold-fg underline-offset-2 hover:underline">
          Watch demo<span aria-hidden> ↗</span><span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
      {log ? <ExerciseSetLog programId={log.programId} session={log.session} exercise={exercise} readOnly={false} swap={log.swap} /> : null}
    </div>
  );
}

function Notes({ title, body }: { title: string; body: string }) {
  return (
    <details className="mb-6 rounded-card bg-surface-raised px-3">
      <DisclosureSummary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 font-medium [&::-webkit-details-marker]:hidden">{title}</DisclosureSummary>
      <p className="whitespace-pre-line break-words pb-3 text-sm">{body}</p>
    </details>
  );
}

function Resources({ program }: { program: ProgramDraft }) {
  return (
    <Panel className="mt-8">
      <section aria-labelledby="program-resources">
        <h2 id="program-resources" className="mb-3 text-lg font-semibold">Resources</h2>
        <ul className="grid gap-8">
          {program.resources.map((r) => (
            <li key={r.id}>
              {r.url ? (
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium text-gold-fg underline-offset-2 hover:underline">
                  {r.title}<span aria-hidden> ↗</span><span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : <p className="font-medium">{r.title}</p>}
              {r.body.trim() ? <ResourceBody body={r.body} label={r.title} /> : null}
            </li>
          ))}
        </ul>
      </section>
    </Panel>
  );
}
