import { useLayoutEffect, useRef, useState, type ChangeEvent, type ComponentPropsWithRef, type ReactNode } from 'react';

type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label'> & {
  /** The accessible name; icon buttons have no visible text. */
  label: string;
  size?: 'sm' | 'md';
  /** Hover colour: `danger` for remove and delete. */
  tone?: 'default' | 'danger';
  /** The lift-and-press motion from `btn-motion`, for controls that sit alone (sidebar, header). */
  lift?: boolean;
};

/** A square, borderless button holding one icon: close, ⋯ menus, remove. */
export function IconButton({ label, size = 'md', tone = 'default', lift = false, type = 'button', className = '', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={`${lift ? 'btn-motion' : 'transition-colors'} inline-flex ${size === 'sm' ? 'size-9' : 'size-11'} shrink-0 items-center justify-center rounded-card text-muted hover:bg-surface-raised ${tone === 'danger' ? 'hover:text-danger' : 'hover:text-text'} disabled:opacity-40 ${className}`}
      {...rest}
    />
  );
}

type Option<T extends string> = { value: T; label: ReactNode; icon?: ReactNode };

type ThumbBox = { left: number; top: number; width: number; height: number };

/**
 * One-of-a-few switch on a rounded track (decision 0086). The track is a tint of the text colour, so it
 * shows on the page, in panels and in dialogs alike. A thumb slides and resizes to the chosen option.
 * Use Tabs when the options swap a whole panel.
 */
export function SegmentedControl<T extends string>({ label, options, value, onChange, size = 'sm', optionClassName = '' }: {
  label: string; options: readonly Option<T>[]; value: T | null; onChange: (value: T) => void; size?: 'sm' | 'md'; optionClassName?: string;
}) {
  const height = size === 'md' ? 'min-h-11' : 'min-h-[2.125rem]';
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<ThumbBox | null>(null);
  // The thumb only animates once it has been placed, so it doesn't slide in from the left on mount.
  const [placed, setPlaced] = useState(false);
  const optionKey = options.map((option) => option.value).join('|');

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => {
      const selected = el.querySelector<HTMLElement>(':scope > button[aria-pressed="true"]');
      const next = selected ? { left: selected.offsetLeft, top: selected.offsetTop, width: selected.offsetWidth, height: selected.offsetHeight } : null;
      setThumb((current) => current && next && current.left === next.left && current.top === next.top
        && current.width === next.width && current.height === next.height ? current : next);
    };
    measure();
    // Fonts loading, wrapping and option labels changing all move the selected option.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const button of el.querySelectorAll(':scope > button')) observer.observe(button);
    return () => observer.disconnect();
  }, [value, optionKey]);

  useLayoutEffect(() => {
    if (!thumb || placed) return;
    const frame = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(frame);
  }, [thumb, placed]);

  return (
    <div ref={track} role="group" aria-label={label} className="relative flex rounded-full bg-text/[0.06] p-0.5">
      {thumb ? (
        <span aria-hidden style={{ width: thumb.width, height: thumb.height, transform: `translate(${thumb.left}px, ${thumb.top}px)` }}
          className={`pointer-events-none absolute left-0 top-0 rounded-full bg-text/10 ${placed ? 'transition-[transform,width,height] duration-200 ease-ui motion-reduce:transition-none' : ''}`} />
      ) : null}
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={`relative ${height} rounded-full px-4 text-sm transition-colors pointer-coarse:min-h-12 ${optionClassName} ${value === option.value ? 'font-medium text-text' : 'text-muted hover:text-text'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A rounded filter or picker pill, a tint of the text colour that deepens while pressed (like the Clients filters). Put a row of them in a `role="group"`. */
export function Chip({ pressed, size = 'sm', className = '', type = 'button', ...rest }: ComponentPropsWithRef<'button'> & { pressed: boolean; size?: 'sm' | 'md' }) {
  return (
    <button type={type} aria-pressed={pressed}
      className={`${size === 'md' ? 'min-h-12 px-5' : 'min-h-10 px-4'} rounded-full py-2 text-left text-sm transition-colors ${pressed ? 'bg-text/15 font-medium text-text' : 'bg-text/[0.06] text-muted hover:bg-text/10 hover:text-text'} ${className}`}
      {...rest} />
  );
}

/** An on/off choice as a pill that deepens when on (weekdays, services). Set horizontal padding with `className`. */
export function ToggleButton({ pressed, className = '', type = 'button', ...rest }: ComponentPropsWithRef<'button'> & { pressed: boolean }) {
  return (
    <button type={type} aria-pressed={pressed}
      className={`min-h-11 rounded-full text-sm transition-colors ${pressed ? 'bg-text/15 font-medium text-text' : 'bg-text/[0.06] text-muted hover:bg-text/10 hover:text-text'} ${className}`}
      {...rest} />
  );
}

/**
 * Underlined tabs over one panel. Give the panel `id={panelId}`, `role="tabpanel"` and
 * `aria-labelledby={`${idPrefix}-${value}`}`. Arrow keys, Home and End move between tabs.
 */
export function Tabs<T extends string>({ label, options, value, onChange, idPrefix, panelId, className = '' }: {
  label: string; options: readonly Option<T>[]; value: T; onChange: (value: T) => void; idPrefix: string; panelId: string; className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  // The gold line slides to the selected tab; it appears in place on mount, so nothing animates then.
  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    const measure = () => {
      const tab = root.querySelector<HTMLElement>('[aria-selected="true"]');
      if (tab) setBar({ left: tab.offsetLeft, width: tab.offsetWidth });
    };
    measure();
    // On a narrow screen the row scrolls sideways; keep the selected tab in view.
    root.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [value, options]);
  return (
    <div ref={list} role="tablist" aria-label={label} className={`relative flex min-w-0 max-w-full gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
      {bar ? <span aria-hidden className="tab-bar pointer-events-none absolute bottom-0 left-0 h-0.5 bg-gold" style={{ width: bar.width, transform: `translateX(${bar.left}px)` }} /> : null}
      {options.map((option, index) => (
        <button
          key={option.value}
          role="tab"
          type="button"
          id={`${idPrefix}-${option.value}`}
          tabIndex={value === option.value ? 0 : -1}
          aria-selected={value === option.value}
          aria-controls={panelId}
          onKeyDown={(event) => {
            const last = options.length - 1;
            const next = { ArrowLeft: index === 0 ? last : index - 1, ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            onChange(options[next]!.value);
            document.getElementById(`${idPrefix}-${options[next]!.value}`)?.focus();
          }}
          // Commit a focused field during click, so a banner it raises cannot move this tab
          // between pointer-down and click and swallow the switch.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.currentTarget.focus();
            onChange(option.value);
          }}
          className={`inline-flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm ${value === option.value ? 'font-medium text-text' : 'text-muted hover:text-text'}`}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A muted, inline checkbox for view options ("Hide cancelled"). */
export function Checkbox({ label, checked, onChange, className = '', dense = false }: {
  label: ReactNode; checked: boolean; onChange: (event: ChangeEvent<HTMLInputElement>) => void; className?: string;
  /** A shorter row, for checkboxes stacked in a list. */
  dense?: boolean;
}) {
  return (
    <label className={`flex ${dense ? 'min-h-8' : 'min-h-11'} cursor-pointer items-center gap-2 text-sm text-muted ${className}`}>
      <input type="checkbox" className="size-4 accent-gold" checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}
