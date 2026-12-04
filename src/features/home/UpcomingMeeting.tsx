import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Avatar } from '@/components/Avatar';
import { ArrowUpRightIcon, CalendarIcon } from '@/components/icons';
import { Alert, Badge, SectionHeading, TextLink } from '@/components/ui';
import { DateTile } from '@/components/widgets';
import { MeetingCardSkeleton } from '@/features/scheduling/MeetingSkeletons';
import { LoadingRegion } from '@/components/Skeleton';
import type { ServiceKind } from '@/domain/programs/contract';
import { countdown } from '@/domain/scheduling/calendar';
import { recentRequestOutcome } from '@/domain/scheduling/requests';
import { photoUrl } from '@/features/profile/api';
import { schedulingError, type Meeting } from '@/features/scheduling/api';
import { ChangeButtons, PendingRequestNotice, useMeetingChange } from '@/features/scheduling/MeetingRequestControls';
import { useMeetingToast } from '@/features/scheduling/useMeetingToast';
import { meetingLabel, topicLabel } from '@/features/scheduling/MeetingTopic';
import { zonedDateTime } from '@/domain/scheduling/pattern';
import { sessionDay, sessionMoment, sessionRange } from '@/features/scheduling/time';
import { clientProgramPath, SERVICE_SHORT_LABELS } from '@/lib/services';
import { useNextMeeting } from './api';

/** "Join call" is the primary action from this long before the start until the meeting ends. */
const JOIN_EARLY_MS = 15 * 60_000;

/**
 * The client's next meeting (decision 0042), with the coach's call link. `service` narrows it to that service's meetings.
 * `dateTile` leads with the date instead of the coach's picture (Home, decision 0074).
 */
export function UpcomingMeeting({ timeZone, now, service, title = 'Upcoming meeting', dateTile = false, allLink = !service }: {
  timeZone: string; now: number; service?: ServiceKind; title?: string; dateTile?: boolean;
  /** "All meetings", to the Meetings page; off on that page and the PT dashboard. */
  allLink?: boolean;
}) {
  const meetings = useNextMeeting(now, service);
  const meeting = meetings.next;
  const toast = useMeetingToast();
  const outcome = recentRequestOutcome(meetings.data ?? [], now);
  const [dismissed, dismiss] = useDismissedOutcome();
  return (
    <section aria-labelledby="home-meeting" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionHeading id="home-meeting" icon={<CalendarIcon />}>{title}</SectionHeading>
        {/* Every upcoming meeting, across services (decision 0050, phase C). The PT page lists its own. */}
        {allLink ? <TextLink to="/meetings" className="-my-3 shrink-0">All meetings</TextLink> : null}
      </div>
      {toast.element}
      <Alert visible={!!outcome && outcome.request.id !== dismissed} tone={outcome?.request.status === 'accepted' ? 'success' : 'note'} className="mb-3"
        onDismiss={() => outcome && dismiss(outcome.request.id)}>
        {outcome ? <OutcomeText meeting={outcome.meeting} timeZone={timeZone} /> : null}
      </Alert>
      {meetings.isPending ? <LoadingRegion label="Loading meetings"><MeetingCardSkeleton actions={1} /></LoadingRegion> : null}
      <Alert visible={!!meetings.error} title="Could not load meetings">{schedulingError(meetings.error)}</Alert>
      {meetings.data && !meeting ? (
        <p className="text-sm text-muted">No {service ? 'sessions' : 'meetings'} scheduled. Your coach will add them here.</p>
      ) : null}
      {meeting ? <MeetingCard meeting={meeting} timeZone={timeZone} now={now} dateTile={dateTile} onSent={(message) => toast.show(message)} /> : null}
    </section>
  );
}

function MeetingCard({ meeting, timeZone, now, dateTile, onSent }: { meeting: Meeting; timeZone: string; now: number; dateTile: boolean; onSent: (message: string) => void }) {
  const change = useMeetingChange(meeting, timeZone, onSent);
  const start = new Date(meeting.startsAt).getTime();
  const live = start <= now;
  const wait = countdown(now, start);
  const coach = meeting.coachName ?? 'Your coach';
  const photo = useCoachPhoto(meeting.coachAvatarPath);
  return (
    <div>
      {/* Who, when and what, laid out like the coach's next-meeting card. */}
      <div className="flex items-start gap-3">
        {dateTile ? <DateTile date={zonedDateTime(meeting.startsAt, timeZone).date} /> : <Avatar url={photo.data} name={coach} className="size-12 shrink-0" />}
        <div className="min-w-0 flex-1">
          {/* The meeting's name leads: its title, else what it's about (decision 0071). */}
          <p className="break-words text-lg font-semibold leading-snug">{meetingLabel(meeting)}</p>
          <p className="text-sm">With {coach} · {sessionDay(meeting.startsAt, timeZone)} · {sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)}</p>
          <p className="mt-0.5 text-xs text-muted">{[`${meeting.durationMinutes} min`, meeting.title ? topicLabel(meeting.services) : '', meeting.scheduleId ? '↻ Repeating' : 'One-off'].filter(Boolean).join(' · ')}</p>
        </div>
        {live ? <Badge tone="gold">Now</Badge> : wait ? <span className="shrink-0 pt-0.5 text-xs text-muted">In {wait.split(', ')[0]}</span> : null}
      </div>
      <PendingRequestNotice meeting={meeting} timeZone={timeZone} onWithdraw={change.withdraw} className="mt-3" />
      <MeetingProgramLinks meeting={meeting} className="mt-3" />
      {/* Join on the left; asking to change the meeting sits at the bottom right. */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <JoinCall meeting={meeting} now={now} />
        <ChangeButtons meeting={meeting} now={now} onChange={change.change} className="-mr-3 ml-auto" />
      </div>
      {change.dialogs}
    </div>
  );
}

/** Join call: gold text until shortly before the start, then a gold fill; a note while the coach hasn't added a link. */
export function JoinCall({ meeting, now }: { meeting: Meeting; now: number }) {
  if (!meeting.meetingUrl) return <p className="text-sm text-muted">Your coach will share the call link.</p>;
  const joinable = Date.parse(meeting.startsAt) - JOIN_EARLY_MS <= now;
  return (
    <a href={meeting.meetingUrl} target="_blank" rel="noreferrer"
      className={`btn-motion inline-flex min-h-11 items-center gap-1.5 rounded-card px-4 text-sm font-medium ${joinable ? 'bg-gold font-semibold text-on-gold hover:bg-gold-hover' : 'border border-line bg-surface-raised text-gold-fg hover:border-muted/70'}`}>
      Join call<ArrowUpRightIcon />
    </a>
  );
}

/** The programs a meeting follows, each linking to the client's view of it. */
export function MeetingProgramLinks({ meeting, className = '' }: { meeting: Meeting; className?: string }) {
  const programs = meeting.programs.filter((p) => p.programId);
  if (!programs.length) return null;
  return (
    <ul className={`grid gap-1.5 ${className}`}>
      {programs.map((p) => (
        <li key={p.service}>
          <Link to={clientProgramPath(p.service, p.programId)} title={p.title ?? undefined}
            className="group flex min-h-10 min-w-0 items-center gap-2 rounded-card border border-line px-3 text-sm transition-colors hover:border-muted/70 hover:bg-surface-raised">
            <span className="shrink-0 text-xs text-muted">{SERVICE_SHORT_LABELS[p.service]}</span>
            <span className="min-w-0 flex-1 truncate">{p.title?.trim() || 'Untitled program'}</span>
            <span className="text-muted group-hover:text-text"><ArrowUpRightIcon /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Signed URLs last an hour; refreshing every 30 minutes keeps the picture loading. */
export function useCoachPhoto(path: string | null) {
  return useQuery({ queryKey: ['coach-photo', path], enabled: !!path, staleTime: 60_000, refetchInterval: 30 * 60_000, queryFn: () => photoUrl(path) });
}

/** The coach's answer to the client's latest request (decision 0050). */
function OutcomeText({ meeting, timeZone }: { meeting: Meeting; timeZone: string }) {
  const request = meeting.request!;
  const coach = meeting.coachName ?? 'Your coach';
  const when = sessionMoment(meeting.startsAt, timeZone);
  const reply = request.response.trim() ? <span className="mt-1 block text-muted">“{request.response}”</span> : null;
  if (request.status === 'expired') return <>Your reschedule request for the {when} meeting expired when it started, so it went ahead as planned.</>;
  if (request.status === 'declined') {
    return <>{coach} couldn’t {request.kind === 'cancel' ? 'cancel' : 'move'} your {when} meeting, so it stays as planned.{reply}</>;
  }
  if (request.kind === 'cancel') {
    return <>{coach} cancelled your {when} meeting{meeting.status === 'late_cancelled' ? ' as a late cancellation' : ''}.{reply}</>;
  }
  return <>{coach} moved your meeting to {when}.{reply}</>;
}

const DISMISSED_KEY = 'mps.meeting-outcome-dismissed';

/** The answer the client closed, remembered in this browser only. */
function useDismissedOutcome(): [string | null, (id: string) => void] {
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try { return localStorage.getItem(DISMISSED_KEY); } catch { return null; }
  });
  return [dismissed, (id) => {
    setDismissed(id);
    try { localStorage.setItem(DISMISSED_KEY, id); } catch { /* still hidden for this visit */ }
  }];
}
