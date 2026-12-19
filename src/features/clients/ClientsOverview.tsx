import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AllClear } from '@/components/AllClear';
import { ColumnTrend } from '@/components/ColumnTrend';
import { Dialog, DialogBody } from '@/components/Dialog';
import { ScrollStripButtons, useScrollStrip } from '@/components/ScrollStrip';
import { CheckIcon, CopyIcon, OverviewIcon, SendIcon, StepIcon } from '@/components/icons';
import { Alert, Button, Panel, SectionTitle, TextLink } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonRows, SkeletonText } from '@/components/Skeleton';
import { MeetingRowsSkeleton } from '@/features/scheduling/MeetingSkeletons';
import { ActivityRow } from '@/features/activity/ActivityViews';
import { useActivityStats, useLatestUnread, useUnreadCount } from '@/features/activity/api';
import { schedulingError, useMeetingsToday, type Meeting } from '@/features/scheduling/api';
import { meetingLabel } from '@/features/scheduling/MeetingTopic';
import { RequestBadge } from '@/features/scheduling/RequestBadge';
import { MeetingDialogHost } from '@/features/scheduling/MeetingDialogHost';
import { useMeetingToast } from '@/features/scheduling/useMeetingToast';
import { useNow } from '@/features/home/api';
import { fillSlots, trendWindow } from '@/domain/activity/trends';
import { formatDate } from '@/lib/format';
import { SERVICE_SHORT_LABELS, SERVICES } from '@/lib/services';
import { friendlyError, useInviteClient, usePendingServiceRequests, type ClientRow } from './api';
import { ServiceRequestRows } from './ServiceRequests';
import { clientOverview, inviteExpired, STATUS_LABELS, type ClientOverview } from './clientTable';
import type { ServiceKind } from '@/domain/programs/contract';

type FollowUp = 'notInvited' | 'inviteUnaccepted';

const FOLLOW_UP_COPY: Record<FollowUp, { title: string; description: string }> = {
  notInvited: {
    title: 'Not invited yet',
    description: 'These clients have no account yet. You can prepare their programs before inviting them.',
  },
  inviteUnaccepted: {
    title: 'Awaiting acceptance',
    description: 'Invited, but they haven’t signed in yet. Resending sends a fresh link.',
  },
};

/** How many latest unread items the clients page lists. */
const LATEST_REVIEWS = 3;

/** "Friday, December 4" beside the Overview heading; the record count moved to the page subtitle (decision 0086). */
const OVERVIEW_DATE = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const SESSION_TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
/** Today's next meetings shown before "+N more today". */
const UPCOMING_LIMIT = 3;

/** Unread activity and its latest items share one entry point above the roster. */
function ToReviewPanel() {
  const unread = useUnreadCount();
  const latest = useLatestUnread(LATEST_REVIEWS);
  const now = new Date(useNow(60_000));
  const from = { backTo: '/coach/clients', backLabel: 'Clients' };
  const count = unread.data;

  return (
    <section aria-labelledby="clients-to-review" className="flex min-h-40 min-w-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="clients-to-review" className="text-sm text-muted">To review</h3>
        <TextLink to="/coach/reviews" className="-my-3">View all</TextLink>
      </div>
      <Alert visible={!!(unread.error || latest.error)} title="Could not load activity">{friendlyError(unread.error ?? latest.error)}</Alert>
      <div className="flex flex-1 flex-wrap items-end gap-x-5 gap-y-3">
        {count !== undefined ? (
          <div className="min-w-0">
            <p className="text-6xl font-light leading-none tracking-[-0.06em] wrap-anywhere tabular-nums @4xl:text-7xl">{count.toLocaleString()}</p>
            <p className="mt-1.5 text-sm text-muted">Unread activity</p>
          </div>
        ) : unread.isPending ? (
          <LoadingRegion label="Loading unread count">
            <Skeleton className="h-12 w-20" /><SkeletonText width="w-24" className="mt-2" />
          </LoadingRegion>
        ) : null}
        {latest.isPending ? (
          <LoadingRegion label="Loading recent activity" className="min-w-0 flex-1 basis-56">
            <SkeletonRows count={LATEST_REVIEWS} leading="avatar" divided />
          </LoadingRegion>
        ) : latest.data?.length ? (
          <ul className="min-w-0 flex-1 basis-56 divide-y divide-line">
            {latest.data.map((item) => <ActivityRow key={item.id} clientId={item.clientId} item={item} from={from} review={item} previewNow={now} />)}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

/** Today's next few meetings across the coach's clients (decisions 0026, 0039). Rows open the meeting here, without leaving the page. */
function UpcomingSessionsPanel() {
  const meetings = useMeetingsToday();
  const now = useNow(60_000);
  const [openMeeting, setOpenMeeting] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const toast = useMeetingToast();
  // The API returns today's meetings in start-time order, including any that span midnight.
  const today = (meetings.data ?? []).filter((meeting) =>
    meeting.status === 'scheduled' && Date.parse(meeting.startsAt) + meeting.durationMinutes * 60_000 > now);
  const visible = today.slice(0, UPCOMING_LIMIT);

  return (
    <section aria-labelledby="clients-upcoming" className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="clients-upcoming" className="text-sm text-muted">Upcoming today</h3>
        <TextLink to="/coach/meetings" className="-my-3">View calendar</TextLink>
      </div>
      {meetings.isPending ? <LoadingRegion label="Loading meetings"><MeetingRowsSkeleton count={UPCOMING_LIMIT} dayColumn={false} /></LoadingRegion> : null}
      <Alert visible={!!meetings.error} title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
      {meetings.data && today.length === 0 ? <AllClear title="No upcoming meetings." detail="The rest of the day is clear." /> : null}
      {visible.length ? <UpcomingMeetingList meetings={visible} onOpen={setOpenMeeting} /> : null}
      {today.length > visible.length ? (
        <Button variant="ghost-gold" size="compact" className="mt-1" aria-haspopup="dialog" onClick={() => setShowAll(true)}>
          +{today.length - visible.length} more today
        </Button>
      ) : null}
      {showAll ? (
        <Dialog title="Upcoming today" onClose={() => setShowAll(false)}>
          <DialogBody>
            {today.length ? <UpcomingMeetingList meetings={today} onOpen={setOpenMeeting} />
              : <AllClear title="No upcoming meetings." detail="The rest of the day is clear." />}
          </DialogBody>
        </Dialog>
      ) : null}
      {openMeeting ? (
        <MeetingDialogHost key={openMeeting} meetingId={openMeeting} onClose={() => setOpenMeeting(null)}
          onSaved={(message, options) => {
            setOpenMeeting(null);
            // The confirmation and its Undo action need to be available outside the modal.
            setShowAll(false);
            toast.show(message, options);
          }} />
      ) : null}
      {toast.element}
    </section>
  );
}

function UpcomingMeetingList({ meetings, onOpen }: { meetings: readonly Meeting[]; onOpen: (id: string) => void }) {
  return (
    <ul>
      {meetings.map((meeting) => (
        <li key={meeting.id} className="@container">
          <button type="button" aria-haspopup="dialog" onClick={() => onOpen(meeting.id)}
            className="row-link group flex min-h-11 w-full min-w-0 items-center gap-3 rounded-card px-2 py-2 text-left hover:bg-surface-raised">
            <span aria-hidden className="w-1 shrink-0 self-stretch rounded-full bg-gold" />
            <time dateTime={meeting.startsAt} className="w-16 shrink-0 text-sm tabular-nums text-text">{SESSION_TIME.format(new Date(meeting.startsAt))}</time>
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1 @lg:flex-row @lg:items-center @lg:gap-3">
              <span className="w-full min-w-0 @lg:w-auto @lg:flex-1">
                <span className="block truncate text-sm font-medium">{meeting.clientName}</span>
                <span className="block truncate text-xs text-muted">
                  {[`${meeting.durationMinutes} min`, meetingLabel(meeting), meeting.scheduleId ? '↻ Repeating' : 'One-off'].join(' · ')}
                </span>
              </span>
              <RequestBadge request={meeting.request} />
            </span>
            <span aria-hidden className="text-xs text-muted group-hover:text-text">→</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const OVERVIEW_GRID = 'grid min-w-0 gap-3 @md:grid-cols-2 @3xl:grid-cols-4';
const WIDE_CARD = '@3xl:col-span-2';
const REVIEW_CARD = 'flex min-h-40 flex-col @md:col-span-2';
const FOLLOW_UP_KINDS: readonly FollowUp[] = ['notInvited', 'inviteUnaccepted'];

/** Recent Activity feed items across the same clients the viewer can access in Activity. */
function ClientActivityPanel() {
  const day = new Date(useNow(60_000)).toDateString();
  const window = useMemo(() => trendWindow('week', new Date(day)), [day]);
  const stats = useActivityStats(window);
  const data = stats.isPlaceholderData ? undefined : stats.data;

  return (
    <section aria-labelledby="clients-activity" className="flex flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h3 id="clients-activity" className="text-sm text-muted">Client activity</h3>
          <span className="text-xs text-muted">Last 7 days</span>
        </div>
        <TextLink to="/coach/reviews" className="-my-3">View activity</TextLink>
      </div>
      <Alert visible={!!stats.error} title="Could not load client activity">{friendlyError(stats.error)}</Alert>
      {stats.isPending || stats.isPlaceholderData ? (
        <LoadingRegion label="Loading client activity" className="mt-3">
          <SkeletonText size="lg" width="w-24" className="mb-2" />
          <Skeleton className="h-[4.5rem]" />
        </LoadingRegion>
      ) : null}
      {data && data.total > 0 ? (
        <>
          <p className="mb-3 mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-normal leading-none tracking-[-0.05em] tabular-nums">{data.total.toLocaleString()}</span>
            <span className="text-xs text-muted">{data.total === 1 ? 'activity item' : 'activity items'}</span>
          </p>
          <ColumnTrend size="compact" slots={window.slots} counts={fillSlots(window.slots, data.buckets)}
            noun="activity item" caption="Client activity items per day over the last 7 days" slotHeading="Day" />
        </>
      ) : data ? <p className="mt-3 text-sm text-muted">No client activity in the last 7 days.</p> : null}
    </section>
  );
}

/**
 * Decoration for the space under the Invitations rows: an envelope blown along a dotted trail
 * with one loop. Static; it grows into whatever height the row leaves and stays small on phones.
 */
function MailInFlight() {
  return (
    <div aria-hidden className="relative mt-3 min-h-12 flex-1 opacity-60">
      <svg viewBox="0 0 191 56" preserveAspectRatio="xMidYMax meet" className="absolute inset-0 size-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 50C40 49 70 44 86 31C98 21 93 8 83 12C73 16 78 33 100 33C120 33 134 28 146 24"
          className="mail-trail stroke-muted/60" strokeWidth={1.6} strokeDasharray="0 5" />
        {/* Drawn around its centre, then tilted and skewed. Top and bottom bow the same way, a slight flex in the wind. */}
        <g transform="translate(170 22) rotate(-14) skewX(-8)" strokeWidth={1.5} className="stroke-muted opacity-35">
          {/* Opaque strokes faded as one group, so crossings don't stack into brighter spots. */}
          <path d="M-17-11Q0-14 17-11L17 11Q0 8-17 11Z" className="fill-surface" />
          <path d="M-17-11Q-8-4 0 1Q8-4 17-11" />
        </g>
      </svg>
    </div>
  );
}

/** Account and enrollment summaries over the same records the viewer can see in the roster. */
/** Each service keeps its colour wherever it is charted (decision 0087). */
const SERVICE_SWATCH: Record<ServiceKind, string> = {
  personal_training: 'bg-service-pt',
  mesocycle: 'bg-service-meso',
  nutrition: 'bg-service-nutrition',
};

/**
 * Live enrollments per service, with one stacked bar of their split underneath (decision 0087).
 * The rows double as the bar's legend; a row filters All clients by that service.
 */
function ServicesPanel({ overview, onService }: { overview: ClientOverview; onService: (service: ServiceKind) => void }) {
  const enrollments = SERVICES.reduce((sum, service) => sum + overview.services[service], 0);
  const share = (count: number) => (enrollments ? Math.round((count / enrollments) * 100) : 0);
  const summary = SERVICES.map((service) => `${SERVICE_SHORT_LABELS[service]} ${overview.services[service]}`).join(', ');
  return (
    <section aria-labelledby="clients-services" className="flex flex-1 flex-col">
      <h3 id="clients-services" className="text-sm text-muted">Services</h3>
      <ul className="-mx-2 mb-3 mt-1.5 grid">
        {SERVICES.map((service) => {
          const count = overview.services[service];
          const paused = overview.pausedServices[service];
          return (
            <li key={service}>
              <button type="button" onClick={() => onService(service)}
                className="row-link flex min-h-7 w-full items-center gap-2.5 rounded-inner px-2 text-left text-sm hover:bg-surface-raised pointer-coarse:min-h-11">
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${SERVICE_SWATCH[service]}`} />
                <span className="min-w-0 flex-1 truncate">{SERVICE_SHORT_LABELS[service]}</span>
                {paused ? <span className="text-xs text-muted">{paused.toLocaleString()} paused</span> : null}
                <span className="font-semibold tabular-nums">{count.toLocaleString()}</span>
                <span className="sr-only">, {share(count)}% of enrollments. Show these clients in All clients</span>
              </button>
            </li>
          );
        })}
      </ul>
      {/* Pinned to the card's bottom. 2px surface gaps between segments; the track's rounding gives the bar its rounded ends. */}
      <div role="img" aria-label={`Enrollments by service: ${summary}`} className={`mt-auto flex h-2.5 gap-0.5 overflow-hidden rounded-full ${enrollments ? '' : 'bg-line'}`}>
        {enrollments ? SERVICES.filter((service) => overview.services[service] > 0).map((service) => (
          <span key={service} className={`h-full ${SERVICE_SWATCH[service]}`} style={{ flexGrow: overview.services[service] }}
            title={`${SERVICE_SHORT_LABELS[service]}: ${overview.services[service]} of ${enrollments} (${share(overview.services[service])}%)`} />
        )) : null}
      </div>
      <p className="mt-2 text-xs text-muted">
        {enrollments.toLocaleString()} {enrollments === 1 ? 'enrollment' : 'enrollments'} · {overview.total.toLocaleString()} {overview.total === 1 ? 'client' : 'clients'}
      </p>
    </section>
  );
}

export function ClientsOverview({ rows, canInvite, onService }: { rows: ClientRow[]; canInvite: boolean; onService: (service: ServiceKind) => void }) {
  const overview = useMemo(() => clientOverview(rows), [rows]);
  const now = useNow(60_000);
  // Keep the list the dialog opened with, so an invitation doesn't remove the client mid-action.
  const [open, setOpen] = useState<{ kind: FollowUp; ids: string[] } | null>(null);

  return (
    <div className="mb-8">
      <section aria-labelledby="clients-overview">
        <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="clients-overview" className="flex items-center gap-2 text-base font-semibold"><SectionTitle icon={<OverviewIcon />}>Overview</SectionTitle></h2>
          <p className="text-sm text-muted">{OVERVIEW_DATE.format(new Date(now))}</p>
        </div>
        <div className={OVERVIEW_GRID}>
          <Panel tone="feature" className={REVIEW_CARD}><ToReviewPanel /></Panel>
          <Panel padding="sm" className="flex flex-col"><ServicesPanel overview={overview} onService={onService} /></Panel>
          <Panel padding="sm" className="flex flex-col">
            <section aria-labelledby="clients-follow-up" className="flex flex-1 flex-col">
              <h3 id="clients-follow-up" className="text-sm text-muted">Invitations</h3>
              {overview.notInvited.length || overview.inviteUnaccepted.length ? (
                <ul className="mt-2 divide-y divide-line">
                  {FOLLOW_UP_KINDS.map((kind) => {
                    const list = overview[kind];
                    return list.length ? (
                      <li key={kind}>
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setOpen({ kind, ids: list.map((row) => row.id) })}
                          className="row-link flex min-h-11 w-full items-center gap-2 rounded-inner px-2 text-left text-sm text-text hover:bg-surface-raised"
                        >
                          <span className="font-semibold tabular-nums">{list.length.toLocaleString()}</span>
                          <span className="flex-1">{FOLLOW_UP_COPY[kind].title}</span>
                          <StepIcon direction="next" />
                        </button>
                      </li>
                    ) : null;
                  })}
                </ul>
              ) : <p className="mt-2 text-sm text-muted">No invitations to follow up.</p>}
              <MailInFlight />
            </section>
          </Panel>
          <Panel className={WIDE_CARD}><UpcomingSessionsPanel /></Panel>
          <Panel className={`${WIDE_CARD} flex flex-col`}><ClientActivityPanel /></Panel>
        </div>
      </section>
      {open ? <FollowUpDialog kind={open.kind} ids={open.ids} rows={rows} canInvite={canInvite} onClose={() => setOpen(null)} /> : null}
      <ServiceRequestsPanel />
    </div>
  );
}

export function ClientsOverviewSkeleton() {
  return (
    <div className="mb-8">
      <SkeletonText size="base" width="w-20" className="mb-3" />
      <div className={OVERVIEW_GRID}>
        <Panel tone="feature" className={REVIEW_CARD}>
          <SkeletonText width="w-24" />
          <div><Skeleton className="h-12 w-28" /><SkeletonText width="w-28" className="mt-2" /></div>
        </Panel>
        <Panel padding="sm"><SkeletonText width="w-16" /><SkeletonText lines={3} className="mt-2.5" /></Panel>
        <Panel padding="sm"><SkeletonText width="w-24" /><SkeletonText size="xl" width="w-12" className="mt-1" /></Panel>
        <Panel className={WIDE_CARD}>
          <SkeletonText size="xs" width="w-24" className="mb-2" />
          <MeetingRowsSkeleton count={UPCOMING_LIMIT} dayColumn={false} />
        </Panel>
        <Panel className={WIDE_CARD}>
          <SkeletonText size="xs" width="w-24" className="mb-2" />
          <SkeletonText size="lg" width="w-24" className="mb-2" />
          <Skeleton className="h-[4.5rem]" />
        </Panel>
      </div>
    </div>
  );
}

/**
 * Pending service requests across the coach's clients (decision 0044): their own row under the
 * activity and meetings, scrolling sideways, with ‹ › to reveal more.
 */
function ServiceRequestsPanel() {
  const requests = usePendingServiceRequests();
  const list = requests.data ?? [];
  // While the row folds away after the last answer, it keeps showing the cards it had.
  const lastShown = useRef(list);
  if (list.length) lastShown.current = list;
  const shown = list.length ? list : lastShown.current;
  const empty = list.length === 0;
  const strip = useScrollStrip(shown.length);

  if (requests.error) return <Alert className="mb-5" title="Could not load service requests">{friendlyError(requests.error)}</Alert>;
  // Nothing until the first answer, so an empty list never flashes in; it mounts already in place.
  if (!requests.data) return null;
  return (
    // Hidden with no requests. Answering the last one folds the row and the content below moves up.
    <div className="collapsible" data-collapsed={empty || undefined} inert={empty}>
      <div className="min-h-0 min-w-0 overflow-hidden">
        <section aria-labelledby="clients-service-requests" className="mt-6 w-full min-w-0 max-w-full">
          <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
            <h2 id="clients-service-requests" className="text-xs font-medium text-muted">
              Service requests{list.length ? <span className="ml-2 text-gold-fg">{list.length} waiting</span> : null}
            </h2>
            <ScrollStripButtons strip={strip} backLabel="Show earlier requests" forwardLabel="Show more requests" />
          </div>
          {shown.length ? <ServiceRequestRows requests={shown} showClient strip={strip} /> : null}
        </section>
      </div>
    </div>
  );
}

function FollowUpDialog({
  kind,
  ids,
  rows,
  canInvite,
  onClose,
}: {
  kind: FollowUp;
  ids: string[];
  rows: ClientRow[];
  canInvite: boolean;
  onClose: () => void;
}) {
  const copy = FOLLOW_UP_COPY[kind];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const clients = ids.map((id) => byId.get(id)).filter((r): r is ClientRow => r !== undefined);
  const [copied, setCopied] = useState(false);

  async function copyEmails() {
    try {
      await navigator.clipboard.writeText(clients.map((c) => c.email).join(', '));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Dialog
      title={`${copy.title} (${clients.length})`}
      description={copy.description}
      onClose={onClose}
      footer={
        <Button variant={copied ? 'primary' : 'secondary'} onClick={copyEmails} aria-live="polite">
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy emails'}
        </Button>
      }
    >
      <ul className="divide-y divide-line">
        {clients.map((client) => (
          <li key={client.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-surface-raised px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <Link to={`/coach/clients/${client.id}`} className="font-medium text-text">
                <span className="link link--bare">{client.full_name}</span>
              </Link>
              <a href={`mailto:${client.email}`} className="block truncate text-sm text-muted hover:text-text">
                {client.email}
              </a>
              <p className="text-xs text-muted">
                Added {formatDate(client.created_at)}
                {inviteExpired(client) ? <span className="text-danger"> · Invite link expired</span> : null}
              </p>
            </div>
            {canInvite ? <InviteButton client={client} /> : null}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Each row owns its request so several invitations can be in flight and report separately. */
function InviteButton({ client }: { client: ClientRow }) {
  const invite = useInviteClient();
  if (invite.isSuccess) {
    return (
      <p role="status" className="text-sm text-success">
        {invite.data?.status === 'resent' ? 'Invitation resent' : 'Invitation sent'}
      </p>
    );
  }
  if (client.status === 'active' || client.status === 'disabled') {
    return <p className="text-sm text-muted">{STATUS_LABELS[client.status]}</p>;
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" className="min-h-10" busy={invite.isPending} onClick={() => invite.mutate(client.id)}>
        {invite.isPending ? null : <SendIcon />}
        {client.status === 'invited' ? 'Resend invite' : 'Send invite'}
      </Button>
      {invite.error ? (
        <p role="alert" className="max-w-56 text-right text-xs text-danger">
          {friendlyError(invite.error)}
        </p>
      ) : null}
    </div>
  );
}
