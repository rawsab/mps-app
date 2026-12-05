import { useEffect, useId, useRef, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { IconButton } from './controls';
import { MoreIcon } from './icons';
import { Button } from './ui';

/**
 * A disclosure of ordinary buttons: Tab navigates actions; Escape returns to the trigger. `sm` for a ⋯ inside a dense list row.
 * With `button`, the trigger is a secondary text button (such as "+ New") and the list opens below its left edge,
 * or its right edge with `button.alignEnd` (a button at the right of a row).
 */
export function ActionsMenu({ label, size = 'md', button, children }: {
  label: string; size?: 'sm' | 'md'; button?: { content: ReactNode; busy?: boolean; disabled?: boolean; alignEnd?: boolean }; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      {button ? <Button ref={trigger} variant="secondary" busy={button.busy} disabled={button.disabled} aria-expanded={open} aria-controls={id}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => { event.currentTarget.focus(); setOpen((value) => !value); }}>
        {button.content}<svg aria-hidden viewBox="0 0 16 16" className={`-mr-1 size-4 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m4 6 4 4 4-4" /></svg>
      </Button> : <IconButton ref={trigger} label={label} title={label} size={size} aria-expanded={open} aria-controls={id}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => { event.currentTarget.focus(); setOpen((value) => !value); }}>
        <MoreIcon />
      </IconButton>}
      {open ? <div id={id} aria-label={label} className={`absolute ${button ? `${button.alignEnd ? 'right-0' : 'left-0'} mt-1` : 'right-0'} top-full z-30 grid w-max min-w-52 max-w-[calc(100vw-2rem)] rounded-card border border-line/60 bg-surface p-1 shadow-lg`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('button')) {
            // Return focus before an action can open a dialog, so its opener remains mounted.
            trigger.current?.focus();
            setOpen(false);
          }
        }}>
        {children}
      </div> : null}
    </div>
  );
}

const actionItemClass = 'flex min-h-11 w-full items-center gap-2 rounded-card px-3 text-left text-sm hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40';

/** One action in an ActionsMenu; `danger` for remove and delete. */
export function ActionItem({ danger = false, className = '', type = 'button', ...rest }: ComponentPropsWithRef<'button'> & { danger?: boolean }) {
  return <button type={type} className={`${actionItemClass} ${danger ? 'text-danger' : ''} ${className}`} {...rest} />;
}
