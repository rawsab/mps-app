import { useEffect, useId, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { IconButton } from './controls';
import { Button } from './ui';
import { CloseIcon } from './icons';

/**
 * Modal built on the native <dialog>: focus moves in and is trapped, Escape closes, and focus returns
 * to the opener on close. Mount it to open it; `onClose` should unmount it. However it unmounts, it
 * fades out on the way (see `leave`).
 */
export function Dialog({
  title,
  titleAside,
  description,
  onClose,
  children,
  footer,
  wide = false,
  bare = false,
  icon,
}: {
  title: string;
  /** Quieter text after the title, such as a meeting's time. Part of the dialog's accessible name. */
  titleAside?: string;
  /** A gold icon before the title, as on page section headings. */
  icon?: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /**
   * No title bar (`title` is only the accessible name), anchored near the top so it stays put as its
   * content changes height. For the command palette.
   */
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) {
      opener.current = document.activeElement;
      dialog.showModal();
    }
    // After the commit, so React has already detached the node.
    return () => queueMicrotask(() => leave(dialog, opener.current));
  }, []);

  // Closing asks the owner to unmount instead of calling close(), which would hide the dialog a frame
  // before the exit animation could start.
  return (
    <dialog
      ref={ref}
      aria-label={bare ? title : undefined}
      aria-labelledby={bare ? undefined : `${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Browsers can refuse to cancel a repeated Escape and close anyway.
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself; clicks inside land on its content.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // A faint border (over decision 0090's none) and the shadow set it off the scrim.
      className={`dialog ${bare ? 'mx-auto mb-auto mt-[12dvh] max-h-[min(34rem,calc(88dvh-1rem))] w-[min(40rem,calc(100vw-2rem))]' : `m-auto max-h-[min(40rem,calc(100dvh-2rem))] ${wide ? 'w-[min(48rem,calc(100vw-2rem))]' : 'w-[min(34rem,calc(100vw-2rem))]'}`} overflow-hidden rounded-card border border-text/10 bg-surface p-0 text-text shadow-dialog backdrop:bg-ink/75 backdrop:backdrop-blur-sm`}
    >
      {bare ? <div className="flex max-h-[inherit] flex-col">{children}</div> : <ScrollFrame
        header={
          // The title sits on the close button's centre line; a description goes underneath.
          <div className="flex items-start justify-between gap-3 border-b border-text/10 pb-4 pl-5 pr-3 pt-3.5 sm:pb-5 sm:pl-6 sm:pr-3.5 sm:pt-4">
            <div className="min-w-0">
              <h2 id={`${id}-title`} className="flex min-h-9 flex-wrap items-baseline gap-x-3.5 gap-y-0.5 text-lg font-semibold">
                {icon ? <span aria-hidden className="inline-flex shrink-0 translate-y-0.5 self-center text-gold-fg">{icon}</span> : null}
                <span>{title}</span>
                {titleAside ? <span className="font-normal text-muted">{titleAside}</span> : null}
              </h2>
              {description ? (
                <p id={`${id}-description`} className="mt-0.5 text-sm text-muted">
                  {description}
                </p>
              ) : null}
            </div>
            <IconButton label="Close" size="sm" onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </div>
        }
        footer={footer ? <div className="flex flex-wrap items-center justify-end gap-2 px-5 pb-5 pt-4 sm:px-6 sm:pb-6">{footer}</div> : null}
      >
        {children}
      </ScrollFrame>}
    </dialog>
  );
}

/**
 * Header, scrolling body and footer. A fade appears under the header or over the footer only while
 * content is scrolled out of sight there, so a short dialog is one unbroken surface (decision 0090).
 */
function ScrollFrame({ header, footer, children }: { header: ReactNode; footer: ReactNode; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ above: false, below: false });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      const above = el.scrollTop > 0;
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      setEdges((was) => (was.above === above && was.below === below ? was : { above, below }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    // jsdom has no ResizeObserver.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    if (content.current) observer?.observe(content.current);
    return () => {
      el.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, []);

  // A fade over the scrolled-off edge instead of a rule (decision 0090). The surface colour follows the theme.
  const fade = (on: boolean, side: 'top' | 'bottom') =>
    `pointer-events-none absolute inset-x-0 h-10 from-surface to-transparent transition-opacity duration-150 ${side === 'top' ? 'top-0 bg-linear-to-b' : 'bottom-0 bg-linear-to-t'} ${on ? 'opacity-50' : 'opacity-0'}`;
  return (
    <div className="flex max-h-[inherit] flex-col">
      <header>{header}</header>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <div ref={content}>{children}</div>
        </div>
        <div aria-hidden className={fade(edges.above, 'top')} />
        <div aria-hidden className={fade(edges.below, 'bottom')} />
      </div>
      {footer ? <footer>{footer}</footer> : null}
    </div>
  );
}

/**
 * Plays the exit on the node React just removed: it goes back on <body> as an inert, non-modal copy
 * (inputs keep what was typed), fades out with its scrim and is then dropped. Owners mostly close a
 * dialog by unmounting it, so this is the one place every exit passes through.
 */
function leave(dialog: HTMLDialogElement, opener: Element | null) {
  // StrictMode's rehearsal unmount keeps the node in place.
  if (dialog.isConnected) return;
  // Unmounting an open modal drops focus on <body>; send it back unless something else took it.
  const active = document.activeElement;
  if (opener instanceof HTMLElement && opener.isConnected && (!active || active === document.body)) {
    opener.focus({ preventScroll: true });
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  dialog.inert = true;
  dialog.setAttribute('data-leaving', '');
  dialog.setAttribute('open', '');
  document.body.append(dialog);
  const drop = () => dialog.remove();
  dialog.addEventListener('animationend', (e) => { if (e.target === dialog) drop(); });
  window.setTimeout(drop, 400);
}

/** A group of related fields in a dialog: a raised box with no border, like a page panel (decision 0090). */
export const DIALOG_BOX = 'grid gap-4 rounded-card bg-surface-raised p-5';

/** `DIALOG_BOX` as a section. Give it `aria-labelledby` or a heading inside. */
export function DialogSection({ children, className = '', ...rest }: { children: ReactNode; className?: string } & Omit<HTMLAttributes<HTMLElement>, 'className'>) {
  return <section className={`${DIALOG_BOX} ${className}`} {...rest}>{children}</section>;
}

/** The padded content area of a dialog. Lay out its children with `className`, e.g. `grid gap-4`. */
export function DialogBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`p-5 pb-6 sm:p-6 sm:pb-7 ${className}`}>{children}</div>;
}

/**
 * Cancel plus one confirming action. While `pending` the dialog can't be dismissed and the
 * confirming button shows a spinner; close it from `onConfirm`'s success handler.
 */
export function ConfirmDialog({ title, description, confirmLabel, cancelLabel = 'Cancel', tone = 'primary', pending = false, disabled = false, onConfirm, onClose, children }: {
  title: string;
  description?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  pending?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog title={title} description={description} onClose={() => { if (!pending) onClose(); }} footer={<>
      <Button variant="secondary" disabled={pending} onClick={onClose}>{cancelLabel}</Button>
      <Button variant={tone} busy={pending} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
    </>}>
      {children}
    </Dialog>
  );
}
