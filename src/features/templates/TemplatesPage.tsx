import { Link, useSearchParams } from 'react-router';
import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { SegmentedControl } from '@/components/controls';
import { LoadingRegion, SkeletonHeader, SkeletonRows } from '@/components/Skeleton';
import { Alert, Badge, Breadcrumb, EmptyState, PageHeader, Panel } from '@/components/ui';
import { programErrorMessage } from '@/features/programs/api';
import { programServiceIcon, programServiceIconStyle } from '@/features/programs/ProgramsCard';
import { formatDate } from '@/lib/format';
import { SERVICE_SHORT_LABELS } from '@/lib/services';
import { useArchiveTemplate, useTemplates, type TemplateService } from './api';

type Filter = 'all' | TemplateService;
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mesocycle', label: 'Mesocycle' },
  { value: 'personal_training', label: 'Personal Training' },
];

/** Reusable programs kept apart from any client (decision 0104). Every coach sees and edits them all. */
export function TemplatesPage() {
  const templates = useTemplates();
  const archive = useArchiveTemplate();
  const [params, setParams] = useSearchParams();
  const type = (filters.some((f) => f.value === params.get('type')) ? params.get('type') : 'all') as Filter;
  const showArchived = params.get('archived') === '1';
  const set = (key: string, value: string | null) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value === null) next.delete(key); else next.set(key, value);
    return next;
  }, { replace: true });
  const header = <PageHeader title="Templates" subtitle="Programs to start from. Starting one copies it, so changing a template never changes a client’s program." />;

  if (templates.isPending) return <div><Breadcrumb current="Templates" /><LoadingRegion label="Loading templates"><SkeletonHeader titleWidth="w-40" subtitle /><SkeletonRows count={4} divided /></LoadingRegion></div>;
  if (templates.error) return <div><Breadcrumb current="Templates" />{header}<Alert title="Could not load templates">{programErrorMessage(templates.error)}</Alert></div>;

  const archivedCount = templates.data.filter((t) => t.archived_at).length;
  const shown = templates.data.filter((t) => (type === 'all' || t.service === type) && !!t.archived_at === showArchived);
  return (
    <div className="grid gap-5">
      <div><Breadcrumb current="Templates" />{header}</div>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label="Filter templates by type" options={filters} value={type} onChange={(value) => set('type', value === 'all' ? null : value)} />
        <SegmentedControl label="Archived templates" value={showArchived ? 'archived' : 'current'} onChange={(value) => set('archived', value === 'archived' ? '1' : null)}
          options={[{ value: 'current', label: 'Current' }, { value: 'archived', label: <span className="inline-flex items-center gap-2">Archived<Badge tone="neutral" size="sm">{archivedCount}</Badge></span> }]} />
      </div>
      <Alert visible={!!archive.error} title="Template not changed">{programErrorMessage(archive.error)}</Alert>
      {shown.length === 0 ? (
        <EmptyState title={showArchived ? 'No archived templates' : 'No templates yet'}>
          {showArchived ? 'Archived templates appear here.' : 'Open any program and choose Save as template. It then shows up here and in the New menu on a client’s Programs card.'}
        </EmptyState>
      ) : (
        <ul className="grid gap-3">
          {shown.map((t) => (
            <li key={t.id}><Panel padding="row" className="flex items-center gap-2">
                <Link to={`/coach/templates/${t.id}`} className="row-link group flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-card">
                  <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4 ${programServiceIconStyle(t.service)} ${t.archived_at ? 'opacity-50' : ''}`}>{programServiceIcon(t.service)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.title}</span>
                    <span className="block text-xs text-muted">Edited {formatDate(t.updated_at)}</span>
                  </span>
                  <span className="flex items-center gap-2"><Badge>{SERVICE_SHORT_LABELS[t.service]}</Badge><span aria-hidden className="text-muted group-hover:text-text">→</span></span>
                </Link>
                <ActionsMenu label={`Options for ${t.title}`}>
                  <ActionItem disabled={archive.isPending} onClick={() => archive.mutate({ templateId: t.id, archive: !t.archived_at })}>{t.archived_at ? 'Restore' : 'Archive'}</ActionItem>
                </ActionsMenu>
            </Panel></li>
          ))}
        </ul>
      )}
    </div>
  );
}
