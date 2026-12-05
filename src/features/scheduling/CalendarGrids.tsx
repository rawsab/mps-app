import { useEffect, useRef, useState } from 'react';
import { DEFAULT_MINUTES, dragRange, snapDown } from '@/domain/scheduling/calendarCreate';
import { layoutDay, type CalendarView } from '@/domain/scheduling/calendar';
import { isoWeekday, weekdayShort, zonedDateTime } from '@/domain/scheduling/pattern';
import type { Meeting } from './api';
import { sessionRange, sessionTime } from './time';
import { isCancelled } from './useHideCancelled';

// The month, week and day grids shared by the coach's Meetings calendar and the client's (decision 0076).

const HOUR_PX = 48;
const MONTH_CHIPS = 3;

/** "December 2026", "Nov 30 – Dec 6, 2026" or "Friday, December 4, 2026". */
export function calendarTitle(view: CalendarView, date: string, days: string[]) {
  return view === 'month'
    ? new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
    : view === 'week'
      ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatRange(new Date(`${days[0]}T00:00:00Z`), new Date(`${days[6]}T00:00:00Z`))
      : new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/**
 * Chip colours by the meeting's first service, the same three as the Services chart (decision 0087):
 * Personal training gold, Nutrition steel, Mesocycle grey. The bar down the left side and a faint fill. Corners stay small (owner request), so the
 * rounding barely bends the bar on short meetings.
 */
export function chipTone(meeting: Meeting) {
  const service = meeting.services[0];
  return service === 'personal_training' ? 'border-service-pt bg-service-pt/30' : service === 'nutrition' ? 'border-service-nutrition bg-service-nutrition/30' : 'border-service-meso bg-service-meso/30';
}


export function MonthGrid({ days, month, today, byDay, timeOff, timeZone, label, detail, onDay, onMeeting, onCreate }: {
  days: string[]; month: string; today: string; byDay: Map<string, Meeting[]>; timeOff?: Set<string>; timeZone: string; onDay: (day: string) => void; onMeeting: (meeting: Meeting) => void;
  /** A chip's text (the client's name for coaches, the meeting's name for clients) and its tooltip's extra detail. */
  label: (meeting: Meeting) => string; detail: (meeting: Meeting) => string;
  /** Empty space in a day cell starts a new meeting that day; the day number still opens the day. Read-only without it. */
  onCreate?: (day: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-line">
      <div className="grid grid-cols-7 border-b border-line bg-table-head text-center text-xs text-muted">
        {[1, 2, 3, 4, 5, 6, 7].map((weekday) => <div key={weekday} className="py-2">{weekdayShort(weekday)}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, index) => {
          const items = byDay.get(day) ?? [];
          const outside = day.slice(0, 7) !== month;
          return (
            <div key={day}
              onClick={onCreate ? (event) => { if (!(event.target as HTMLElement).closest('button')) onCreate(day); } : undefined}
              className={`min-h-20 min-w-0 border-line p-1 ${onCreate ? 'cursor-cell' : ''} hover:bg-surface-raised/40 sm:min-h-28 ${index % 7 ? 'border-l' : ''} ${index >= 7 ? 'border-t' : ''} ${outside ? 'bg-surface-raised' : ''}`}>
              <button type="button" onClick={() => onDay(day)} aria-label={`Open ${day}`}
                className={`mb-1 grid size-7 place-items-center rounded-full text-xs tabular-nums hover:bg-surface-raised ${day === today ? 'bg-gold font-semibold text-on-gold hover:bg-gold-hover' : outside ? 'text-muted' : ''}`}>
                {Number(day.slice(8))}
              </button>
              {timeOff?.has(day) ? <p className="mb-0.5 truncate px-1 text-[11px] text-muted">Time off</p> : null}
              {/* minmax(0, 1fr) and min-w-0 let a chip shrink and truncate; an auto column grows to fit the whole name. */}
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
                {items.slice(0, MONTH_CHIPS).map((meeting) => (
                  <li key={meeting.id} className="min-w-0">
                    <button type="button" onClick={() => onMeeting(meeting)} title={`${sessionTime(meeting.startsAt, timeZone)} ${label(meeting)} · ${detail(meeting)}`}
                      className={`block w-full truncate text-left rounded-[3px] border-l-2 px-1 py-0.5 text-[11px] leading-tight hover:brightness-110 ${chipTone(meeting)} ${isCancelled(meeting) ? 'text-muted line-through' : ''}`}>
                      <span className="hidden tabular-nums text-muted sm:inline">{sessionTime(meeting.startsAt, timeZone)} </span>{label(meeting)}
                    </button>
                  </li>
                ))}
              </ul>
              {items.length > MONTH_CHIPS ? (
                <button type="button" onClick={() => onDay(day)} className="mt-0.5 px-1 text-[11px] text-muted hover:text-text">+{items.length - MONTH_CHIPS} more</button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const hourMinute = (minutes: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
  .format(new Date(Date.UTC(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)));

type Ghost = { day: string; start: number; minutes: number; dragging: boolean };

/**
 * Click or drag on empty calendar time to start a meeting (decision 0066). With a mouse, a faint block
 * shows where a click lands (60 minutes); dragging stretches it to the length wanted. A tap on touch
 * screens makes a 60-minute meeting, and a swipe still scrolls. Meetings and headings keep their clicks.
 */
function useCreateGesture(onCreate: (day: string, start: number, minutes?: number) => void) {
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const press = useRef<{ day: string; anchor: number; y: number; touch: boolean; moved: boolean } | null>(null);
  const minutesAt = (event: React.PointerEvent<HTMLDivElement>) =>
    ((event.clientY - event.currentTarget.getBoundingClientRect().top) / HOUR_PX) * 60;
  const onMeetingBlock = (event: React.PointerEvent) => !!(event.target as HTMLElement).closest('button');

  return {
    ghost,
    handlers: (day: string) => ({
      onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || onMeetingBlock(event)) return;
        const touch = event.pointerType === 'touch';
        press.current = { day, anchor: minutesAt(event), y: event.clientY, touch, moved: false };
        if (!touch) {
          event.currentTarget.setPointerCapture(event.pointerId);
          setGhost({ day, start: snapDown(press.current.anchor), minutes: DEFAULT_MINUTES, dragging: false });
        }
      },
      onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
        const held = press.current;
        if (held && !held.touch) {
          if (Math.abs(event.clientY - held.y) > 4) held.moved = true;
          if (held.moved) setGhost({ day, ...dragRange(held.anchor, minutesAt(event)), dragging: true });
          return;
        }
        if (event.pointerType !== 'mouse' || held) return;
        setGhost(onMeetingBlock(event) ? null : { day, start: snapDown(minutesAt(event)), minutes: DEFAULT_MINUTES, dragging: false });
      },
      onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => {
        const held = press.current;
        press.current = null;
        if (!held) return;
        if (held.touch && Math.abs(event.clientY - held.y) > 8) return;
        if (held.moved) {
          const range = dragRange(held.anchor, minutesAt(event));
          onCreate(held.day, range.start, range.minutes);
        } else onCreate(held.day, snapDown(held.anchor));
        setGhost(null);
      },
      onPointerCancel: () => { press.current = null; setGhost(null); },
      onPointerLeave: () => { if (!press.current) setGhost(null); },
    }),
  };
}

/** Week and day views: a 24-hour grid, meetings placed by start and length, overlaps side by side. */
export function TimeGrid({ days, today, byDay, available = null, timeZone, now, label, detail, onDay, onMeeting, onCreate }: {
  days: string[]; today: string; byDay: Map<string, Meeting[]>; available?: Map<string, { start: number; end: number }[]> | null; timeZone: string; now: number; onDay: (day: string) => void; onMeeting: (meeting: Meeting) => void;
  /** A block's name and its extra line in the day view, as in MonthGrid. */
  label: (meeting: Meeting) => string; detail: (meeting: Meeting) => string;
  /** Empty time was clicked (60 minutes) or dragged (its length): minutes from midnight that day. Read-only without it. */
  onCreate?: (day: string, start: number, minutes?: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const create = useCreateGesture(onCreate ?? (() => {}));
  const nowAt = zonedDateTime(new Date(now), timeZone);
  const nowMinutes = Number(nowAt.time.slice(0, 2)) * 60 + Number(nowAt.time.slice(3, 5));
  const columns = `3.25rem repeat(${days.length}, minmax(0, 1fr))`;
  const hourLabel = (hour: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, hour)));

  // Open near the current time when today is shown, else at 7 AM.
  useEffect(() => {
    const hour = days.includes(today) ? Math.max(0, Math.floor(nowMinutes / 60) - 1) : 7;
    scroller.current?.scrollTo({ top: hour * HOUR_PX });
  }, [days.join(), today]);

  return (
    <div className="overflow-hidden rounded-card border border-line">
      {/* Both rows reserve the scrollbar's width (scrollbar-gutter), so the header's columns line up with the grid's. */}
      <div className="grid overflow-y-hidden border-b border-line bg-table-head [scrollbar-gutter:stable]" style={{ gridTemplateColumns: columns }}>
        <div />
        {days.map((day) => (
          <button key={day} type="button" onClick={() => onDay(day)} className="min-w-0 border-l border-line px-1 py-2 text-center hover:bg-surface-raised">
            <span className="block text-xs text-muted">{weekdayShort(isoWeekday(day))}</span>
            <span className={`mx-auto grid h-6 w-fit min-w-6 place-items-center rounded-full px-1.5 text-sm tabular-nums ${day === today ? 'bg-gold font-semibold text-on-gold' : ''}`}>{Number(day.slice(8))}</span>
          </button>
        ))}
      </div>
      <div ref={scroller} className="max-h-[70vh] overflow-y-auto [scrollbar-gutter:stable]">
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div className="relative" style={{ height: 24 * HOUR_PX }}>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((hour) => (
              <span key={hour} className="absolute right-1.5 -translate-y-1/2 text-[11px] text-muted" style={{ top: hour * HOUR_PX }}>{hourLabel(hour)}</span>
            ))}
          </div>
          {days.map((day) => {
            const items = byDay.get(day) ?? [];
            const placed = items.map((meeting) => {
              const start = zonedDateTime(meeting.startsAt, timeZone);
              const startMin = Number(start.time.slice(0, 2)) * 60 + Number(start.time.slice(3, 5));
              return { meeting, start: startMin, end: Math.min(24 * 60, startMin + meeting.durationMinutes) };
            });
            const lanes = layoutDay(placed.map((p) => ({ id: p.meeting.id, start: p.start, end: p.end })));
            return (
              <div key={day} className={`relative border-l border-line ${onCreate ? 'cursor-cell touch-pan-y select-none' : ''} ${available ? 'calendar-unavailable' : ''}`} style={{ height: 24 * HOUR_PX }}
                {...(onCreate ? create.handlers(day) : {})}>
                {/* Open time is a solid step darker than the panel; the rest keeps the panel colour. */}
                {available?.get(day)?.map((window) => (
                  <div key={window.start} aria-hidden className="calendar-available absolute inset-x-0"
                    style={{ top: (window.start / 60) * HOUR_PX, height: ((window.end - window.start) / 60) * HOUR_PX }} />
                ))}
                {Array.from({ length: 23 }, (_, i) => i + 1).map((hour) => (
                  <div key={hour} aria-hidden className="absolute inset-x-0 border-t border-line/60" style={{ top: hour * HOUR_PX }} />
                ))}
                {placed.map(({ meeting, start, end }) => {
                  const lane = lanes.get(meeting.id) ?? { lane: 0, lanes: 1 };
                  return (
                    // Opaque backing, so the translucent block hides the unavailable shading behind it.
                    <div key={meeting.id} className="absolute rounded-[4px] bg-surface hover:z-10"
                      style={{
                        top: (start / 60) * HOUR_PX + 1,
                        height: Math.max(((end - start) / 60) * HOUR_PX - 2, 18),
                        left: `calc(${(lane.lane / lane.lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lane.lanes}% - 4px)`,
                      }}>
                      <button type="button" onClick={() => onMeeting(meeting)}
                        title={`${sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)} · ${label(meeting)} · ${detail(meeting)}`}
                        className={`block size-full overflow-hidden rounded-[4px] border-l-[3px] px-1.5 text-left py-0.5 text-[11px] leading-tight hover:brightness-110 ${chipTone(meeting)} ${isCancelled(meeting) ? 'opacity-60' : ''}`}>
                        <span className={`block truncate font-medium ${isCancelled(meeting) ? 'line-through' : ''}`}>{label(meeting)}</span>
                        <span className="block truncate text-muted">{sessionRange(meeting.startsAt, meeting.durationMinutes, timeZone)}</span>
                        {days.length === 1 ? <span className="block truncate text-muted">{detail(meeting)}</span> : null}
                      </button>
                    </div>
                  );
                })}
                {create.ghost?.day === day ? (
                  <div aria-hidden className={`pointer-events-none absolute inset-x-0.5 z-10 rounded-inner px-1.5 py-0.5 text-[11px] leading-tight text-gold-fg ${create.ghost.dragging ? 'bg-gold/25' : 'bg-gold/15'}`}
                    style={{ top: (create.ghost.start / 60) * HOUR_PX + 1, height: Math.max((create.ghost.minutes / 60) * HOUR_PX - 2, 14) }}>
                    <span className="tabular-nums">{hourMinute(create.ghost.start)}</span>{create.ghost.dragging ? ` · ${create.ghost.minutes} min` : ''}
                  </div>
                ) : null}
                {day === today ? (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-danger" style={{ top: (nowMinutes / 60) * HOUR_PX }}>
                    <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-danger" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
