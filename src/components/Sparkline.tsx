import { useRef, useState } from 'react';
import { ChartTooltip } from './Tooltip';

export type SparkPoint = { key: string; label: string; value: number };

/**
 * A small line over a soft fill for one series, the latest point marked. The highest and lowest
 * values label the right edge; hovering shows the nearest point, and a hidden table carries the
 * numbers for screen readers. `format` writes a value with its unit.
 */
export function Sparkline({ points, format, caption, pointHeading, valueHeading, labelClassName = 'w-16 text-xs' }: {
  points: SparkPoint[]; format: (value: number) => string;
  /** Width and size of the value labels beside the line; narrow them when the labels are short. */
  labelClassName?: string;
  caption: string; pointHeading: string; valueHeading: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  // Pad the range so the highest and lowest values sit 15% in from the edges, on the dashed lines.
  // A flat line sits in the middle.
  const pad = ((max - min) * 0.15) / 0.7 || Math.max(1, Math.abs(max) * 0.01);
  const lo = min - pad, hi = max + pad;
  const at = (i: number) => ({ x: (i / (points.length - 1)) * 100, y: ((hi - points[i]!.value) / (hi - lo)) * 100 });
  const line = points.map((_, i) => `${i ? 'L' : 'M'}${at(i).x},${at(i).y}`).join(' ');
  const last = at(points.length - 1);
  const shown = hover ?? points.length - 1;
  const marker = at(shown);

  return (
    <div className="min-w-0">
      <div className="flex gap-2">
        <div ref={plotRef} className="relative h-20 min-w-0 flex-1" onPointerLeave={() => setHover(null)}
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setHover(Math.round(((event.clientX - box.left) / box.width) * (points.length - 1)));
          }}>
          <span aria-hidden className="absolute inset-x-0 top-[15%] border-t border-dashed border-line" />
          <span aria-hidden className="absolute inset-x-0 bottom-[15%] border-t border-dashed border-line" />
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <path d={`${line} L${last.x},100 L0,100 Z`} fill="var(--color-chart-bar)" opacity="0.12" />
            <path d={line} fill="none" stroke="var(--color-chart-bar)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* An HTML marker stays round however the plot stretches. */}
          <span aria-hidden className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-[var(--color-chart-bar)]"
            style={{ left: `${marker.x}%`, top: `${marker.y}%` }} />
          {hover !== null ? (
            <ChartTooltip x={(marker.x / 100) * (plotRef.current?.clientWidth ?? 0)} y={(marker.y / 100) * (plotRef.current?.clientHeight ?? 0) - 10} dense>
              <span className="text-muted">{points[hover]!.label}</span>
              <span className="font-medium tabular-nums">{format(points[hover]!.value)}</span>
            </ChartTooltip>
          ) : null}
        </div>
        {/* Beside the dashed lines that mark the highest and lowest values. */}
        <div aria-hidden className={`relative h-20 ${labelClassName} shrink-0 whitespace-nowrap text-right tabular-nums text-muted`}>
          <span className="absolute right-0 top-[15%] -translate-y-1/2">{format(max)}</span>
          <span className="absolute bottom-[15%] right-0 translate-y-1/2">{format(min)}</span>
        </div>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead><tr><th scope="col">{pointHeading}</th><th scope="col">{valueHeading}</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.key}><th scope="row">{p.label}</th><td>{format(p.value)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
