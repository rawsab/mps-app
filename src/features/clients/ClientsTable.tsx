import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AnimatedDisclosure } from '@/components/AnimatedDisclosure';
import { Avatar } from '@/components/Avatar';
import { MultiSelectFilter } from '@/components/MultiSelectFilter';
import { Badge, Button, ButtonLink, controlClass } from '@/components/ui';
import { SearchIcon } from '@/components/icons';
import type { ServiceKind } from '@/domain/programs/contract';
import { formatDate, formatDateTime } from '@/lib/format';
import { relativeTime } from '@/domain/activity/feed';
import { useNow } from '@/features/home/api';
import { SERVICE_SHORT_LABELS, SERVICES } from '@/lib/services';
import { useClientSignIns, type ClientRow, type ClientStatus } from './api';
import { ClientRowMenu, type ClientRowMenuState } from './ClientRowMenu';
import {
  clampColumnWidth,
  DEFAULT_COLUMN_WIDTHS,
  MIN_COLUMN_WIDTHS,
  parseColumnWidths,
  type ColumnWidths,
  clientOverview,
  DEFAULT_TABLE_STATE,
  filterAndSortClients,
  lastEditedAt,
  LISTED_STATUSES,
  liveServices,
  paramsFromState,
  STATUS_LABELS,
  stateFromParams,
  type ClientTableState,
  type SortKey,
} from './clientTable';

const STATUS_TONES = { active: 'success', invited: 'info', pending: 'neutral', disabled: 'danger' } as const;

export function statusBadge(status: ClientStatus) {
  return (
    <Badge tone={STATUS_TONES[status]}>
      <span aria-hidden className="me-1.5 size-1.5 shrink-0 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'email', label: 'Email' },
  { key: 'services', label: 'Services' },
  { key: 'status', label: 'Status' },
  { key: 'signedIn', label: 'Last sign-in' },
  { key: 'added', label: 'Added' },
  { key: 'edited', label: 'Last edited' },
];

const WIDTHS_STORAGE_KEY = 'mps.clientsTable.columnWidths';

/** Per-viewer column widths, remembered in this browser only (a convenience, not shared state). */
function useColumnWidths() {
  const [widths, setWidths] = useState<ColumnWidths>(() => {
    try { return parseColumnWidths(localStorage.getItem(WIDTHS_STORAGE_KEY)); } catch { return { ...DEFAULT_COLUMN_WIDTHS }; }
  });
  useEffect(() => {
    try { localStorage.setItem(WIDTHS_STORAGE_KEY, JSON.stringify(widths)); } catch { /* Storage unavailable: widths last for this visit. */ }
  }, [widths]);
  const resize = (key: SortKey, width: number) => setWidths((current) => ({ ...current, [key]: clampColumnWidth(key, width) }));
  return { widths, resize };
}

/** Drag (pointer), arrow keys (keyboard) or double-click (reset) to size a column. */
function ResizeHandle({ label, width, min, onResize, onReset }: { label: string; width: number; min: number; onResize: (width: number) => void; onReset: () => void }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      aria-valuenow={width}
      aria-valuemin={min}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => { e.stopPropagation(); onReset(); }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width };
      }}
      onPointerMove={(e) => { if (start.current) onResize(start.current.width + e.clientX - start.current.x); }}
      onPointerUp={() => { start.current = null; }}
      onPointerCancel={() => { start.current = null; }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        onResize(width + (e.key === 'ArrowRight' ? 16 : -16));
      }}
      className="group/resize absolute -right-1.5 top-0 z-[1] flex h-full w-3 cursor-col-resize touch-none justify-center focus:outline-none"
    >
      <span aria-hidden className="h-full w-px bg-line transition-colors group-hover/resize:w-0.5 group-hover/resize:bg-gold group-focus-visible/resize:w-0.5 group-focus-visible/resize:bg-gold" />
    </span>
  );
}

/**
 * Notion-style client database: search, filter chips, sortable columns, a right-click row menu. State lives in the URL.
 * Disabled clients sit in a collapsed table of their own underneath.
 */
export function ClientsTable({ rows, isAdmin, showPreviewLinks }: { rows: ClientRow[]; isAdmin: boolean; showPreviewLinks: boolean }) {
  const [params, setParams] = useSearchParams();
  // React state is the source of truth (updates queue reliably); the URL mirrors it so filters
  // survive navigating to a client and back, and can be bookmarked.
  const [state, setState] = useState<ClientTableState>(() => stateFromParams(params));
  const columnWidths = useColumnWidths();
  const [menu, setMenu] = useState<ClientRowMenuState | null>(null);
  const urlSearch = paramsFromState(state).toString();
  useEffect(() => {
    if (urlSearch !== params.toString()) setParams(new URLSearchParams(urlSearch), { replace: true, preventScrollReset: true });
  }, [urlSearch]);

  const filtersActive = state.query !== '' || state.statuses.length > 0 || state.services.length > 0;

  const update = (patch: Partial<ClientTableState>) => setState((prev) => ({ ...prev, ...patch }));
  const sortBy = (key: SortKey) =>
    setState((prev) => ({
      ...prev,
      sort: key,
      dir: prev.sort === key ? (prev.dir === 'asc' ? 'desc' : 'asc') : key === 'added' || key === 'edited' || key === 'signedIn' ? 'desc' : 'asc',
    }));

  const overview = useMemo(() => clientOverview(rows), [rows]);
  // Disabled clients get their own collapsed table under the roster; search, services and sort apply to both.
  const { listed, disabled } = useMemo(() => ({
    listed: rows.filter((r) => r.status !== 'disabled'),
    disabled: rows.filter((r) => r.status === 'disabled'),
  }), [rows]);
  const signIns = useClientSignIns().data;
  const visibleListed = useMemo(() => filterAndSortClients(listed, state, signIns), [listed, state, signIns]);
  const visibleDisabled = useMemo(() => filterAndSortClients(disabled, { ...state, statuses: [] }, signIns), [disabled, state, signIns]);
  const searchActive = state.query !== '' || state.services.length > 0;
  const openMenu = (row: ClientRow, e: MouseEvent<HTMLTableRowElement>) => {
    // The keyboard menu key reports no pointer position; open beside the row instead.
    const fromKeyboard = e.clientX === 0 && e.clientY === 0;
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ row, x: fromKeyboard ? rect.left + 16 : e.clientX, y: fromKeyboard ? rect.bottom : e.clientY,
      returnFocus: e.currentTarget.querySelector('a') });
  };
  const grid = { widths: columnWidths, state, sortBy, onMenu: openMenu };

  return (
    <section aria-labelledby="clients-roster" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line pb-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 id="clients-roster" className="text-base font-semibold">Client roster</h2>
          <p className="text-xs tabular-nums text-muted" aria-live="polite">
            {visibleListed.length === listed.length ? `${listed.length} ${listed.length === 1 ? 'client' : 'clients'}` : `${visibleListed.length} of ${listed.length} clients`}
          </p>
        </div>
        {showPreviewLinks ? (
          <div className="flex flex-wrap gap-1">
            <ButtonLink variant="ghost" to={{ search: params.toString(), hash: '#clients-to-review' }}>To review</ButtonLink>
            <ButtonLink variant="ghost" to={{ search: params.toString(), hash: '#clients-upcoming' }}>Upcoming today</ButtonLink>
          </div>
        ) : null}
      </div>
      <div className="relative flex flex-wrap items-end gap-2" role="search">
        <label className="flex min-w-0 max-w-md flex-1 basis-48 flex-col gap-1">
          <span className="text-xs font-medium text-muted">Search</span>
          <span className="relative">
            <SearchIcon className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted" />
            <input
              type="search"
              value={state.query}
              onChange={(e) => update({ query: e.target.value })}
              placeholder="Name or email"
              className={`${controlClass} min-h-11 w-full border-line pl-9 pr-3 text-text`}
            />
          </span>
        </label>
        <MultiSelectFilter
          label="Status"
          options={LISTED_STATUSES.map((st) => ({ value: st, label: STATUS_LABELS[st], display: statusBadge(st), count: overview.statuses[st] }))}
          selected={state.statuses}
          onChange={(statuses) => update({ statuses })}
          hint="Shows any of these"
        />
        <MultiSelectFilter
          label="Services"
          options={SERVICES.map((sv) => ({ value: sv, label: SERVICE_SHORT_LABELS[sv], count: overview.services[sv] }))}
          selected={state.services}
          onChange={(services) => update({ services })}
          hint="Clients with all of these"
        />
        {filtersActive ? (
          <Button variant="ghost" onClick={() => update({ query: DEFAULT_TABLE_STATE.query, statuses: [], services: [] })}>
            Clear filters
          </Button>
        ) : null}
      </div>

      <ClientGrid {...grid} rows={visibleListed} caption="Client roster"
        empty={listed.length === 0 ? 'No clients yet.' : 'No clients match these filters.'} />
      {disabled.length ? (
        <AnimatedDisclosure className="mt-3"
          label={<>Disabled accounts <span className="rounded-full bg-surface-raised px-2 py-0.5 text-xs font-medium tabular-nums text-muted">{searchActive ? `${visibleDisabled.length} of ${disabled.length}` : disabled.length}</span></>}>
          <div className="pb-1 pt-2">
            <ClientGrid {...grid} rows={visibleDisabled} caption="Disabled accounts" empty="No disabled accounts match these filters." />
          </div>
        </AnimatedDisclosure>
      ) : null}
      {menu ? <ClientRowMenu key={menu.row.id + menu.x + menu.y} menu={menu} isAdmin={isAdmin} onClose={() => setMenu(null)} /> : null}
    </section>
  );
}

/** One client table; the roster and the disabled section share its sort and column widths. */
function ClientGrid({ rows, caption, empty, widths, state, sortBy, onMenu }: {
  rows: ClientRow[];
  caption: string;
  empty: string;
  widths: ReturnType<typeof useColumnWidths>;
  state: ClientTableState;
  sortBy: (key: SortKey) => void;
  onMenu: (row: ClientRow, e: MouseEvent<HTMLTableRowElement>) => void;
}) {
  const navigate = useNavigate();
  const signIns = useClientSignIns().data;
  // The table scrolls inside its own frame on narrow screens; the page itself never overflows.
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      {/* Fixed layout with pixel columns: resizing one column never reflows the others. */}
      <table className="min-w-full table-fixed border-collapse text-sm" style={{ width: COLUMNS.reduce((sum, col) => sum + widths.widths[col.key], 0) }}>
        <caption className="sr-only">{caption}</caption>
        <colgroup>{COLUMNS.map((col) => <col key={col.key} style={{ width: widths.widths[col.key] }} />)}</colgroup>
        <thead className="bg-surface-raised">
          <tr className="border-b border-line text-left">
            {COLUMNS.map((col) => {
              const active = state.sort === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  className="relative px-3 py-0 font-medium text-muted"
                  aria-sort={active ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => sortBy(col.key)}
                    className={`flex min-h-10 w-full min-w-0 items-center gap-1 text-left text-xs hover:text-text focus-visible:outline-offset-[-2px] pointer-coarse:min-h-11 ${active ? 'text-text' : ''}`}
                  >
                    <span className="truncate">{col.label}</span>
                    <span aria-hidden className={`text-xs ${active ? 'text-gold-fg' : 'opacity-0'}`}>
                      {active && state.dir === 'desc' ? '↓' : '↑'}
                    </span>
                  </button>
                  <ResizeHandle label={col.label} width={widths.widths[col.key]} min={MIN_COLUMN_WIDTHS[col.key]}
                    onResize={(width) => widths.resize(col.key, width)} onReset={() => widths.resize(col.key, DEFAULT_COLUMN_WIDTHS[col.key])} />
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              onClick={(e) => {
                if (!(e.target as HTMLElement).closest('a')) navigate(`/coach/clients/${row.id}`);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onMenu(row, e);
              }}
              className="row-link cursor-pointer border-b border-line/70 align-middle last:border-b-0 hover:bg-surface-raised/70 focus-within:bg-surface-raised/70"
            >
              <td className="p-0">
                <Link to={`/coach/clients/${row.id}`} className="flex min-h-11 items-center gap-2 px-3 py-2 font-semibold text-text focus-visible:outline-offset-[-2px]" title={row.full_name}>
                  {widths.widths.name >= 144 ? <Avatar name={row.full_name} fallback="initials" className="size-6" /> : null}
                  <span className="link link--bare truncate">{row.full_name}</span>
                </Link>
              </td>
              <td className="truncate px-3 py-2.5 text-muted" title={row.email}>
                {row.email}
              </td>
              {/* Services may wrap onto more lines; every other cell stays on one line and ends in "…". */}
              <td className="px-3 py-2.5">
                <div className="flex flex-wrap gap-1">
                  {liveServices(row).length === 0 ? <span className="text-muted">—</span> : null}
                  {liveServices(row).map((e) => (
                    <ServiceTag key={e.id} service={e.service} paused={e.status === 'paused'} />
                  ))}
                </div>
              </td>
              <td className="truncate px-3 py-2.5">{statusBadge(row.status)}</td>
              <td className="truncate px-3 py-2.5 text-muted"><LastSignIn at={signIns?.get(row.id)} loaded={!!signIns} /></td>
              <td className="truncate px-3 py-2.5 text-muted" title={formatDate(row.created_at)}>{formatDate(row.created_at)}</td>
              <td className="truncate px-3 py-2.5 text-muted">
                <time dateTime={lastEditedAt(row)} title={new Date(lastEditedAt(row)).toLocaleString()}>{formatDateTime(lastEditedAt(row))}</time>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={COLUMNS.length} className="px-3 py-8 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function ServiceTag({ service, paused }: { service: ServiceKind; paused: boolean }) {
  return (
    <span
      className={`inline-block max-w-full truncate whitespace-nowrap rounded-inner border border-line px-1.5 py-0.5 align-middle text-xs ${paused ? 'text-muted' : 'text-text'}`}
      title={paused ? `${SERVICE_SHORT_LABELS[service]} (paused)` : SERVICE_SHORT_LABELS[service]}
    >
      {SERVICE_SHORT_LABELS[service]}
      {paused ? ' · paused' : ''}
    </span>
  );
}

function LastSignIn({ at, loaded }: { at: string | null | undefined; loaded: boolean }) {
  const now = useNow(60_000);
  if (!loaded) return <span aria-hidden>…</span>;
  if (!at) return <>Never</>;
  return <time dateTime={at} title={new Date(at).toLocaleString()}>{relativeTime(at, new Date(now), formatDate)}</time>;
}
