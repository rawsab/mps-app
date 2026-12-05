import { Link } from 'react-router';
import { CautionIcon } from '@/components/icons';
import type { ConflictCandidate, MeetingConflict } from '@/domain/scheduling/conflicts';
import type { Meeting } from './api';
import { meetingLabel } from './MeetingTopic';
import { sessionDay, sessionTime } from './time';

export type ConflictMeeting = ConflictCandidate & Pick<Meeting, 'clientName' | 'services'>;

/**
 * One conflict on the Meetings page (decision 0063): the day, then each meeting's start time,
 * client and service, linking to its dialog. Kept to one time per row (owner request: spans and
 * durations made it too busy). Help draws it too, with fictional meetings.
 */
export function ConflictCard({ conflict, timeZone, showCoach, meetingHref }: {
  conflict: MeetingConflict<ConflictMeeting>; timeZone: string;
  /** Name the coach, when the list spans more than one. */
  showCoach: boolean;
  meetingHref: (id: string) => string;
}) {
  return (
    <div className="w-full min-w-0 rounded-card bg-surface-raised px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className="text-danger"><CautionIcon /></span>
        <span className="min-w-0">
          {sessionDay(conflict.startsAt, timeZone)}
          {/* When they overlap. Times only, so a span past midnight doesn't spell out both dates. */}
          <span className="tabular-nums opacity-60"> · {sessionTime(conflict.overlapStartsAt, timeZone)} – {sessionTime(conflict.overlapEndsAt, timeZone)}</span>
        </span>
      </p>
      {showCoach && conflict.coachName ? <p className="text-xs text-muted">With {conflict.coachName}</p> : null}
      <ul className="mt-2">
        {conflict.meetings.map((meeting) => (
          <li key={meeting.id}>
            <Link to={meetingHref(meeting.id)} className="row-link group -mx-2 flex min-h-11 min-w-0 items-center gap-3 rounded-card px-2 py-1.5 hover:bg-surface-selected">
              <span className="w-20 shrink-0 text-sm tabular-nums text-muted">{sessionTime(meeting.startsAt, timeZone)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{meeting.clientName}</span>
                <span className="block truncate text-xs text-muted">{meetingLabel(meeting)}</span>
              </span>
              <span aria-hidden className="text-xs text-muted group-hover:text-text">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
