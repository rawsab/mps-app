import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AnimatedDisclosure } from '@/components/AnimatedDisclosure';
import { Avatar } from '@/components/Avatar';
import { SegmentedControl } from '@/components/controls';
import { ClientsIcon, SearchIcon } from '@/components/icons';
import { MultiSelectFilter } from '@/components/MultiSelectFilter';
import { Badge, Button, SectionTitle } from '@/components/ui';
import type { ServiceKind } from '@/domain/programs/contract';
import { formatDate, formatDateTime } from '@/lib/format';
import { relativeTime } from '@/domain/activity/feed';
import { useNow } from '@/features/home/api';
import { SERVICE_SHORT_LABELS, SERVICES } from '@/lib/services';
import { useClientPhoto, useClientSignIns, type ClientRow, type ClientStatus } from './api';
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
  inviteExpired,
  lastEditedAt,
  LISTED_STATUSES,
  liveServices,
  paramsFromState,
  STATUS_LABELS,
  stateFromParams,
  type ClientTableState,
  type SortKey,
} from './clientTable';

export function statusBadge(status: ClientStatus, appearance: 'default' | 'quiet' = 'default', expired = false) {
  if (expired) return <Badge tone="danger">Invite expired</Badge>;
  const tone = appearance === 'quiet'
    ? (status === 'active' ? 'gold-tint' : 'quiet')
    : (status === 'disabled' ? 'danger' : 'neutral');
  // On a client's page the grey pill stays apart from the gold "Active" on their services.
  return <Badge tone={tone}>{appearance === 'default' && status === 'active' ? 'Active account' : STATUS_LABELS[status]}</Badge>;
}

const QUICK_STATUSES = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'invited', label: 'Invited' },
] as const;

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
      <span aria-hidden className="h-full w-px bg-transparent transition-colors group-hover/resize:bg-gold group-focus-visible/resize:bg-gold" />
    </span>
  );
}

/** Table filters and sort, owned by the page so the Services card can filter too. React state is the source of
 * truth (updates queue reliably); the URL mirrors it so filters survive navigating to a client and
 * back, and can be bookmarked. */
export function useClientTableState() {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<ClientTableState>(() => stateFromParams(params));
  const urlSearch = paramsFromState(state).toString();
  useEffect(() => {
    if (urlSearch !== params.toString()) setParams(new URLSearchParams(urlSearch), { replace: true });
  }, [urlSearch]);

  const update = (patch: Partial<ClientTableState>) => setState((prev) => ({ ...prev, ...patch }));
  const sortBy = (key: SortKey) =>
    setState((prev) => ({
      ...prev,
      sort: key,
      dir: prev.sort === key ? (prev.dir === 'asc' ? 'desc' : 'asc') : key === 'added' || key === 'edited' || key === 'signedIn' ? 'desc' : 'asc',
    }));
  return { state, update, sortBy };
}

export type ClientTableControls = ReturnType<typeof useClientTableState>;

/** Quick status filters, search and filter menus in one full-width row above the roster (decision 0086). The search stretches to fill it. */
function ClientsToolbar({ rows, table }: { rows: ClientRow[]; table: ClientTableControls }) {
  const { state, update } = table;
  const overview = useMemo(() => clientOverview(rows), [rows]);
  const filtersActive = state.query !== '' || state.statuses.length > 0 || state.services.length > 0;
  const [status] = state.statuses;
  const quickStatus = state.statuses.length === 0 ? 'all'
    : state.statuses.length === 1 && (status === 'active' || status === 'invited') ? status : null;

  return (
    <div className="relative flex min-w-0 flex-wrap items-center gap-2" role="search" aria-label="Filter clients">
      {/* On a phone the Status filter does this job, so the slider is hidden. */}
      <div className="max-sm:hidden">
        <SegmentedControl
          label="Quick status filters"
          options={QUICK_STATUSES}
          value={quickStatus}
          onChange={(value) => update({ statuses: value === 'all' ? [] : [value] })}
        />
      </div>
      <label className="flex min-h-[2.375rem] min-w-0 flex-1 basis-48 max-sm:order-1 max-sm:basis-full items-center gap-2 rounded-full bg-surface px-4 text-sm text-muted focus-within:ring-2 focus-within:ring-gold pointer-coarse:min-h-12">
        <SearchIcon className="size-4 shrink-0" />
        <span className="sr-only">Search</span>
        <input
          type="search"
          value={state.query}
          onChange={(e) => update({ query: e.target.value })}
          placeholder="Search name or email"
          className="min-w-0 flex-1 self-stretch text-base text-text placeholder:text-muted/85 focus-visible:outline-none sm:text-sm"
        />
      </label>
      <div className="max-sm:min-w-0 max-sm:flex-1 max-sm:[&>div>button]:w-full sm:contents">
        <MultiSelectFilter
          label="Status"
          options={LISTED_STATUSES.map((st) => ({ value: st, label: STATUS_LABELS[st], count: overview.statuses[st] }))}
          selected={state.statuses}
          onChange={(statuses) => update({ statuses })}
          hint="Shows any of these"
        />
      </div>
      <div className="max-sm:min-w-0 max-sm:flex-1 max-sm:[&>div>button]:w-full sm:contents">
        <MultiSelectFilter
          label="Services"
          options={SERVICES.map((sv) => ({ value: sv, label: SERVICE_SHORT_LABELS[sv], count: overview.services[sv] }))}
          selected={state.services}
          onChange={(services) => update({ services })}
          hint="Clients with all of these"
        />
      </div>
      {filtersActive ? (
        <Button variant="ghost" size="compact" className="max-sm:order-2" onClick={() => update({ query: DEFAULT_TABLE_STATE.query, statuses: [], services: [] })}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Notion-style client database: a filter toolbar, sortable columns and a right-click row menu. Disabled clients sit in a collapsed table of their own underneath.
 */
export function ClientsTable({ rows, isAdmin, table }: { rows: ClientRow[]; isAdmin: boolean; table: ClientTableControls }) {
  const { state, sortBy } = table;
  const columnWidths = useColumnWidths();
  const [menu, setMenu] = useState<ClientRowMenuState | null>(null);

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
    <section aria-labelledby="client-roster" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id="client-roster" className="flex items-center gap-2 text-base font-semibold"><SectionTitle icon={<ClientsIcon />}>All clients</SectionTitle></h2>
        <p className="text-sm text-muted" aria-live="polite">
          {clientCount(visibleListed.length, listed.length)}
        </p>
      </div>
      <ClientsToolbar rows={rows} table={table} />

      <ClientGrid {...grid} rows={visibleListed} caption="All clients"
        empty={listed.length === 0 ? 'No clients yet.' : 'No clients match these filters.'} />
      {disabled.length ? (
        <AnimatedDisclosure className="mt-3" size="md" heading="h2"
          label={<span className="flex flex-wrap items-baseline gap-x-2.5">Disabled accounts <span className="text-sm font-normal text-muted">{clientCount(searchActive ? visibleDisabled.length : null, disabled.length)}</span></span>}>
          <div className="pb-1 pt-2">
            <ClientGrid {...grid} rows={visibleDisabled} caption="Disabled accounts" empty="No disabled accounts match these filters." />
          </div>
        </AnimatedDisclosure>
      ) : null}
      {menu ? <ClientRowMenu key={menu.row.id + menu.x + menu.y} menu={menu} isAdmin={isAdmin} onClose={() => setMenu(null)} /> : null}
    </section>
  );
}

/** "7 clients", or "2 of 7 clients" while filters hide some. Pass null for `shown` to always show the total. */
function clientCount(shown: number | null, total: number) {
  return shown === null || shown === total ? `${total} client${total === 1 ? '' : 's'}` : `${shown} of ${total} clients`;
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
    <div className="min-w-0 overflow-hidden rounded-card bg-surface">
      <div className="overflow-x-auto">
        {/* Fixed layout with pixel columns: resizing one column never reflows the others. */}
        <table className="min-w-full table-fixed border-collapse text-sm" style={{ width: COLUMNS.reduce((sum, col) => sum + widths.widths[col.key], 0) }}>
          <caption className="sr-only">{caption}</caption>
          <colgroup>{COLUMNS.map((col) => <col key={col.key} style={{ width: widths.widths[col.key] }} />)}</colgroup>
          <thead className="bg-surface-raised">
            <tr className="text-left">
              {COLUMNS.map((col) => {
                const active = state.sort === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className="relative px-3 py-0 font-medium text-muted first:pl-5 last:pr-5"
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
                className="row-link cursor-pointer border-b border-line/70 align-middle last:border-b-0 hover:bg-surface-raised focus-within:bg-surface-raised"
              >
                <td className="p-0">
                  <Link to={`/coach/clients/${row.id}`} className="flex min-h-11 items-center gap-2.5 py-2 pl-5 pr-3 font-medium text-text focus-visible:outline-offset-[-2px]" title={row.full_name}>
                    <RosterAvatar row={row} />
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
                <td className="truncate px-3 py-2.5">{statusBadge(row.status, 'quiet', inviteExpired(row))}</td>
                <td className="truncate px-3 py-2.5 text-muted"><LastSignIn at={signIns?.get(row.id)} loaded={!!signIns} /></td>
                <td className="truncate px-3 py-2.5 text-muted" title={formatDate(row.created_at)}>{formatDate(row.created_at)}</td>
                <td className="truncate py-2.5 pl-3 pr-5 text-muted">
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
    </div>
  );
}

function RosterAvatar({ row }: { row: ClientRow }) {
  const photo = useClientPhoto(row.auth_user_id);
  return <Avatar url={photo.data} name={row.full_name} className="size-7" />;
}

function ServiceTag({ service, paused }: { service: ServiceKind; paused: boolean }) {
  return (
    <span
      className={`inline-block max-w-full truncate whitespace-nowrap rounded-full bg-text/[0.08] px-2 py-0.5 align-middle text-xs ${paused ? 'text-muted' : 'text-text'}`}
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
