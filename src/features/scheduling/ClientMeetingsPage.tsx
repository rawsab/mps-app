import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useViewer } from '@/app/auth';
import { Avatar } from '@/components/Avatar';
import { Checkbox, SegmentedControl } from '@/components/controls';
import { Dialog, DialogBody } from '@/components/Dialog';
import { CalendarIcon, HistoryIcon, StepIcon } from '@/components/icons';
import { Alert, Badge, Breadcrumb, Button, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonText } from '@/components/Skeleton';
import { CALENDAR_VIEWS, countdown, stepDate, viewDays, type CalendarView } from '@/domain/scheduling/calendar';
import { addDays, briefPattern, weekdayName, zonedDateTime, zonedToInstant } from '@/domain/scheduling/pattern';
import { useNextMeeting, useNow } from '@/features/home/api';
import { programServiceIcon, programServiceIconStyle } from '@/features/programs/ProgramsCard';
import { JoinCall, MeetingProgramLinks, useCoachPhoto } from '@/features/home/UpcomingMeeting';
import { capitalize } from '@/lib/format';
import { clientProgramPath, SERVICE_SHORT_LABELS } from '@/lib/services';
import { schedulingError, useMeetingsBetween, useMySchedules, type Meeting, type MySchedule } from './api';
import { calendarTitle, MonthGrid, TimeGrid } from './CalendarGrids';
import { ChangeButtons, PendingRequestNotice, useMeetingChange } from './MeetingRequestControls';
import { MeetingCardSkeleton, MeetingRowsSkeleton } from './MeetingSkeletons';
import { RequestBadge } from './RequestBadge';
import { meetingLabel, topicLabel } from './MeetingTopic';
import { sessionDay, sessionMoment, sessionRange, sessionTime, todayIn, zoneLabel } from './time';
import { isCancelled, useHideCancelled } from './useHideCancelled';
import { useMeetingToast } from './useMeetingToast';

/** Meetings in Upcoming, after the next one, as on the coach's Meetings page. */
const UPCOMING_COUNT = 4;

/**
 * The client's Meetings page (decision 0076): the next meeting beside the ones after it, a calendar
 * of past and upcoming meetings, then their repeating patterns and one-off meetings. Any meeting
 * opens its details, where a scheduled one can be rescheduled or cancelled (decision 0050).
 */
export function ClientMeetingsPage() {
  const viewer = useViewer().data!;
  const now = useNow();
  const toast = useMeetingToast();
  const [open, setOpen] = useState<Meeting | null>(null);
  const onSent = (message: string) => { setOpen(null); toast.show(message); };

  return (
    <div className="grid gap-5">
      <Breadcrumb root="Home" current="Meetings" className="" />
      <PageHeader title="Meetings" subtitle={`Times are in ${zoneLabel(viewer.timezone)}.`} />
      {toast.element}
      <AtAGlance timeZone={viewer.timezone} now={now} onOpen={setOpen} onSent={toast.show} />
      <Panel><ClientCalendar timeZone={viewer.timezone} now={now} onOpen={setOpen} /></Panel>
      <Panel><YourSchedule clientId={viewer.client?.id} timeZone={viewer.timezone} now={now} onOpen={setOpen} /></Panel>
      {open ? (
        <Dialog title={sessionDay(open.startsAt, viewer.timezone)} onClose={() => setOpen(null)} wide>
          <DialogBody><ul><MeetingItem meeting={open} timeZone={viewer.timezone} now={now} onSent={onSent} /></ul></DialogBody>
        </Dialog>
      ) : null}
    </div>
  );
}

/**
 * The next meeting beside the ones after it, laid out like the coach's Meetings page: a countdown
 * headline over the next meeting's details and actions, and a short Upcoming list.
 */
function AtAGlance({ timeZone, now, onOpen, onSent }: { timeZone: string; now: number; onOpen: (meeting: Meeting) => void; onSent: (message: string) => void }) {
  // Home's query (the next 60 days), so the pages share one cache entry.
  const meetings = useNextMeeting(now);
  const next = meetings.next;
  const ahead = (meetings.data ?? []).filter((m) => m.status === 'scheduled' && m.id !== next?.id && Date.parse(m.startsAt) > now);
  const today = zonedDateTime(new Date(now), timeZone).date;
  const moreToday = ahead.slice(UPCOMING_COUNT).filter((m) => zonedDateTime(m.startsAt, timeZone).date === today).length;
  const wait = next ? countdown(now, Date.parse(next.startsAt)) : null;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Panel tone="feature">
        <section aria-labelledby="next-meeting" className="min-w-0">
          <h2 id="next-meeting" className="mb-2 text-base font-semibold">Next meeting</h2>
          {meetings.isPending ? (
            <LoadingRegion label="Loading meetings"><SkeletonText size="xl" width="w-44" className="mb-3" /><MeetingCardSkeleton actions={2} /></LoadingRegion>
          ) : null}
          <Alert visible={!!meetings.error} title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
          {next ? (
            <div role="status" aria-live="polite">
              <p className="text-2xl font-semibold leading-tight">
                {!wait ? 'Your meeting is on now' : wait === 'less than a minute' ? 'In less than a minute' : `In ${wait}`}
              </p>
              <NextMeetingCard meeting={next} timeZone={timeZone} now={now} onOpen={() => onOpen(next)} onSent={onSent} />
            </div>
          ) : null}
          {meetings.data && !next ? <p className="text-sm text-muted">No meetings scheduled in the next 60 days. Your coach will add them here.</p> : null}
        </section>
      </Panel>
      <Panel>
        <section aria-labelledby="upcoming-meetings" className="min-w-0">
          <h2 id="upcoming-meetings" className="mb-2 text-base font-semibold">Upcoming</h2>
          {meetings.isPending ? <LoadingRegion label="Loading upcoming meetings"><MeetingRowsSkeleton count={UPCOMING_COUNT} /></LoadingRegion> : null}
          {meetings.data && !ahead.length ? <p className="text-sm text-muted">Nothing else in the next 60 days.</p> : null}
          <ul>
            {ahead.slice(0, UPCOMING_COUNT).map((meeting) => (
              <li key={meeting.id} className="@container">
                <button type="button" onClick={() => onOpen(meeting)} className="row-link group flex min-h-11 w-full min-w-0 items-center gap-3 rounded-card py-2 pl-2 pr-2 text-left hover:bg-surface-raised">
                  <span aria-hidden className="w-1 shrink-0 self-stretch rounded-full bg-gold" />
                  <span className="w-24 shrink-0 text-sm">
                    <span className="block font-medium">{sessionDay(meeting.startsAt, timeZone)}</span>
                    <span className="block tabular-nums text-muted">{sessionTime(meeting.startsAt, timeZone)}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1 @lg:flex-row @lg:items-center @lg:gap-3">
                    <span className="w-full min-w-0 @lg:w-auto @lg:flex-1">
                      <span className="block truncate text-sm font-medium">{meetingLabel(meeting)}</span>
                      <span className="block truncate text-xs text-muted">{[`${meeting.durationMinutes} min`, meeting.coachName ? `With ${meeting.coachName}` : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                    <RequestBadge request={meeting.request} />
                  </span>
                  <span aria-hidden className="text-xs text-muted group-hover:text-text">→</span>
                </button>
              </li>
            ))}
          </ul>
          {moreToday > 0 ? <p className="mt-1 pl-2 text-xs text-muted">+{moreToday} more {moreToday === 1 ? 'meeting' : 'meetings'} today</p> : null}
        </section>
      </Panel>
    </div>
  );
}

/** The next meeting in detail, as on the coach's page: who, when and what, its programs, then Details, the call and changes. */
function NextMeetingCard({ meeting, timeZone, now, onOpen, onSent }: { meeting: Meeting; timeZone: string; now: number; onOpen: () => void; onSent: (message: string) => void }) {
  const change = useMeetingChange(meeting, timeZone, onSent);
  const coach = meeting.coachName ?? 'Your coach';
  const photo = useCoachPhoto(meeting.coachAvatarPath);
  return (
    <div className="mt-3">
      <div className="flex items-start gap-3">
        <Avatar url={photo.data} name={coach} className="size-12 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{meetingLabel(meeting)}</p>
          <p className="text-sm">With {coach} · {sessionDay(meeting.startsAt, timeZone)} · {sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)}</p>
          <p className="mt-0.5 text-xs text-muted">{[`${meeting.durationMinutes} min`, meeting.title ? topicLabel(meeting.services) : '', meeting.scheduleId ? '↻ Repeating' : 'One-off'].filter(Boolean).join(' · ')}</p>
        </div>
        <RequestBadge request={meeting.request} />
      </div>
      <PendingRequestNotice meeting={meeting} timeZone={timeZone} onWithdraw={change.withdraw} className="mt-3" />
      <MeetingProgramLinks meeting={meeting} className="mt-3" />
      {/* One line: Reschedule and Cancel meeting fold into ⋯ when the box is too narrow for them (owner). */}
      <div className="@container mt-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={onOpen}>Details</Button>
          <JoinCall meeting={meeting} now={now} />
          <ChangeButtons meeting={meeting} now={now} onChange={change.change} fold="container" className="-mr-3 ml-auto flex-nowrap" />
        </div>
      </div>
      {change.dialogs}
    </div>
  );
}

/** What a meeting's block says after its name: how it went, once it has started. */
function meetingOutcome(meeting: Meeting): string {
  return meeting.status === 'completed' ? 'Attended' : meeting.status === 'no_show' ? 'Missed'
    : meeting.status === 'cancelled' ? 'Cancelled' : meeting.status === 'late_cancelled' ? 'Late cancellation'
    : meeting.coachName ? `With ${meeting.coachName}` : topicLabel(meeting.services);
}

/** A read-only calendar of the client's meetings, past and upcoming (month, week or day). */
function ClientCalendar({ timeZone, now, onOpen }: { timeZone: string; now: number; onOpen: (meeting: Meeting) => void }) {
  const today = todayIn(timeZone);
  // View and date live in the URL so reloads and back/forward keep the place.
  const [params, setParams] = useSearchParams();
  const view: CalendarView = CALENDAR_VIEWS.includes(params.get('view') as CalendarView) ? params.get('view') as CalendarView
    : typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? 'day' : 'month';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today;
  const go = (next: { view?: CalendarView; date?: string }) =>
    setParams((p) => { p.set('view', next.view ?? view); p.set('date', next.date ?? date); return p; }, { replace: true, preventScrollReset: true });
  const [hideCancelled, setHideCancelled] = useHideCancelled();
  const days = viewDays(view, date);
  const range = useMemo(() => ({
    from: zonedToInstant(days[0]!, '00:00', timeZone),
    to: zonedToInstant(addDays(days.at(-1)!, 1), '00:00', timeZone),
  }), [days[0], days.at(-1), timeZone]);
  const meetings = useMeetingsBetween(range.from, range.to);
  const byDay = useMemo(() => {
    const map = new Map<string, Meeting[]>();
    for (const meeting of meetings.data ?? []) {
      if (hideCancelled && isCancelled(meeting)) continue;
      const day = zonedDateTime(meeting.startsAt, timeZone).date;
      map.set(day, [...(map.get(day) ?? []), meeting]);
    }
    return map;
  }, [meetings.data, hideCancelled, timeZone]);
  const title = calendarTitle(view, date, days);

  return (
    <section aria-labelledby="meetings-calendar" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SectionHeading id="meetings-calendar" icon={<CalendarIcon />} className="mr-2">Calendar</SectionHeading>
        <Button variant="secondary" onClick={() => go({ date: today })}>Today</Button>
        <div className="flex">
          <Button variant="ghost" aria-label={`Previous ${view}`} className="px-1.5!" onClick={() => go({ date: stepDate(view, date, -1) })}><StepIcon direction="previous" /></Button>
          <Button variant="ghost" aria-label={`Next ${view}`} className="px-1.5!" onClick={() => go({ date: stepDate(view, date, 1) })}><StepIcon direction="next" /></Button>
        </div>
        <p className="min-w-0 flex-1 text-base font-semibold" aria-live="polite">{title}</p>
        <Checkbox className="sm:mr-2" label="Hide cancelled" checked={hideCancelled} onChange={(event) => setHideCancelled(event.target.checked)} />
        <div className="w-full sm:w-auto">
          <SegmentedControl label="Calendar view" size="md" optionClassName="flex-1 sm:flex-none" value={view} onChange={(option) => go({ view: option })}
            options={CALENDAR_VIEWS.map((option) => ({ value: option, label: capitalize(option) }))} />
        </div>
      </div>
      <Alert visible={!!meetings.error} className="mb-3" title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
      {view === 'month'
        ? <MonthGrid days={days} month={date.slice(0, 7)} today={today} byDay={byDay} timeZone={timeZone} label={meetingLabel} detail={meetingOutcome}
          onDay={(day) => go({ view: 'day', date: day })} onMeeting={onOpen} />
        : <TimeGrid days={days} today={today} byDay={byDay} timeZone={timeZone} now={now} label={meetingLabel} detail={meetingOutcome}
          onDay={(day) => go({ view: 'day', date: day })} onMeeting={onOpen} />}
      {meetings.isFetching && !meetings.data ? <p role="status" className="sr-only">Loading meetings</p> : null}
    </section>
  );
}

/** Repeating patterns, then one-off meetings coming up; the one-off column only when there are some (owner). */
function YourSchedule({ clientId, timeZone, now, onOpen }: { clientId: string | undefined; timeZone: string; now: number; onOpen: (meeting: Meeting) => void }) {
  const today = todayIn(timeZone);
  const schedules = useMySchedules(clientId, today);
  const meetings = useNextMeeting(now);
  const upcoming = (meetings.data ?? []).filter((m) => m.status === 'scheduled' && Date.parse(m.startsAt) + m.durationMinutes * 60_000 > now);
  const oneOffs = upcoming.filter((m) => !m.scheduleId);
  const split = oneOffs.length > 0;
  return (
    <section aria-labelledby="meetings-schedule" className="min-w-0">
      <SectionHeading id="meetings-schedule" icon={<HistoryIcon />} className="mb-3">Your schedule</SectionHeading>
      <div className={`grid gap-x-5 gap-y-4 ${split ? 'lg:grid-cols-2' : ''}`}>
        <div className="min-w-0">
          {split ? <h3 className="mb-2 text-sm font-medium text-muted">Repeating</h3> : null}
          {schedules.isPending ? <LoadingRegion label="Loading repeating meetings"><Skeleton className="h-20" /></LoadingRegion> : null}
          <Alert visible={!!schedules.error} title="Could not load repeating meetings">{schedulingError(schedules.error)}</Alert>
          {schedules.data && !schedules.data.length ? <p className="text-sm text-muted">No repeating meetings. Your coach sets these up.</p> : null}
          {schedules.data?.length ? (
            <ul className="grid gap-3">
              {schedules.data.map((schedule) => (
                <PatternCard key={schedule.id} schedule={schedule} next={upcoming.find((m) => m.scheduleId === schedule.id)} viewerZone={timeZone} onOpen={onOpen} />
              ))}
            </ul>
          ) : null}
        </div>
        {split ? (
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-medium text-muted">One-off</h3>
            <ul className="grid gap-3">{oneOffs.map((m) => <OneOffCard key={m.id} meeting={m} timeZone={timeZone} onOpen={() => onOpen(m)} />)}</ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const shortDay = (at: string, timeZone: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(new Date(at));

/** A Your schedule card: name and time on the left, an optional picture, then a date on the right. Opens a meeting when given one. */
function ScheduleCard({ title, line, picture, dateLabel, date, badge, onOpen }: {
  title: string; line: string; picture?: ReactNode; dateLabel: string; date: string | null; badge?: ReactNode; onOpen?: () => void;
}) {
  const body = <>
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-center gap-2"><span className="truncate font-semibold">{title}</span>{badge}</span>
      <span className="block text-sm text-muted">{line}</span>
    </span>
    {picture}
    {date ? (
      <span className="w-full text-xs text-muted sm:w-24 sm:shrink-0 sm:text-right">
        {dateLabel} <span className="font-medium text-text sm:block">{date}</span>
      </span>
    ) : null}
  </>;
  const box = 'flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-card bg-surface-raised p-4 text-left sm:flex-nowrap';
  return (
    <li className="min-w-0">
      {onOpen ? <button type="button" onClick={onOpen} className={`${box} transition-colors hover:border-muted/70`}>{body}</button> : <div className={box}>{body}</div>}
    </li>
  );
}

/**
 * One repeating pattern, kept brief (owner): its name, time and how often, the week's days with its
 * own lit in gold, and the next meeting, which opens its details.
 */
function PatternCard({ schedule, next, viewerZone, onOpen }: { schedule: MySchedule; next: Meeting | undefined; viewerZone: string; onOpen: (meeting: Meeting) => void }) {
  const brief = briefPattern(schedule);
  const days = brief.weekdays.map((d) => weekdayName(d)).join(', ');
  return (
    <ScheduleCard title={meetingLabel(schedule)}
      line={`${[brief.times, brief.often].filter(Boolean).join(' · ')}${schedule.timezone !== viewerZone ? ` (${zoneLabel(schedule.timezone)})` : ''}`}
      picture={(
        <span className="flex shrink-0 gap-1" aria-label={`On ${days}`} role="img">
          {WEEKDAY_LETTERS.map((letter, i) => (
            <span key={i} aria-hidden className={`grid size-6 place-items-center rounded-full text-[0.6875rem] font-medium ${brief.weekdays.includes(i + 1) ? 'bg-gold text-on-gold' : 'bg-surface-raised text-muted'}`}>{letter}</span>
          ))}
        </span>
      )}
      dateLabel="Next" date={next ? shortDay(next.startsAt, viewerZone) : null} onOpen={next ? () => onOpen(next) : undefined} />
  );
}

/** A one-off meeting, shaped like a pattern card without the weekdays (owner). */
function OneOffCard({ meeting, timeZone, onOpen }: { meeting: Meeting; timeZone: string; onOpen: () => void }) {
  return (
    <ScheduleCard title={meetingLabel(meeting)} line={`${sessionTime(meeting.startsAt, timeZone)} · ${meeting.durationMinutes} min`}
      badge={<RequestBadge request={meeting.request} />} dateLabel="On" date={shortDay(meeting.startsAt, timeZone)} onOpen={onOpen} />
  );
}

/** A labelled fact in a meeting's details box, like the facts on the coach's Activity page. */
function Fact({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? 'col-span-full' : ''}`}>
      <dt className="text-[0.6875rem] text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[0.8125rem]">{children}</dd>
    </div>
  );
}

/**
 * One meeting, full width behind a gold rule: the time and actions on one line, then a details box
 * with the coach, topic, programs and any request waiting. A cancelled meeting fades, with a grey
 * rule and no actions.
 */
function MeetingItem({ meeting, timeZone, now, onSent }: { meeting: Meeting; timeZone: string; now: number; onSent: (message: string) => void }) {
  const change = useMeetingChange(meeting, timeZone, onSent);
  const cancelled = meeting.status === 'cancelled' || meeting.status === 'late_cancelled';
  const pending = meeting.request?.status === 'pending' ? meeting.request : null;
  const start = Date.parse(meeting.startsAt);
  const ended = start + meeting.durationMinutes * 60_000 <= now;
  const live = !cancelled && !ended && start <= now;
  const wait = countdown(now, start);
  const coach = meeting.coachName ?? 'Your coach';
  const photo = useCoachPhoto(meeting.coachAvatarPath);
  const programs = meeting.programs.filter((p) => p.programId);
  return (
    <li className={`min-w-0 border-l-2 pl-4 ${cancelled ? 'border-line opacity-60' : 'border-gold'}`}>
      {/* The meeting's name leads: its title, else what it's about (decision 0071). The title and time
          sit together, with the actions beside both, so the taller buttons never push them apart. */}
      <div className="flex items-center justify-between gap-x-3 gap-y-1 sm:flex-wrap">
        <div className="min-w-0 flex-1 sm:flex-initial">
          <h3 className={`break-words text-lg font-semibold leading-snug ${cancelled ? 'text-muted line-through' : ''}`}>{meetingLabel(meeting)}</h3>
          <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`font-semibold tabular-nums ${cancelled ? 'text-muted line-through' : ''}`}>{sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)}</span>
            {live ? <Badge tone="gold">Now</Badge> : null}
            {!cancelled && !live && wait ? <span className="text-sm text-muted">In {wait.split(', ')[0]}</span> : null}
            {meeting.status === 'cancelled' ? <Badge>Cancelled</Badge> : null}
            {meeting.status === 'late_cancelled' ? <Badge tone="danger">Late cancellation</Badge> : null}
            {meeting.status === 'completed' ? <Badge tone="success">Attended</Badge> : null}
            {meeting.status === 'no_show' ? <Badge tone="danger">Missed</Badge> : null}
            {meeting.status === 'scheduled' && ended ? <Badge>Past</Badge> : null}
            {pending ? <Badge tone="gold">{pending.kind === 'cancel' ? 'Cancellation requested' : 'Reschedule requested'}</Badge> : null}
          </p>
        </div>
        {!cancelled && !ended ? (
          <div className="-mr-3 ml-auto flex flex-wrap items-center justify-end gap-1">
            {meeting.meetingUrl && meeting.status === 'scheduled' ? <JoinCall meeting={meeting} now={now} /> : null}
            <ChangeButtons meeting={meeting} now={now} onChange={change.change} />
          </div>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-card bg-surface-raised px-3 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
        <Fact label="Coach">
          <span className="flex items-center gap-1.5"><Avatar url={photo.data} name={coach} className="size-5 shrink-0" /><span className="min-w-0 truncate">{coach}</span></span>
        </Fact>
        {meeting.title && meeting.services.length ? <Fact label="Topic">{topicLabel(meeting.services)}</Fact> : null}
        <Fact label="Length">{meeting.durationMinutes} min</Fact>
        <Fact label="Repeats">{meeting.scheduleId ? '↻ Repeating' : 'One-off'}</Fact>
        {!cancelled && !ended && !meeting.meetingUrl ? <Fact label="Call link">Your coach will share it.</Fact> : null}
        {programs.length ? (
          <Fact label={programs.length === 1 ? 'Program' : 'Programs'} wide={programs.length > 1}>
            {/* Each program in its own box: the service's icon, then the name. */}
            <span className="mt-0.5 flex flex-wrap gap-1.5">
              {programs.map((p) => (
                <Link key={p.service} to={clientProgramPath(p.service, p.programId)} title={p.title ?? undefined}
                  className="flex min-h-9 min-w-0 max-w-full items-center gap-2 rounded-card bg-surface-raised px-2.5 transition-colors hover:bg-surface-selected">
                  <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full [&>svg]:size-3 ${programServiceIconStyle(p.service)}`}>{programServiceIcon(p.service)}</span>
                  <span className="sr-only">{SERVICE_SHORT_LABELS[p.service]}: </span>
                  <span className="min-w-0 truncate">{p.title?.trim() || 'Untitled program'}</span>
                </Link>
              ))}
            </span>
          </Fact>
        ) : null}
        {meeting.sharedNotes?.trim() ? (
          <Fact label="Notes from your coach" wide><span className="block whitespace-pre-wrap">{meeting.sharedNotes.trim()}</span></Fact>
        ) : null}
        {pending && !cancelled ? (
          <Fact label="Your request" wide>
            {/* The button sits in the box's bottom-right corner. Its label is 20px from the right edge
                (12px box padding + 16px button padding - 8px) and the bottom (10px + 12px - 2px). */}
            <span className="flex flex-wrap items-end justify-between gap-x-3">
              <span className="min-w-0">
                <span className="block">
                  {pending.kind === 'cancel' ? 'Cancel this meeting' : pending.preferredStartsAt ? `Move to ${sessionMoment(pending.preferredStartsAt, timeZone)}` : 'Find another time'}
                  <span className="text-muted"> · waiting for {meeting.coachName ?? 'your coach'}</span>
                </span>
                {pending.message ? <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap text-muted">“{pending.message}”</span> : null}
              </span>
              <Button variant="ghost-gold" className="-mb-0.5 -mr-2 -mt-2 ml-auto" onClick={change.withdraw}>Withdraw request</Button>
            </span>
          </Fact>
        ) : null}
      </dl>
      {change.dialogs}
    </li>
  );
}
