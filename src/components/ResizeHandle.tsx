import { useRef } from 'react';

/**
 * A drag strip on one edge of a panel that sizes its width. Drag (pointer), arrow keys (keyboard) or
 * double-click (reset). `edge` is the side of the panel the strip sits on: a strip on the right edge
 * grows the panel when dragged right, one on the left edge grows it when dragged left. The parent
 * must be positioned, and clamps the width it gets back.
 */
export function ResizeHandle({ label, width, min, max, reset, edge, onResize, onDragging, className = '' }: {
  label: string; width: number; min: number; max: number; reset: number; edge: 'left' | 'right';
  onResize: (width: number) => void; onDragging: (dragging: boolean) => void; className?: string;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const sign = edge === 'right' ? 1 : -1;
  const end = () => { start.current = null; onDragging(false); };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onDoubleClick={() => onResize(reset)}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width };
        onDragging(true);
      }}
      onPointerMove={(e) => { if (start.current) onResize(start.current.width + sign * (e.clientX - start.current.x)); }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        // The arrow that points away from the panel makes it wider.
        onResize(width + (e.key === 'ArrowRight' ? sign : -sign) * 16);
      }}
      className={`group/resize absolute ${edge === 'right' ? '-right-1.5' : '-left-1.5'} top-0 z-[1] flex h-full w-3 cursor-col-resize touch-none justify-center focus:outline-none ${className}`}
    >
      <span aria-hidden className="h-full w-0.5 bg-transparent transition-colors group-hover/resize:bg-gold group-focus-visible/resize:bg-gold" />
    </div>
  );
}
