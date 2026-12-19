import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useViewer } from '@/app/auth';
import { Avatar } from '@/components/Avatar';
import { Dialog } from '@/components/Dialog';
import { STRIP_ITEM, ScrollStripButtons, ScrollStripList, useScrollStrip } from '@/components/ScrollStrip';
import { ArrowUpRightIcon, CalendarIcon, OverviewIcon, PencilIcon, PlusIcon, StepIcon, TodoIcon } from '@/components/icons';
import { useClient, useClientPhoto } from '@/features/clients/api';
import { programPath } from '@/features/programs/CurrentProgram';
import { SERVICE_SHORT_LABELS } from '@/lib/services';
import { Checkbox, SegmentedControl } from '@/components/controls';
import { Alert, Badge, Breadcrumb, Button, ButtonLink, PageHeader, Panel, SectionTitle } from '@/components/ui';
import { LoadingRegion, SkeletonText, SkeletonHeader } from '@/components/Skeleton';
import { timeOffOn } from '@/domain/scheduling/availability';
import { meetingConflicts, type MeetingConflict } from '@/domain/scheduling/conflicts';
import { clockTime, DEFAULT_MINUTES, monthDefaultStart, SNAP_MINUTES } from '@/domain/scheduling/calendarCreate';
import { CALENDAR_VIEWS, countdown, dayWindows, stepDate, viewDays, type CalendarView } from '@/domain/scheduling/calendar';
import { addDays, zonedDateTime, zonedToInstant } from '@/domain/scheduling/pattern';
import { capitalize } from '@/lib/format';
import {
  schedulingError, useAvailabilityWindows, useMeeting, useMeetingsBetween, useMeetingsNeedingAttendance, useMyAvailability, usePendingMeetingRequests,
  useRecordAttendance, type Meeting,
} from './api';
import { MeetingCardSkeleton, MeetingRowsSkeleton } from './MeetingSkeletons';
import { AvailabilityExceptions } from './AvailabilityExceptions';
import { MeetingDialogHost } from './MeetingDialogHost';
import { CalendarMeetingDialog } from './CalendarMeetingDialog';
import { calendarTitle, MonthGrid, TimeGrid } from './CalendarGrids';
import { ConflictCard } from './ConflictCard';
import type { MeetingStart } from './formFrame';
import type { SavedOptions } from '@/components/Toast';
import { RecordAttendance } from './RecordAttendance';
import { meetingLabel } from './MeetingTopic';
import { RequestBadge } from './RequestBadge';
import { sessionDay, sessionMoment, sessionRange, sessionTime, todayIn, zoneLabel } from './time';
import { isCancelled, useHideCancelled } from './useHideCancelled';
import { useMeetingToast } from './useMeetingToast';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const UPCOMING_COUNT = 4;

/**
 * Opens a meeting's full dialog on this page (`?meeting=`), keeping the calendar's view and date
 * behind it. The dialog links to the client's page.
 */
function useMeetingHref() {
  const [params] = useSearchParams();
  return (id: string) => {
    const next = new URLSearchParams(params);
    next.set('meeting', id);
    return `?${next}`;
  };
}

const clientNameOf = (meeting: Meeting) => meeting.clientName;

/** Re-renders every 30 seconds so the countdown and the "now" line stay current. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** "Friday, December 4" beside the Overview heading, in the coach's time zone. */
const overviewDate = (timeZone: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone }).format(new Date());

/**
 * Pending requests, upcoming meetings, and a month / week / day calendar.
 * Times are in the coach's own time zone.
 */
export function MeetingsPage() {
  const viewer = useViewer();
  if (viewer.isPending) {
    // The header and the Next meeting and Upcoming boxes, spaced like the page.
    return (
      <LoadingRegion label="Loading meetings" className="grid gap-8">
        <div className="-mb-6"><SkeletonHeader subtitle /></div>
        <div>
          <SkeletonText size="base" width="w-20" className="mb-3" />
          <div className="grid gap-5 md:grid-cols-2">
            <Panel tone="feature"><SkeletonText size="xs" width="w-24" className="mb-2" /><SkeletonText size="xl" width="w-44" className="mb-3" /><MeetingCardSkeleton actions={2} /></Panel>
            <Panel><SkeletonText size="xs" width="w-16" className="mb-2" /><MeetingRowsSkeleton count={UPCOMING_COUNT} /></Panel>
          </div>
        </div>
      </LoadingRegion>
    );
  }
  const timeZone = viewer.data?.timezone ?? 'UTC';
  return <MeetingsPageBody timeZone={timeZone} />;
}

/** The next 5-minute mark from now; any time can be chosen in the dialog. */
function nextMeetingStart(): MeetingStart {
  const step = SNAP_MINUTES * 60_000;
  return { startsAt: new Date(Math.ceil(Date.now() / step) * step), durationMinutes: DEFAULT_MINUTES };
}

function MeetingsPageBody({ timeZone }: { timeZone: string }) {
  const [params, setParams] = useSearchParams();
  const openMeeting = params.get('meeting');
  const [notice, setNotice] = useState<ReactNode>('');
  const toast = useMeetingToast();
  const closeMeeting = () => setParams((p) => { p.delete('meeting'); return p; }, { replace: true });
  const [creating, setCreating] = useState<MeetingStart | null>(null);
  return (
    <div className="grid gap-8">
      {/* The page's 32px gap plus the header's own margin is too much; pulled back to 32px. */}
      <div className="-mb-6">
        <Breadcrumb current="Meetings" />
        <PageHeader
          title="Meetings"
          subtitle={`All your clients’ meetings. Times in ${zoneLabel(timeZone)}.`}
          actions={<Button size="compact" onClick={() => setCreating(nextMeetingStart())}><PlusIcon /> New meeting</Button>}
        />
      </div>
      {creating ? <CalendarMeetingDialog start={creating} timeZone={timeZone} onClose={() => setCreating(null)}
        onSaved={(message, options) => { setCreating(null); toast.show(message, options); }} /> : null}
      <Alert visible={!!notice} tone="success" onDismiss={() => setNotice('')} className="-mb-4">{notice}</Alert>
      {toast.element}
      {/* One grid cell, so Needs attention's spacing folds away with it. */}
      <div className="min-w-0">
        <section aria-labelledby="meetings-overview">
          {/* Like the Clients page's Overview heading (decision 0086). */}
          <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 id="meetings-overview" className="flex items-center gap-2 text-base font-semibold"><SectionTitle icon={<OverviewIcon />}>Overview</SectionTitle></h2>
            <p className="text-sm text-muted">{overviewDate(timeZone)}</p>
          </div>
          <AtAGlance timeZone={timeZone} />
        </section>
        <NeedsAttention timeZone={timeZone} />
      </div>
      <section aria-labelledby="meeting-calendar" className="min-w-0">
        <h2 id="meeting-calendar" className="mb-3 flex items-center gap-2 text-base font-semibold"><SectionTitle icon={<CalendarIcon />}>Calendar</SectionTitle></h2>
        <AttendanceBox timeZone={timeZone} />
        <MeetingCalendar timeZone={timeZone} onSaved={(message, options) => toast.show(message, options)} />
      </section>
      <AvailabilityExceptions timeZone={timeZone} onSaved={(message) => toast.show(message)} />
      {openMeeting ? (
        <MeetingDialogHost key={openMeeting} meetingId={openMeeting} onClose={closeMeeting}
          onSaved={(message, options) => { closeMeeting(); if (options?.toast) toast.show(message, options); else setNotice(message); }} />
      ) : null}
    </div>
  );
}

type PendingRequest = NonNullable<ReturnType<typeof usePendingMeetingRequests>['data']>[number];

/**
 * A boxed row inside Needs attention (owner request) that folds away smoothly when it empties
 * (.collapsible). Its spacing sits inside the fold, so the gap goes with it.
 */
function AttentionRow({ open, first, children }: { open: boolean; first: boolean; children: ReactNode }) {
  return (
    <div className="collapsible min-w-0" data-collapsed={!open || undefined} inert={!open}>
      <div className="min-h-0 min-w-0 overflow-hidden">
        <div className={first ? '' : 'pt-3'}><Panel>{children}</Panel></div>
      </div>
    </div>
  );
}

/**
 * Everything waiting on the coach, under one heading at the Overview's level: To-dos (reschedule and
 * cancellation requests, decision 0048), then Conflicts (decision 0063). Each on its own full-width
 * row, labelled by its small heading. A row with nothing in it folds away; with nothing in either,
 * the whole section does and Calendar moves up.
 */
function NeedsAttention({ timeZone }: { timeZone: string }) {
  const requests = usePendingMeetingRequests();
  const now = useNow();
  const meetings = useComingMeetings();
  const conflicts = useMemo(() => meetingConflicts(meetings.data ?? [], now), [meetings.data, now]);
  const hasRequests = !!requests.data?.length;
  const hasConflicts = conflicts.length > 0;
  const empty = !hasRequests && !hasConflicts;

  if (requests.error) return <Alert className="mt-8" title="Could not load meeting requests">{schedulingError(requests.error)}</Alert>;
  // Nothing until it answers, so an empty section never flashes in; it mounts already in place.
  if (!requests.data) return null;
  return (
    // Each list is its own box, like the Overview's cards; the heading separates them from the Overview.
    <div className="collapsible" data-collapsed={empty || undefined} inert={empty}>
      <div className="min-h-0 min-w-0 overflow-hidden">
        <section aria-labelledby="needs-attention" className="pt-8">
          <h2 id="needs-attention" className="mb-3 flex items-center gap-2 text-base font-semibold"><SectionTitle icon={<TodoIcon />}>Needs attention</SectionTitle></h2>
          <AttentionRow open={hasRequests} first>
            {hasRequests ? <MeetingRequests requests={requests.data} timeZone={timeZone} /> : null}
          </AttentionRow>
          <AttentionRow open={hasConflicts} first={!hasRequests}>
            {hasConflicts ? <MeetingConflicts conflicts={conflicts} timeZone={timeZone} /> : null}
          </AttentionRow>
        </section>
      </div>
    </div>
  );
}

/**
 * Record attendance in its box above the calendar, in the Calendar section (owner request). Always
 * mounted once loaded, so its Undo notice outlives the last row; it folds away when nothing is left
 * and comes back the same way on Undo.
 */
function AttendanceBox({ timeZone }: { timeZone: string }) {
  const attendance = useMeetingsNeedingAttendance();
  const meetingHref = useMeetingHref();
  // Whether Record attendance has anything left on screen. It says so itself once a recorded row has
  // faded and slid away, so the box folds only after that. Until then, the server's list decides.
  const [attendanceEmpty, setAttendanceEmpty] = useState<boolean | null>(null);
  const empty = attendanceEmpty ?? !attendance.data?.length;

  if (attendance.error) return <Alert className="mb-4" title="Could not load meetings that need attendance">{schedulingError(attendance.error)}</Alert>;
  if (!attendance.data) return null;
  return (
    <div className="collapsible min-w-0" data-collapsed={empty || undefined} inert={empty}>
      <div className="min-h-0 min-w-0 overflow-hidden">
        {/* The gap to the calendar sits inside the fold, so it goes with the box. */}
        <div className="pb-4">
          <Panel>
            <RecordAttendance meetings={attendance.data} timeZone={timeZone} meetingHref={meetingHref} onEmptyChange={setAttendanceEmpty} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

/**
 * Pending reschedule and cancellation requests, soonest meeting first: one sideways strip of cards
 * with ‹ ›, like the Clients page's service requests. Cards open the meeting.
 */
function MeetingRequests({ requests, timeZone }: { requests: PendingRequest[]; timeZone: string }) {
  const meetingHref = useMeetingHref();
  const strip = useScrollStrip(requests.length);
  return (
    <section aria-labelledby="meeting-todos" className="min-w-0">
      {/* As tall as the label, like the other boxes' headings; the ‹ › buttons overhang into the margin. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="meeting-todos" className="text-sm text-muted">
          To-dos<span className="ml-2 text-gold-fg">{requests.length} waiting</span>
        </h3>
        <div className="-my-1.5"><ScrollStripButtons strip={strip} backLabel="Show earlier requests" forwardLabel="Show more requests" /></div>
      </div>
      <ScrollStripList strip={strip} fade="surface">
        {requests.map((meeting) => {
          const { request } = meeting;
          return (
            <li key={request.id} className={STRIP_ITEM}>
              <Link to={meetingHref(meeting.id)}
                className="row-link group flex w-full min-w-0 items-start gap-3 rounded-card bg-surface-raised px-4 py-3.5 transition-colors hover:bg-surface-selected">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="min-w-0 truncate text-sm font-medium text-text">{meeting.clientName}</span>
                    <Badge tone="gold">{request.kind === 'reschedule' ? 'Reschedule request' : 'Cancellation request'}</Badge>
                  </span>
                  <span className="mt-1 block text-xs text-muted">{sessionMoment(meeting.startsAt, timeZone)} · {meetingLabel(meeting)}</span>
                  {request.preferredStartsAt ? <span className="mt-0.5 block text-xs text-muted">Prefers {sessionMoment(request.preferredStartsAt, timeZone)}</span> : null}
                  {request.message.trim() ? <span className="mt-2.5 line-clamp-2 break-words text-xs leading-relaxed text-muted">“{request.message}”</span> : null}
                </span>
                <span aria-hidden className="pt-0.5 text-xs text-muted group-hover:text-text">→</span>
              </Link>
            </li>
          );
        })}
      </ScrollStripList>
    </section>
  );
}

/**
 * The next 100 days of meetings, from the start of the current hour, so every visit within the hour
 * shares one cached query and the page opens on the last answer while it refreshes. Meetings that
 * started earlier still overlap. At a glance and Conflicts share it.
 */
function useComingMeetings() {
  const [from] = useState(() => new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS));
  const range = useMemo(() => ({ from, to: new Date(from.getTime() + 100 * DAY_MS) }), [from]);
  return useMeetingsBetween(range.from, range.to);
}

/**
 * Overlapping meetings for the same coach in the next 100 days (decision 0063), one card per
 * conflict with each meeting linking to its dialog.
 */
function MeetingConflicts({ conflicts, timeZone }: { conflicts: MeetingConflict<Meeting>[]; timeZone: string }) {
  const meetingHref = useMeetingHref();
  // Coach names matter only when the list spans coaches, as it can for an administrator.
  const coaches = new Set(conflicts.map((conflict) => conflict.coachId)).size;
  // One sideways row with ‹ ›, like To-dos (owner request), so the box stays one card tall.
  const strip = useScrollStrip(conflicts.length);
  return (
    <section aria-labelledby="meeting-conflicts" className="min-w-0">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 id="meeting-conflicts" className="flex items-center gap-2 text-sm text-muted">
          Conflicts
          <span className="text-danger">{conflicts.length} {conflicts.length === 1 ? 'overlap' : 'overlaps'}</span>
        </h3>
        <div className="-my-1.5"><ScrollStripButtons strip={strip} backLabel="Show earlier conflicts" forwardLabel="Show more conflicts" /></div>
      </div>
      <p className="mb-4 text-xs text-muted/70">Meetings with the same coach at the same time. Move or cancel one to clear it.</p>
      <ScrollStripList strip={strip} fade="surface">
        {conflicts.map((conflict) => (
          // A little wider than STRIP_ITEM, so the day and overlap time fit on one line.
          <li key={conflict.meetings.map((m) => m.id).join(':')} className="flex w-80 max-w-[85%] shrink-0">
            <ConflictCard conflict={conflict} timeZone={timeZone} showCoach={coaches > 1} meetingHref={meetingHref} />
          </li>
        ))}
      </ScrollStripList>
    </section>
  );
}

function AtAGlance({ timeZone }: { timeZone: string }) {
  const now = useNow();
  const meetings = useComingMeetings();
  const meetingHref = useMeetingHref();
  const scheduled = (meetings.data ?? []).filter((m) => m.status === 'scheduled');
  const running = scheduled.find((m) => new Date(m.startsAt).getTime() <= now && new Date(m.startsAt).getTime() + m.durationMinutes * 60_000 > now);
  const ahead = scheduled.filter((m) => new Date(m.startsAt).getTime() > now);
  const next = ahead[0];
  const wait = next ? countdown(now, new Date(next.startsAt).getTime()) : null;
  const today = zonedDateTime(new Date(now), timeZone).date;
  const moreToday = ahead.slice(UPCOMING_COUNT).filter((m) => zonedDateTime(m.startsAt, timeZone).date === today).length;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Panel tone="feature">
        <section aria-labelledby="next-meeting" className="min-w-0">
          <h3 id="next-meeting" className="mb-2 text-sm text-muted">Next meeting</h3>
          {meetings.isPending ? (
            <LoadingRegion label="Loading meetings">
              <SkeletonText size="xl" width="w-44" className="mb-3" />
              <MeetingCardSkeleton actions={2} />
            </LoadingRegion>
          ) : null}
          <Alert visible={!!meetings.error} title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
          {running ? (
            <div role="status" aria-live="polite">
              <p className="text-2xl font-semibold leading-tight text-text">Join meeting with {running.clientName}</p>
              <NextMeetingCard meeting={running} timeZone={timeZone} />
            </div>
          ) : null}
          {meetings.data && next && !running ? (
            <div role="status" aria-live="polite">
              <p className="text-2xl font-semibold leading-tight text-text">{wait === 'less than a minute' ? 'In less than a minute' : `In ${wait}`}</p>
              <NextMeetingCard meeting={next} timeZone={timeZone} />
            </div>
          ) : null}
          {meetings.data && !next ? <p className="text-sm text-muted">No meetings scheduled in the next 100 days.</p> : null}
        </section>
      </Panel>
      <Panel>
        <section aria-labelledby="upcoming-meetings" className="min-w-0">
          <h3 id="upcoming-meetings" className="mb-2 text-sm text-muted">Upcoming</h3>
          {meetings.isPending ? <LoadingRegion label="Loading upcoming meetings"><MeetingRowsSkeleton count={UPCOMING_COUNT} /></LoadingRegion> : null}
          {meetings.data && ahead.length === 0 ? <p className="text-sm text-muted">Nothing upcoming.</p> : null}
          <ul>
            {ahead.slice(0, UPCOMING_COUNT).map((meeting) => (
              <li key={meeting.id} className="@container">
                <Link to={meetingHref(meeting.id)} className="row-link group flex min-h-11 min-w-0 items-center gap-3 rounded-card py-2 pl-2 pr-2 hover:bg-surface-raised">
                  <span aria-hidden className="w-1 shrink-0 self-stretch rounded-full bg-gold" />
                  <span className="w-24 shrink-0 text-sm">
                    <span className="block font-medium">{sessionDay(meeting.startsAt, timeZone)}</span>
                    <span className="block tabular-nums text-muted">{sessionTime(meeting.startsAt, timeZone)}</span>
                  </span>
                  {/* Narrow rows put the badge under the details, so the name keeps its room. */}
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1 @lg:flex-row @lg:items-center @lg:gap-3">
                    <span className="w-full min-w-0 @lg:w-auto @lg:flex-1">
                      <span className="block truncate text-sm font-medium">{meeting.clientName}</span>
                      <span className="block truncate text-xs text-muted">{meeting.durationMinutes} min · {meetingLabel(meeting)}</span>
                    </span>
                    <RequestBadge request={meeting.request} />
                  </span>
                  <span aria-hidden className="text-xs text-muted group-hover:text-text">→</span>
                </Link>
              </li>
            ))}
          </ul>
          {moreToday > 0 ? <p className="mt-1 pl-2 text-xs text-muted">+{moreToday} more {moreToday === 1 ? 'meeting' : 'meetings'} today</p> : null}
        </section>
      </Panel>
    </div>
  );
}

const MEETING_STATUS: Record<Meeting['status'], { label: string; tone: 'neutral' | 'gold' | 'danger' | 'success' } | null> = {
  scheduled: null,
  completed: { label: 'Attended', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  late_cancelled: { label: 'Late cancellation', tone: 'danger' },
  no_show: { label: 'No-show', tone: 'danger' },
};

/** Who, when, what a meeting is about, and its programs; shared by the next-meeting card and the calendar preview. */
function MeetingSummary({ meeting, timeZone }: { meeting: Meeting; timeZone: string }) {
  const client = useClient(meeting.clientId);
  const photo = useClientPhoto(client.data?.auth_user_id);
  const programs = meeting.programs.filter((p) => p.programId);
  const notes = [meeting.patternNotes, meeting.notes].filter(Boolean).join('\n\n');
  const status = MEETING_STATUS[meeting.status];
  return (
    <>
      <div className="flex items-start gap-3">
        <Link to={`/coach/clients/${meeting.clientId}`} aria-label={`Open ${meeting.clientName}`} className="shrink-0">
          <Avatar url={photo.data} name={meeting.clientName} className="size-12" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/coach/clients/${meeting.clientId}`} className="font-semibold text-text hover:text-gold-fg">{meeting.clientName}</Link>
          <p className={`text-sm ${status && meeting.status !== 'completed' ? 'text-muted line-through' : ''}`}>{sessionDay(meeting.startsAt, timeZone)} · {sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)}</p>
          <p className="mt-0.5 text-xs text-muted">
            {[`${meeting.durationMinutes} min`, meetingLabel(meeting), meeting.scheduleId ? '↻ Repeating' : 'One-off', meeting.billable ? '' : 'Not billed'].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {status ? <Badge tone={status.tone}>{status.label}</Badge> : null}
          {meeting.request?.status === 'pending' ? <Badge tone="gold">{meeting.request.kind === 'cancel' ? 'Cancellation requested' : 'Reschedule requested'}</Badge> : null}
        </span>
      </div>
      {programs.length ? (
        <ul className="mt-3 grid gap-1.5">
          {programs.map((p) => (
            <li key={p.service}>
              <Link to={programPath(meeting.clientId, { id: p.programId!, service: p.service })} title={p.title ?? undefined}
                className="group flex min-h-10 min-w-0 items-center gap-2 rounded-card bg-text/5 px-3 text-sm transition-colors hover:bg-text/10">
                <span className="shrink-0 text-xs text-muted">{SERVICE_SHORT_LABELS[p.service]}</span>
                <span className="min-w-0 flex-1 truncate">{p.title?.trim() || 'Untitled program'}</span>
                <span className="text-muted group-hover:text-text"><ArrowUpRightIcon /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {meeting.cancellationReason ? <p className="mt-3 text-sm text-muted">Cancelled: “{meeting.cancellationReason}”</p> : null}
      {notes ? <p className="mt-3 line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted">{notes}</p> : null}
    </>
  );
}

const joinCall = (meeting: Meeting) => meeting.meetingUrl ? (
  <a href={meeting.meetingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gold px-4 text-sm font-semibold text-on-gold hover:bg-gold-hover">Join call<ArrowUpRightIcon /></a>
) : null;

/** The next meeting in detail, with links to the meeting, the client page and the call. */

function NextMeetingCard({ meeting, timeZone }: { meeting: Meeting; timeZone: string }) {
  const meetingHref = useMeetingHref();
  return (
    <div className="mt-3">
      <MeetingSummary meeting={meeting} timeZone={timeZone} />
      <div className="mt-3 flex flex-wrap gap-2">
        {joinCall(meeting)}
        {/* With a call link, Join call is the one gold button and Open meeting is quiet like Client page. */}
        <ButtonLink variant={meeting.meetingUrl ? 'ghost' : 'primary'} to={meetingHref(meeting.id)}>Open meeting</ButtonLink>
        <ButtonLink variant="ghost" to={`/coach/clients/${meeting.clientId}`}>Client page</ButtonLink>
      </div>
    </div>
  );
}

/**
 * A calendar meeting's preview. Once a meeting has started without attendance, it can be marked
 * Completed or No-show here (decision 0047); everything else happens in the full meeting dialog,
 * which opens on this page.
 */
function MeetingPreviewDialog({ meeting: snapshot, timeZone, onClose }: { meeting: Meeting; timeZone: string; onClose: () => void }) {
  // The live meeting, so the status updates in place after recording attendance.
  const live = useMeeting(snapshot.id);
  const meeting = live.data ?? snapshot;
  const record = useRecordAttendance();
  const meetingHref = useMeetingHref();
  const canRecord = meeting.status === 'scheduled' && new Date(meeting.startsAt).getTime() <= Date.now() && meeting.request?.status !== 'pending';
  return (
    <Dialog title="Meeting" onClose={() => { if (!record.isPending) onClose(); }} footer={<>
      {joinCall(meeting)}
      {canRecord ? <>
        <Button variant="secondary" className="text-danger!" busy={record.isPending && record.variables?.status === 'no_show'} disabled={record.isPending}
          onClick={() => record.mutate({ id: meeting.id, status: 'no_show' })}>No-Show</Button>
        <Button variant="secondary" busy={record.isPending && record.variables?.status === 'completed'} disabled={record.isPending}
          onClick={() => record.mutate({ id: meeting.id, status: 'completed' })}>Mark Completed</Button>
      </> : null}
      <ButtonLink variant="primary" to={meetingHref(meeting.id)} onClick={onClose}><PencilIcon />Edit meeting</ButtonLink>
    </>}>
      <div className="grid gap-3 p-5 sm:p-6">
        <MeetingSummary meeting={meeting} timeZone={timeZone} />
        <Alert visible={!!record.error} title="Not recorded">{schedulingError(record.error)}</Alert>
      </div>
    </Dialog>
  );
}

function MeetingCalendar({ timeZone, onSaved }: { timeZone: string; onSaved: (message: ReactNode, options?: SavedOptions) => void }) {
  const now = useNow();
  const today = todayIn(timeZone);
  // View and date live in the URL so reloads and back/forward keep the place.
  const [params, setParams] = useSearchParams();
  const view: CalendarView = CALENDAR_VIEWS.includes(params.get('view') as CalendarView) ? params.get('view') as CalendarView
    : typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? 'day' : 'week';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today;
  const go = (next: { view?: CalendarView; date?: string }) =>
    setParams((p) => { p.set('view', next.view ?? view); p.set('date', next.date ?? date); return p; }, { replace: true });
  const [hideCancelled, setHideCancelled] = useHideCancelled();
  const [preview, setPreview] = useState<Meeting | null>(null);
  // A new meeting from a click or drag on the calendar, or the New meeting button (decision 0066).
  const [creating, setCreating] = useState<MeetingStart | null>(null);
  const create = (day: string, minutes: number, durationMinutes = DEFAULT_MINUTES) =>
    setCreating({ startsAt: zonedToInstant(day, clockTime(minutes), timeZone), durationMinutes });

  const days = viewDays(view, date);
  const range = useMemo(() => ({
    from: zonedToInstant(days[0]!, '00:00', timeZone),
    to: zonedToInstant(addDays(days.at(-1)!, 1), '00:00', timeZone),
  }), [days[0], days.at(-1), timeZone]);
  const meetings = useMeetingsBetween(range.from, range.to);
  // Shade time outside the coach's availability (decision 0050), once they have set any.
  const availability = useMyAvailability();
  const windows = useAvailabilityWindows(range.from, range.to);
  const shade = !!availability.data && (availability.data.hours.length > 0 || availability.data.exceptions.some((x) => x.kind === 'extra_hours'));
  const available = useMemo(() => shade && windows.data ? new Map(days.map((day) => [day, dayWindows(windows.data, day, timeZone)])) : null,
    [shade, windows.data, days.join(), timeZone]);
  const timeOff = useMemo(() => new Set(days.filter((day) => timeOffOn(availability.data?.exceptions ?? [], day, timeZone))),
    [availability.data, days.join(), timeZone]);
  const visible = (meetings.data ?? []).filter((m) => !hideCancelled || !isCancelled(m));
  const byDay = useMemo(() => {
    const map = new Map<string, Meeting[]>();
    for (const meeting of visible) {
      const day = zonedDateTime(meeting.startsAt, timeZone).date;
      map.set(day, [...(map.get(day) ?? []), meeting]);
    }
    return map;
  }, [visible, timeZone]);

  const title = calendarTitle(view, date, days);

  return (
    // Labelled by the Calendar section around it.
    <div className="min-w-0">
      <div className="mt-2 mb-3 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => go({ date: today })}>Today</Button>
        <Button variant="secondary" onClick={() => setCreating(nextMeetingStart())}><PlusIcon /> New meeting</Button>
        <div className="flex">
          <Button variant="ghost" aria-label={`Previous ${view}`} className="px-1.5!" onClick={() => go({ date: stepDate(view, date, -1) })}><StepIcon direction="previous" /></Button>
          <Button variant="ghost" aria-label={`Next ${view}`} className="px-1.5!" onClick={() => go({ date: stepDate(view, date, 1) })}><StepIcon direction="next" /></Button>
        </div>
        {/* On phones the title moves above the view switcher so it stays on one line. */}
        {/* Never wraps its own text: with no min-w-0 it keeps its full width, so a narrow page moves it to the next row instead. */}
        <p className="hidden flex-1 whitespace-nowrap text-lg font-semibold sm:block" aria-live="polite">{title}</p>
        <Checkbox className="sm:mr-4" label="Hide cancelled" checked={hideCancelled} onChange={(event) => setHideCancelled(event.target.checked)} />
        <div className="flex w-full flex-col gap-1 sm:w-auto">
          <p className="text-lg font-semibold sm:hidden" aria-live="polite">{title}</p>
          <SegmentedControl label="Calendar view" size="md" optionClassName="flex-1 sm:flex-none" value={view} onChange={(option) => go({ view: option })}
            options={CALENDAR_VIEWS.map((option) => ({ value: option, label: capitalize(option) }))} />
        </div>
      </div>
      <Alert visible={!!meetings.error} className="mb-3" title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
      {view === 'month'
        ? <MonthGrid days={days} month={date.slice(0, 7)} today={today} byDay={byDay} timeOff={timeOff} timeZone={timeZone} label={clientNameOf} detail={meetingLabel} onDay={(day) => go({ view: 'day', date: day })} onMeeting={setPreview}
          onCreate={(day) => create(day, monthDefaultStart(available?.get(day)))} />
        : <TimeGrid days={days} today={today} byDay={byDay} available={available} timeZone={timeZone} now={now} label={clientNameOf} detail={meetingLabel} onDay={(day) => go({ view: 'day', date: day })} onMeeting={setPreview}
          onCreate={create} />}
      {available && view !== 'month' ? (
        <p className="mt-4 text-xs text-muted">Shaded times are outside your availability. Change your week in <Link to="/coach/profile" className="text-gold-fg underline underline-offset-2">Profile settings</Link>.</p>
      ) : null}
      {preview ? <MeetingPreviewDialog meeting={preview} timeZone={timeZone} onClose={() => setPreview(null)} /> : null}
      {creating ? <CalendarMeetingDialog start={creating} timeZone={timeZone} onClose={() => setCreating(null)}
        onSaved={(message, options) => { setCreating(null); onSaved(message, options); }} /> : null}
      {/* The grid shows empty days while the first load runs; this only tells screen readers. */}
      {meetings.isFetching && !meetings.data ? <p role="status" className="sr-only">Loading meetings</p> : null}
    </div>
  );
}

