import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChartTooltip } from '@/components/Tooltip';
import { timelineMarker, type MapDayState, type MapWeek } from '@/domain/training/dashboard';

// A program week drawn as one bar split into its days (decision 0075), on the Mesocycle dashboard and Home.

export const DAY_STATE_LABELS: Record<MapDayState, string> = { completed: 'Completed', in_progress: 'In progress', next: 'Next', skipped: 'Skipped', open: 'Not started' };

// Fills only, no outlines: gold is done, half gold is under way, pale gold is next, hatched is skipped.
export const DAY_SEGMENT_STYLES: Record<MapDayState, string> = {
  completed: 'bg-chart-bar',
  in_progress: 'bg-[linear-gradient(to_right,var(--color-chart-bar)_50%,var(--color-surface-selected)_50%)]',
  next: 'bg-chart-bar/35',
  skipped: 'bg-surface-selected bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--color-muted)_55%,transparent)_0_1.5px,transparent_1.5px_6px)]',
  open: 'bg-surface-selected',
};

/** One segment's mark; wrap it in a link for a bigger target. */
export function DaySegment({ state, className = '' }: { state: MapDayState; className?: string }) {
  return <span className={`block h-3 rounded-[4px] ${DAY_SEGMENT_STYLES[state]} ${className}`} />;
}

/** Narrowest a day can be before the timeline scrolls sideways instead. */
const MIN_SEGMENT_PX = 6;
/** Room for "Week 12  6/6" under a week, so labels are never cut off; the track scrolls instead. */
const MIN_LABEL_PX = 84;

/**
 * The whole program as one track of workouts, grouped by week (decision 0075), with "You are here"
 * over the workout in progress or next. Hovering a day names it. Days open their workout from `sm` up;
 * on phones, where a day is a few pixels wide, a tap opens the week instead.
 */
export function ProgramTimeline({ weeks, dayPath }: { weeks: MapWeek[]; dayPath: (weekId: string, dayId: string) => string }) {
  const marker = timelineMarker(weeks);
  const trackRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  const [hover, setHover] = useState<{ week: number; day: number; x: number } | null>(null);

  // Bring the current week into view when the track scrolls (long programs on phones).
  useEffect(() => {
    const track = trackRef.current, current = currentRef.current;
    if (track && current && track.scrollWidth > track.clientWidth) track.scrollLeft = current.offsetLeft - (track.clientWidth - current.clientWidth) / 2;
  }, []);

  // Fade whichever side has more to scroll to (owner), like ScrollStrip's edges.
  const [edges, setEdges] = useState({ back: false, forward: false });
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => setEdges({ back: el.scrollLeft > 1, forward: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => { el.removeEventListener('scroll', measure); observer.disconnect(); };
  }, []);
  // A mask rather than a coloured overlay, so the fade matches whatever is behind the panel.
  const fade = `linear-gradient(to right, ${edges.back ? 'transparent, #000 2.5rem' : '#000'}, ${edges.forward ? '#000 calc(100% - 2.5rem), transparent' : '#000'})`;

  const hovered = hover ? weeks[hover.week]!.days[hover.day]! : null;
  return (
    <div ref={trackRef} className="relative -mx-1 overflow-x-auto px-1 pb-1" onPointerLeave={() => setHover(null)}
      style={edges.back || edges.forward ? { maskImage: fade, WebkitMaskImage: fade } : undefined}>
      <ol className="flex min-w-full pt-10">
        {weeks.map((week, w) => {
          const done = week.days.filter((d) => d.state === 'completed').length;
          const opens = week.days.find((d) => d.state !== 'completed') ?? week.days[0];
          const here = marker?.weekIndex === w ? marker : null;
          return (
            // Weeks are split by a wider gap, with no divider line.
            <li key={week.id} ref={week.current ? currentRef : undefined} className="relative min-w-0 px-3 first:pl-0 last:pr-0 sm:px-5"
              style={{ flex: `${Math.max(week.days.length, 1)} 1 0`, minWidth: Math.max(week.days.length * (MIN_SEGMENT_PX + 4), MIN_LABEL_PX) + 24 }}>
              <div className="relative">
                {here ? (
                  <span aria-hidden className={`absolute bottom-full mb-3 flex flex-col whitespace-nowrap text-xs ${markerAlign((here.dayIndex + 0.5) / week.days.length)}`}
                    style={{ left: `${((here.dayIndex + 0.5) / week.days.length) * 100}%` }}>
                    <span><span className="font-medium text-gold-fg">You are here</span><span className="text-muted"> · {here.label}</span></span>
                  </span>
                ) : null}
                <ul className="flex gap-1">
                  {week.days.map((day, d) => (
                    <li key={day.id} className="min-w-0 flex-1"
                      onPointerEnter={(event) => {
                        const box = trackRef.current!.getBoundingClientRect(), cell = event.currentTarget.getBoundingClientRect();
                        setHover({ week: w, day: d, x: cell.left - box.left + trackRef.current!.scrollLeft + cell.width / 2 });
                      }}>
                      <Link to={dayPath(week.id, day.id)} aria-label={`${week.title} · ${day.label}: ${DAY_STATE_LABELS[day.state]}${here?.dayIndex === d ? ' (you are here)' : ''}`}
                        className="group block rounded-[4px] py-1.5">
                        <span className={`relative block h-4 rounded-[4px] transition-[filter] group-hover:brightness-125 ${DAY_SEGMENT_STYLES[day.state]}`}>
                          {here?.dayIndex === d ? <span aria-hidden className="absolute -top-3.5 left-1/2 size-0 -translate-x-1/2 border-x-4 border-t-[5px] border-x-transparent border-t-gold" /> : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              {/* On phones a day is too thin to tap, so the whole week opens its first unfinished day. */}
              {opens ? <Link to={dayPath(week.id, opens.id)} aria-hidden tabIndex={-1} className="absolute inset-x-0 top-0 h-7 sm:hidden" /> : null}
              <p className={`mt-1 flex items-baseline justify-between gap-1 whitespace-nowrap text-xs ${week.current ? 'font-semibold text-gold-fg' : 'text-muted'}`}>
                <span>{week.title}</span>
                <span className="tabular-nums">{done}/{week.days.length}</span>
              </p>
            </li>
          );
        })}
      </ol>
      {hovered && hover ? (
        // The track scrolls, which clips anything above it, so the tooltip sits in the room left for the marker.
        <ChartTooltip x={hover.x} y={40} dense>
          <span className="text-muted">{weeks[hover.week]!.title} · {hovered.label}</span>
          <span className="font-medium">{DAY_STATE_LABELS[hovered.state]}</span>
        </ChartTooltip>
      ) : null}
    </div>
  );
}

/** Keeps the marker's label inside the track near either end. */
const markerAlign = (at: number) => (at < 0.25 ? '' : at > 0.75 ? '-translate-x-full' : '-translate-x-1/2');
