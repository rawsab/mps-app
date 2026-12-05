import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/** `label` is the plain text (button summary, accessible name); `display` optionally renders it, e.g. as a pill. */
type Option<T extends string> = { value: T; label: string; display?: ReactNode; count?: number };

type Props<T extends string> = {
  label: string;
  options: Option<T>[];
  selected: T[];
  onChange: (next: T[]) => void;
  /** Shown in the panel under the options, e.g. how multiple selections combine. */
  hint?: ReactNode;
};

/**
 * Notion-style filter: a button naming the current selection, opening a checkbox panel.
 * Closes on Escape (focus returns to the button) and on a click outside.
 */
export function MultiSelectFilter<T extends string>({ label, options, selected, onChange, hint }: Props<T>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (value: T) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : options.map((o) => o.value).filter((v) => v === value || selected.includes(v)));

  const summary =
    selected.length === 0
      ? 'Any'
      : selected.length <= 2
        ? options.filter((o) => selected.includes(o.value)).map((o) => o.label).join(', ')
        : `${selected.length} selected`;

  return (
    // Use the toolbar's left edge when space is tight, and the button's right edge on wide layouts.
    <div ref={root} className="@4xl:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${label}: ${summary}`}
        onClick={() => setOpen((o) => !o)}
        className={`flex min-h-[2.125rem] items-center gap-2 rounded-full px-3 text-sm transition-colors hover:text-text pointer-coarse:min-h-11 ${
          selected.length ? 'bg-surface-selected text-text' : 'bg-surface text-muted hover:bg-surface-raised'
        }`}
      >
        <span>{label}</span>
        {selected.length ? (
          <span className="rounded-full bg-gold/15 px-1.5 text-xs font-medium text-gold-fg">{selected.length}</span>
        ) : null}
        <svg aria-hidden viewBox="0 0 16 16" className={`ml-auto size-4 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open ? (
        <div
          id={panelId}
          role="group"
          aria-label={label}
          className="filter-panel absolute left-0 top-full z-20 mt-1.5 w-64 max-w-full rounded-card border border-line/60 bg-surface p-1.5 shadow-popover @4xl:right-0 @4xl:left-auto @4xl:max-w-none"
        >
          {options.map((o) => (
            <label
              key={o.value}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-inner px-2.5 text-sm text-text hover:bg-surface-raised sm:min-h-9"
            >
              <input type="checkbox" className="size-4 accent-gold" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
              <span className="flex-1">{o.display ?? o.label}</span>
              {o.count !== undefined ? <span className="text-xs tabular-nums text-muted">{o.count}</span> : null}
            </label>
          ))}
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-line px-2.5 pt-1.5">
            {hint ? <p className="text-xs text-muted">{hint}</p> : <span />}
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => onChange([])}
              className="min-h-9 shrink-0 rounded-inner px-2 text-xs text-muted hover:text-text disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
