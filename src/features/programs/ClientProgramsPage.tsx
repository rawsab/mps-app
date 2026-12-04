import { Link, useParams, useSearchParams } from 'react-router';
import { Chip, SegmentedControl } from '@/components/controls';
import { Alert, EmptyState, PageHeader, TextField } from '@/components/ui';
import { LoadingRegion, SkeletonHeader, SkeletonRows } from '@/components/Skeleton';
import { friendlyError, useClient } from '@/features/clients/api';
import { programErrorMessage, useClientPrograms, type ProgramRow } from './api';
import { ProgramList, programFilters, programTheme, programTitle, sortPrograms, type ProgramFilter } from './ProgramsCard';

type StatusFilter = 'all' | 'current' | 'archived';
const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'current', label: 'Not archived' },
  { value: 'archived', label: 'Archived' },
];

/**
 * Every program of one client (owner request, 2026-12-03): programs that aren't archived first, most
 * recently edited first, then archived ones, most recently archived first. Search by title or theme,
 * filter by type and by archived. Filters live in the URL so the back button keeps them.
 */
export function ClientProgramsPage() {
  const { clientId } = useParams();
  const client = useClient(clientId);
  const programs = useClientPrograms(clientId!);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const type = (programFilters.some((f) => f.value === params.get('type')) ? params.get('type') : 'all') as ProgramFilter;
  const status = (statusFilters.some((f) => f.value === params.get('status')) ? params.get('status') : 'all') as StatusFilter;
  const set = (key: string, value: string, fallback: string) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value === fallback) next.delete(key); else next.set(key, value);
    return next;
  }, { replace: true });

  const back = (
    <Link to={`/coach/clients/${clientId}`} className="-my-3 mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-text">
      <span aria-hidden className="arrow-back">←</span>
      <span>{client.data?.full_name ?? 'Client'}</span>
    </Link>
  );
  if (client.isPending || programs.isPending) return <div>{back}<LoadingRegion label="Loading programs"><SkeletonHeader titleWidth="w-40" subtitle /><SkeletonRows count={5} leading="avatar" divided /></LoadingRegion></div>;
  if (client.error) return <div>{back}<Alert title="Could not load client">{friendlyError(client.error)}</Alert></div>;
  if (!client.data) {
    return <EmptyState title="Client not found" action={<Link className="inline-flex min-h-11 items-center text-sm text-gold-fg" to="/coach/clients"><span className="link">Back to clients</span></Link>}>
      The client does not exist or is not assigned to you.
    </EmptyState>;
  }
  if (programs.error) return <div>{back}<Alert title="Could not load programs">{programErrorMessage(programs.error)}</Alert></div>;

  const c = client.data;
  const all = programs.data ?? [];
  const words = query.trim().toLowerCase();
  const matches = (p: ProgramRow) => (type === 'all' || p.service === type)
    && (status === 'all' || (status === 'archived') === !!p.archived_at)
    && (!words || `${programTitle(p)} ${programTheme(p)}`.toLowerCase().includes(words));
  const shown = sortPrograms(all.filter(matches));
  const live = shown.filter((p) => !p.archived_at);
  const archived = shown.filter((p) => p.archived_at);
  const list = (rows: ProgramRow[]) => <ProgramList clientId={c.id} clientName={c.full_name} enrollments={c.service_enrollments} all={all} programs={rows} />;

  return (
    <div className="grid gap-5">
      <div>
        {back}
        <PageHeader title="Programs" subtitle={`${c.full_name} · ${all.length} ${all.length === 1 ? 'program' : 'programs'}`} />
      </div>
      <div className="grid gap-3">
        <TextField label="Search programs" type="search" value={query} placeholder="Title or theme" autoComplete="off" className="max-w-md"
          onChange={(event) => set('q', event.target.value, '')} />
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Filter programs by type" className="flex flex-wrap gap-1.5">
            {programFilters.map((option) => <Chip key={option.value} pressed={type === option.value} onClick={() => set('type', option.value, 'all')}>{option.label}</Chip>)}
          </div>
          <SegmentedControl label="Filter by archived" value={status} onChange={(value) => set('status', value, 'all')} options={statusFilters} />
        </div>
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted">{all.length ? 'No programs match.' : 'No programs yet.'}</p> : null}
      {live.length ? (
        <section aria-labelledby="programs-current">
          <h2 id="programs-current" className="mb-1 text-base font-semibold">Current and drafts</h2>
          {list(live)}
        </section>
      ) : null}
      {archived.length ? (
        <section aria-labelledby="programs-archived">
          <h2 id="programs-archived" className="mb-1 text-base font-semibold">Archived</h2>
          {list(archived)}
        </section>
      ) : null}
    </div>
  );
}
