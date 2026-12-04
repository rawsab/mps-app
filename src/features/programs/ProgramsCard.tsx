import { NutritionIcon, PlusIcon, ProgramIcon, ProgressIcon, TrainingIcon } from '@/components/icons';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Chip } from '@/components/controls';
import { Alert, Badge, SectionHeading, TextLink } from '@/components/ui';
import { LoadingRegion, SkeletonRows } from '@/components/Skeleton';
import type { EnrollmentRow } from '@/features/clients/api';
import { formatDate } from '@/lib/format';
import { SERVICE_LABELS } from '@/lib/services';
import { programErrorMessage, useClientPrograms, useCreateProgram, useCreateProgramWithDraft, type ProgramRow, type TitledProgram } from './api';
import { PROGRAM_FILE_MAX_BYTES, restoreProgramFile } from '@/domain/programs/backup';
import { ImportProgramDialog } from '@/features/imports/ImportProgramDialog';

import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { DeleteArchivedProgramDialog, RemoveProgramDialog } from './RemoveProgramDialog';
import { DuplicateProgramDialog } from './DuplicateProgramDialog';
import { downloadSavedProgram, type BackupFormat } from './download';
import type { ServiceKind } from '@/domain/programs/contract';
import { useCreateNutritionProgram } from '@/features/nutrition/programApi';
import { currentProgramId, programCandidates } from '@/domain/programs/current';
import { useRestoreProgram, useSetCurrentProgram } from './api';
import { useViewer } from '@/app/auth';

export type ProgramFilter = 'all' | ServiceKind;
export const programFilters: { value: ProgramFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mesocycle', label: 'Mesocycle' },
  { value: 'personal_training', label: 'Personal Training' },
  { value: 'nutrition', label: 'Nutritional' },
];

/**
 * The client page's Programs card: current and draft programs only. Archived programs are on the
 * client's Programs page, linked from "Show archived" (owner request, 2026-12-03).
 */
export function ProgramsCard({ clientId, clientName, enrollments }: { clientId: string; clientName: string; enrollments: EnrollmentRow[] }) {
  const programs = useClientPrograms(clientId);
  const create = useCreateProgram();
  const createNutrition = useCreateNutritionProgram();
  const nutritionCreateIds = useRef<Record<string, string>>({});
  const restore = useCreateProgramWithDraft();
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<ProgramFilter>('all');
  const active = enrollments.filter((e) => e.status !== 'ended' && !e.archived_at);
  const creating = create.isPending || createNutrition.isPending || restore.isPending;
  // A program file becomes a new draft on this client's live service of the same type (decision 0082).
  const restoreFile = async (file: File) => {
    setFileError(null); restore.reset();
    if (file.size > PROGRAM_FILE_MAX_BYTES) { setFileError('This file is too large to be a program file.'); return; }
    const result = restoreProgramFile(await file.text());
    if (!result.ok) { setFileError(result.message); return; }
    const enrollment = active.find((e) => e.service === result.service);
    if (!enrollment) { setFileError(`This is a ${result.service === 'mesocycle' ? 'mesocycle' : 'personal training'} program, and ${clientName} has no live service of that type.`); return; }
    restore.mutate({ enrollmentId: enrollment.id, draft: result.draft }, { onSuccess: (id) => navigate(`/coach/clients/${clientId}/programs/${id}`) });
  };
  // One "+ New" menu lists a program type for each live service, following the type filter.
  const offered = active.filter((e) => filter === 'all' || filter === e.service);
  const visiblePrograms = useMemo(() => sortPrograms(programs.data?.filter((program) => !program.archived_at && (filter === 'all' || program.service === filter)) ?? []),
    [programs.data, filter]);
  const archivedCount = programs.data?.filter((program) => program.archived_at && (filter === 'all' || program.service === filter)).length ?? 0;

  return (
    <section className="min-w-0" aria-labelledby="client-programs">
      <SectionHeading id="client-programs" icon={<ProgramIcon />}>Programs</SectionHeading>
      <p className="mb-4 mt-1 text-sm text-muted">Drafts are visible to staff only. The client sees a program once it is published.</p>
      <div role="group" aria-label="Filter programs by type" className="mb-4 flex flex-wrap gap-1.5">
        {programFilters.map((option) => <Chip key={option.value} pressed={filter === option.value} onClick={() => setFilter(option.value)}>{option.label}</Chip>)}
      </div>
      {programs.isPending ? <LoadingRegion label="Loading programs" className="mb-4"><SkeletonRows count={2} leading="avatar" divided /></LoadingRegion> : null}
      <Alert visible={!!programs.error} title="Could not load programs">{programErrorMessage(programs.error)}</Alert>
      {programs.data ? <ProgramList clientId={clientId} clientName={clientName} enrollments={enrollments} all={programs.data} programs={visiblePrograms} /> : null}
      {programs.data && visiblePrograms.length === 0 ? <p className="mb-4 text-sm text-muted">{filter === 'all' ? 'No current programs.' : `No current ${programFilters.find((option) => option.value === filter)?.label.toLowerCase()} programs.`}</p> : null}
      {/* Show archived on the left, + New on the right; they wrap onto two lines when there's no room. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {archivedCount > 0 ? (
          <TextLink to={`/coach/clients/${clientId}/programs${filter === 'all' ? '' : `?type=${filter}`}`} arrow>Show archived ({archivedCount})</TextLink>
        ) : null}
        {active.length === 0 ? (
          <p className="text-sm text-muted">Add a service to create a program.</p>
        ) : (
          <div className="ml-auto">
            <ActionsMenu label="New program" button={{ content: <><PlusIcon /> New</>, busy: creating, disabled: offered.length === 0, alignEnd: true }}>
              {offered.map((e) => (
                <ActionItem key={e.id} onClick={() => e.service === 'nutrition'
                  ? createNutrition.mutate({ enrollmentId: e.id, programId: nutritionCreateIds.current[e.id] ?? (nutritionCreateIds.current[e.id] = crypto.randomUUID()) }, { onSuccess: (id) => { delete nutritionCreateIds.current[e.id]; navigate(`/coach/clients/${clientId}/nutrition/${id}`); } })
                  : create.mutate(e.id, { onSuccess: (id) => navigate(`/coach/clients/${clientId}/programs/${id}`) })}>
                  {e.service === 'mesocycle' ? 'Mesocycle program' : e.service === 'nutrition' ? 'Nutritional program' : 'Personal training program'}
                </ActionItem>
              ))}
              {active.some((e) => e.service !== 'nutrition') ? <>
                <ActionItem onClick={() => setImporting(true)}>Import from Excel or Word…</ActionItem>
                <ActionItem onClick={() => fileInput.current?.click()}>From a program file (.json)…</ActionItem>
              </> : null}
            </ActionsMenu>
            <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" tabIndex={-1} aria-hidden
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void restoreFile(file); }} />
          </div>
        )}
      </div>
      <Alert visible={!!create.error} className="mt-3" title="Program not created">{programErrorMessage(create.error)}</Alert>
      <Alert visible={!!createNutrition.error} className="mt-3" title="Program not created">{programErrorMessage(createNutrition.error)}</Alert>
      <Alert visible={!!fileError || !!restore.error} className="mt-3" title="Program not restored">{fileError ?? programErrorMessage(restore.error)}</Alert>
      {importing ? <ImportProgramDialog clientId={clientId} clientName={clientName} enrollments={enrollments} onClose={() => setImporting(false)} /> : null}
    </section>
  );
}

/** Programs not archived, most recently edited first; then archived ones, most recently archived first. */
export function sortPrograms(programs: ProgramRow[]): ProgramRow[] {
  const live = programs.filter((p) => !p.archived_at).sort((a, b) => programLastEditedAt(b) - programLastEditedAt(a));
  const archived = programs.filter((p) => p.archived_at).sort((a, b) => Date.parse(b.archived_at!) - Date.parse(a.archived_at!));
  return [...live, ...archived];
}

/**
 * Program rows with their actions: make current, duplicate, download, archive or delete; and for
 * archived ones, restore or delete permanently (decisions 0039, 0045, 0061, 0062). `all` is every
 * program of the client, for choosing current programs.
 */
export function ProgramList({ clientId, clientName, enrollments, all, programs }: {
  clientId: string; clientName: string; enrollments: EnrollmentRow[]; all: ProgramRow[]; programs: ProgramRow[];
}) {
  const [removal, setRemoval] = useState<ProgramRow | null>(null);
  const setCurrent = useSetCurrentProgram();
  const restore = useRestoreProgram();
  const [deleting, setDeleting] = useState<ProgramRow | null>(null);
  const [duplicating, setDuplicating] = useState<ProgramRow | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const download = (p: ProgramRow, format: BackupFormat) => {
    setDownloadError(null);
    downloadSavedProgram(p.id, clientName, format).catch((error: unknown) => setDownloadError(programErrorMessage(error)));
  };
  const downloadItems = (p: ProgramRow) => p.service === 'nutrition' ? null : <>
    <ActionItem onClick={() => download(p, 'xlsx')}>Download spreadsheet</ActionItem>
    <ActionItem onClick={() => download(p, 'json')}>Download program file</ActionItem>
  </>;
  const isAdmin = useViewer().data?.staffRole === 'admin';
  // Current program per live service (decision 0039), and services with a choice to make.
  const currentIds = new Set(enrollments.map((e) => currentProgramId(e, all)).filter(Boolean));
  const enrollmentOf = (p: ProgramRow) => enrollments.find((e) => e.id === p.enrollment_id);
  // Archived programs come back only into a live service (decision 0045).
  const restorable = (p: ProgramRow) => { const e = enrollmentOf(p); return !!e && e.status !== 'ended' && !e.archived_at; };

  return <>
    <Alert visible={!!setCurrent.error} className="mb-3" title="Current program not changed">{programErrorMessage(setCurrent.error)}</Alert>
    <Alert visible={!!downloadError} className="mb-3" title="Program not downloaded">{downloadError}</Alert>
    <Alert visible={!!restore.error} className="mb-3" title="Program not restored">{programErrorMessage(restore.error)}</Alert>
    {programs.length > 0 ? (
      <ul className="mb-4 divide-y divide-line">
        {programs.map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-2">
            <Link
              to={`/coach/clients/${clientId}/${p.service === 'nutrition' ? 'nutrition' : 'programs'}/${p.id}`}
              className="row-link group flex min-h-14 min-w-0 flex-1 flex-wrap items-center justify-between gap-2 rounded-card py-3 pl-3 pr-2 hover:bg-surface-raised"
            >
              <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4 ${programServiceIconStyle(p.service)} ${p.archived_at ? 'opacity-50' : ''}`}>{programServiceIcon(p.service)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{programTitle(p)}</p>
                {p.service === 'mesocycle' && programTheme(p) ? <p className="mt-0.5 break-words text-sm text-muted">{programTheme(p)}</p> : null}
                <p className="text-xs text-muted">{SERVICE_LABELS[p.service]} · created {formatDate(p.created_at)}{p.archived_at ? ` · archived ${formatDate(p.archived_at)}` : ''}</p>
              </div>
              <span className="flex items-center gap-2">
                {currentIds.has(p.id) ? <Badge tone="gold">Current</Badge> : null}
                {programBadges(p)}
                <span aria-hidden className="text-muted group-hover:text-text">
                  →
                </span>
              </span>
            </Link>
            {p.archived_at ? <ActionsMenu label={`Options for ${programTitle(p)}`}>
              {p.service !== 'nutrition' && restorable(p) ? <ActionItem onClick={() => setDuplicating(p)}>Duplicate…</ActionItem> : null}
              {downloadItems(p)}
              <ActionItem disabled={restore.isPending || !restorable(p)} title={restorable(p) ? undefined : 'Its service has ended'}
                onClick={() => restore.mutate(p.id)}>{restorable(p) ? 'Restore' : 'Restore (service ended)'}</ActionItem>
              {isAdmin ? <ActionItem danger onClick={() => setDeleting(p)}>Delete permanently</ActionItem> : null}
            </ActionsMenu> : null}
            {!p.archived_at ? <ActionsMenu label={`Options for ${programTitle(p)}`}>{!currentIds.has(p.id) && enrollmentOf(p) && programCandidates(p.enrollment_id, all).length > 1 ? (
              <ActionItem disabled={setCurrent.isPending} onClick={() => setCurrent.mutate({ enrollmentId: p.enrollment_id, programId: p.id })}>Make current</ActionItem>
            ) : null}{p.service !== 'nutrition' ? <ActionItem onClick={() => setDuplicating(p)}>Duplicate…</ActionItem> : null}{downloadItems(p)}<ActionItem danger onClick={() => setRemoval(p)}>{p.program_revisions.some((r) => r.status === 'published') ? 'Archive' : 'Delete'} program</ActionItem></ActionsMenu> : null}
          </li>
        ))}
      </ul>
    ) : null}
    {removal ? <RemoveProgramDialog program={removal} onClose={() => setRemoval(null)} /> : null}
    {duplicating ? <DuplicateProgramDialog clientId={clientId} programId={duplicating.id} service={duplicating.service} title={programTitle(duplicating)} onClose={() => setDuplicating(null)}
      canReplace={!duplicating.archived_at && duplicating.program_revisions.some((r) => r.status === 'published')} /> : null}
    {deleting ? <DeleteArchivedProgramDialog program={deleting} title={programTitle(deleting)} onClose={() => setDeleting(null)} /> : null}
  </>;
}

export function programTitle(p: TitledProgram): string {
  const draft = p.program_revisions.find((r) => r.status === 'draft');
  const current = p.program_revisions.find((r) => r.id === p.current_revision_id);
  return (draft?.title || current?.title || '').trim() || 'Untitled program';
}

export function programServiceIcon(service: ServiceKind) {
  if (service === 'nutrition') return <NutritionIcon />;
  if (service === 'mesocycle') return <ProgressIcon />;
  return <TrainingIcon />;
}

export function programServiceIconStyle(service: ServiceKind): string {
  if (service === 'nutrition') return 'bg-success/10 text-success';
  if (service === 'mesocycle') return 'bg-gold/10 text-gold-fg';
  return 'bg-surface-raised text-text';
}

function programLastEditedAt(program: ProgramRow): number {
  return Math.max(
    new Date(program.created_at).getTime(),
    ...program.program_revisions.map((revision) => new Date(revision.updated_at).getTime()),
  );
}

function programBadges(p: ProgramRow) {
  if (p.archived_at) return <Badge>Archived</Badge>;
  const current = p.program_revisions.find((r) => r.id === p.current_revision_id);
  const draft = p.program_revisions.some((r) => r.status === 'draft');
  return (
    <>
      {current ? <Badge tone="gold">Live</Badge> : <Badge>Not published</Badge>}
      {draft && current ? <Badge>Draft changes</Badge> : null}
    </>
  );
}

export function programTheme(program: ProgramRow): string {
  const revision = program.program_revisions.find((revision) => revision.status === 'draft')
    ?? program.program_revisions.find((revision) => revision.id === program.current_revision_id);
  return revision?.program_theme?.trim() ?? '';
}
