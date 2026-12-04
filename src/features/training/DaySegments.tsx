import type { MapDayState } from '@/domain/training/dashboard';

// A program week drawn as one bar split into its days (decision 0075), on the Mesocycle dashboard and Home.

export const DAY_STATE_LABELS: Record<MapDayState, string> = { completed: 'Completed', in_progress: 'In progress', next: 'Next', skipped: 'Skipped', open: 'Not started' };

export const DAY_SEGMENT_STYLES: Record<MapDayState, string> = {
  completed: 'bg-[var(--color-chart-bar)]',
  in_progress: 'bg-[var(--color-chart-bar)] opacity-45',
  next: 'border-2 border-gold',
  skipped: 'border border-dashed border-muted/60',
  open: 'bg-line',
};

/** One segment's mark; wrap it in a link for a bigger target. */
export function DaySegment({ state, className = '' }: { state: MapDayState; className?: string }) {
  return <span className={`block h-3 rounded-[4px] ${DAY_SEGMENT_STYLES[state]} ${className}`} />;
}

/** The states as a key, since colour isn't the only difference worth knowing. */
export function DaySegmentKey({ className = '' }: { className?: string }) {
  return (
    <ul aria-hidden className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted ${className}`}>
      {(['completed', 'in_progress', 'next', 'skipped', 'open'] as const).map((state) => (
        <li key={state} className="flex items-center gap-1.5"><span className={`h-2.5 w-5 rounded-[3px] ${DAY_SEGMENT_STYLES[state]}`} />{DAY_STATE_LABELS[state]}</li>
      ))}
    </ul>
  );
}
