import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDownIcon, ArrowUpIcon, StepIcon } from './icons';
import { SectionTitle } from './ui';

// Home widgets (decision 0074): a stat card and the small marks drawn inside one.

/**
 * A boxed headline number with its caption, like a Panel. With `to`, the whole card is one link (named
 * by its title) with a chevron in the heading row. `children` sits beside the number when `aside`, else
 * below it. `sm` is a compact tile for a row of figures (the Mesocycle dashboard).
 */
export function StatCard({ id, icon, title, to, value, unit, caption, aside = false, size = 'md', big = false, children, className = '' }: {
  id: string; icon: ReactNode; title: string; to?: string;
  /** The headline, already formatted; null shows an em dash. */
  value: ReactNode; unit?: ReactNode; caption?: ReactNode; aside?: boolean; size?: 'md' | 'sm';
  /** A larger figure for a small card with no ring or chart, so it stands as tall as one that has (Progress). */
  big?: boolean; children?: ReactNode; className?: string;
}) {
  const sm = size === 'sm';
  const heading = <h2 id={id} className="flex min-w-0 items-center gap-2 text-base font-semibold"><SectionTitle icon={icon}>{title}</SectionTitle></h2>;
  const box = `flex min-w-0 flex-col rounded-card bg-surface ${sm ? 'p-4' : 'p-4 sm:p-5'} ${className}`;
  const body = <>
    <div className={`flex items-center justify-between gap-2 ${sm ? 'mb-1' : 'mb-2 min-h-7'}`}>
      {heading}{to ? <span aria-hidden className="text-muted transition-colors group-hover:text-text"><StepIcon direction="next" /></span> : null}
    </div>
    <div className={`flex flex-1 gap-4 ${aside ? 'flex-wrap items-center justify-between' : 'flex-col'}`}>
      <div className="min-w-0">
        <p className={`font-semibold leading-tight tabular-nums ${big ? 'text-[2.1rem]' : sm ? 'text-2xl' : 'text-3xl'}`}>
          {value ?? '—'}{unit ? <span className="ml-1 text-base font-medium text-muted">{unit}</span> : null}
        </p>
        {caption ? <p className="mt-0.5 text-sm text-muted">{caption}</p> : null}
      </div>
      {children ? <div className={aside ? 'shrink-0' : 'mt-auto'}>{children}</div> : null}
    </div>
  </>;
  if (to) {
    return (
      <Link to={to} aria-labelledby={id} className={`group transition-colors hover:bg-surface-raised ${box}`}>{body}</Link>
    );
  }
  return <section aria-labelledby={id} className={box}>{body}</section>;
}

/** A thin gold bar for a count against its total. `label` names it for screen readers. */
export function Meter({ value, max, label, className = '' }: { value: number; max: number; label: string; className?: string }) {
  const share = max ? Math.min(1, value / max) : 0;
  return (
    // Spans, so a Meter can sit inside a button.
    <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}
      className={`block h-1.5 overflow-hidden rounded-full bg-line ${className}`}>
      <span className="block h-full rounded-full bg-gold transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.round(share * 100)}%` }} />
    </span>
  );
}

/**
 * A ring that fills clockwise from the top with `value / max` (full past the max). `label` is the
 * reading for screen readers; `children` goes in the middle.
 */
export function Ring({ value, max, label, children, size = 'md' }: { value: number; max: number; label: string; children?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const r = 44, length = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className={`relative grid shrink-0 place-items-center ${{ sm: 'size-16', md: 'size-24', lg: 'size-32' }[size]}`}>
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="6" className="stroke-line" />
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="6" strokeLinecap="round" stroke="var(--color-chart-bar)"
          strokeDasharray={`${share * length} ${length}`} className="transition-[stroke-dasharray] duration-500 motion-reduce:transition-none" />
      </svg>
      <div aria-hidden className="relative text-center leading-tight">{children}</div>
    </div>
  );
}

/**
 * A change against an earlier figure, such as "+12" or "−55" sets: green with an up arrow when higher,
 * red with a down arrow when lower, so colour is never the only cue. `label` finishes the screen-reader
 * text ("since last week").
 */
export function ChangeLabel({ change, label }: { change: number; label: string }) {
  if (!change) return <span className="text-xs text-muted">No change <span className="sr-only">{label}</span></span>;
  const up = change > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums [&>svg]:size-3 ${up ? 'text-success' : 'text-danger'}`}>
      {up ? <ArrowUpIcon /> : <ArrowDownIcon />}{up ? '+' : '−'}{Math.abs(change).toLocaleString()}<span className="sr-only"> {label}</span>
    </span>
  );
}

/** A calendar date as a small tile: "SUN / 6 / DEC". `date` is "YYYY-MM-DD". */
export function DateTile({ date }: { date: string }) {
  const d = new Date(`${date}T12:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(d);
  return (
    <div aria-hidden className="flex w-16 shrink-0 flex-col items-center rounded-card bg-text/5 py-2 leading-tight">
      <span className="text-xs uppercase text-muted">{part({ weekday: 'short' })}</span>
      <span className="text-2xl font-semibold tabular-nums">{part({ day: 'numeric' })}</span>
      <span className="text-xs uppercase text-muted">{part({ month: 'short' })}</span>
    </div>
  );
}
