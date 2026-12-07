import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Card, type BadgeTone } from '@/components/ui';
import { ColumnTrend } from '@/components/ColumnTrend';
import { Sparkline } from '@/components/Sparkline';
import { Meter } from '@/components/widgets';
import { ArrowUpRightIcon } from '@/components/icons';
import { SAFE_HREF } from '@/domain/assistant/answer';
import type { Widget } from './api';

const TONE_TEXT = { good: 'text-success', warn: 'text-gold-fg', bad: 'text-danger' } as const;
const TONE_BADGE: Record<string, BadgeTone> = { good: 'success', warn: 'gold', bad: 'danger', info: 'info' };
const ROW_LIMIT = 8;
/** Counts read better as columns; measurements (weight, calories, load) as a line. */
const COUNT_UNITS = new Set(['entries', 'workouts']);

function Title({ children }: { children: string }) {
  return <p className="mb-2 text-sm font-semibold text-text">{children}</p>;
}

function Stats({ widget }: { widget: Extract<Widget, { kind: 'stats' }> }) {
  return (
    <Card padding="sm" fill="page">
      {widget.title ? <Title>{widget.title}</Title> : null}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {widget.items.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs text-muted">{item.label}</dt>
            {item.pill
              ? <dd className="mt-0.5"><Badge tone={item.pill === 'neutral' ? 'neutral' : TONE_BADGE[item.pill]}>{item.value}</Badge></dd>
              : <dd className={`mt-0.5 break-words text-sm font-semibold tabular-nums ${item.tone ? TONE_TEXT[item.tone] : 'text-text'}`}>{item.value}</dd>}
            {item.meter !== undefined ? <Meter value={item.meter} max={100} label={`${item.label}: ${item.meter}%`} className="mt-1.5" /> : null}
            {item.hint ? <dd className="mt-0.5 break-words text-xs text-muted">{item.hint}</dd> : null}
          </div>
        ))}
      </dl>
    </Card>
  );
}

function ListWidget({ widget }: { widget: Extract<Widget, { kind: 'list' }> }) {
  const [all, setAll] = useState(false);
  const rows = all ? widget.rows : widget.rows.slice(0, ROW_LIMIT);
  let group: string | undefined;
  return (
    <Card padding="sm" fill="page">
      <Title>{widget.title}</Title>
      {widget.rows.length === 0 ? <p className="text-sm text-muted">{widget.empty ?? 'Nothing to show.'}</p> : (
        <ul className="grid">
          {rows.map((row, i) => {
            const heading = row.group && row.group !== group ? row.group : null;
            group = row.group;
            const body = (
              <>
                {row.accent ? <span aria-hidden className="w-0.5 shrink-0 self-stretch rounded-full bg-gold" /> : null}
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm text-text">{row.title}</span>
                  {row.sub ? <span className="block break-words text-xs text-muted">{row.sub}</span> : null}
                </span>
                {row.badge ? <Badge size="sm" tone={row.tone ? TONE_BADGE[row.tone] : 'neutral'}>{row.badge}</Badge> : null}
                {row.pills?.length ? <span className="flex shrink-0 flex-wrap justify-end gap-1">{row.pills.map((pill) => <Badge key={pill.text} size="sm" tone={pill.tone ? TONE_BADGE[pill.tone] : 'neutral'}>{pill.text}</Badge>)}</span> : null}
              </>
            );
            return (
              <li key={i}>
                {heading ? <p className={`text-xs font-medium text-muted ${i ? 'mt-2.5' : ''} mb-0.5`}>{heading}</p> : null}
                {row.href && SAFE_HREF.test(row.href)
                  ? <Link to={row.href} className="-mx-2 flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-text/5">{body}</Link>
                  : <div className="-mx-2 flex items-start gap-2 px-2 py-1.5">{body}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {widget.rows.length > ROW_LIMIT && !all ? (
        <button type="button" onClick={() => setAll(true)} className="mt-1 text-xs font-medium text-gold-fg hover:underline">Show {widget.rows.length - ROW_LIMIT} more</button>
      ) : null}
    </Card>
  );
}

/** Short, wide cards to pages in the workspace. A link to anywhere else is dropped, not shown as text. */
function LinksWidget({ widget }: { widget: Extract<Widget, { kind: 'links' }> }) {
  const [all, setAll] = useState(false);
  const items = widget.items.filter((item) => SAFE_HREF.test(item.href));
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, ROW_LIMIT);
  return (
    <div>
      {widget.title ? <Title>{widget.title}</Title> : null}
      <ul className="grid gap-1.5">
        {shown.map((item, i) => (
          <li key={i}>
            <Link to={item.href} className="flex items-center gap-2 rounded-card bg-text/[0.06] px-3 py-2 text-text transition-colors hover:bg-text/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.label}</span>
                {item.sub ? <span className="block truncate text-xs text-muted">{item.sub}</span> : null}
              </span>
              {item.badge ? <Badge size="sm" tone={item.tone ? TONE_BADGE[item.tone] : 'neutral'}>{item.badge}</Badge> : null}
              <span aria-hidden className="text-muted"><ArrowUpRightIcon /></span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > ROW_LIMIT && !all ? (
        <button type="button" onClick={() => setAll(true)} className="mt-1 text-xs font-medium text-gold-fg hover:underline">Show {items.length - ROW_LIMIT} more</button>
      ) : null}
    </div>
  );
}

function Trend({ widget }: { widget: Extract<Widget, { kind: 'trend' }> }) {
  const { points, unit } = widget;
  const format = (v: number) => `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`.trim();
  return (
    <Card padding="sm" fill="page">
      <Title>{widget.title}</Title>
      {COUNT_UNITS.has(unit)
        ? <ColumnTrend slots={points.map((p, i) => ({ key: `${i}`, label: p.label, tick: points.length <= 8 || i % Math.ceil(points.length / 6) === 0 ? p.label.split(' to ')[0]! : '' }))} counts={points.map((p) => p.value)} noun={unit.replace(/s$/, '')} caption={widget.title} slotHeading="Day" />
        : <Sparkline points={points.map((p, i) => ({ key: `${i}`, label: p.label, value: p.value }))} format={format} caption={widget.title} pointHeading="Date" valueHeading={unit || 'Value'} />}
    </Card>
  );
}

/** One card drawn from data the function worked out. Unknown kinds draw nothing, so a newer function never breaks an older app. */
export function WidgetView({ widget }: { widget: Widget }) {
  switch (widget.kind) {
    case 'stats': return <Stats widget={widget} />;
    case 'list': return <ListWidget widget={widget} />;
    case 'links': return <LinksWidget widget={widget} />;
    case 'trend': return widget.points.length >= 2 ? <Trend widget={widget} /> : null;
    default: return null;
  }
}
