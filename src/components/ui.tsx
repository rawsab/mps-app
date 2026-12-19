import type { ComponentPropsWithRef, InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { IconButton } from './controls';
import { CloseIcon, EyeIcon, EyeOffIcon, InfoIcon } from './icons';
import { NoticePresence } from './NoticePresence';

type ButtonVariant = 'primary' | 'secondary' | 'on-raised' | 'ghost' | 'ghost-danger' | 'ghost-gold' | 'on-alert' | 'danger';
type ButtonProps = ComponentPropsWithRef<'button'> & { variant?: ButtonVariant; busy?: boolean; size?: 'default' | 'compact' | 'icon' };

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-gold text-on-gold font-semibold hover:bg-gold-hover',
  secondary: 'bg-surface-raised text-text hover:bg-surface-selected',
  // For a button inside a raised card, where `secondary` would match the card's own fill.
  'on-raised': 'bg-surface-selected text-text hover:bg-[color-mix(in_oklab,var(--color-text)_8%,var(--color-surface-selected))]',
  ghost: 'text-muted hover:bg-surface-raised hover:text-text',
  // Text only, for a destructive action beside ghost buttons.
  'ghost-danger': 'text-danger hover:bg-danger/10',
  // Text only, for an action inside a gold-tinted panel.
  'ghost-gold': 'text-gold-fg hover:bg-gold/10',
  // White text on a translucent red fill, for an action inside a red Alert; it deepens on hover.
  'on-alert': 'bg-danger/10 text-text hover:bg-danger/20',
  danger: 'bg-danger/10 text-danger hover:bg-danger/20',
};
const buttonBase = 'btn-motion inline-flex items-center justify-center gap-1.5 text-sm font-medium';
const defaultButtonSize = 'min-h-11 px-5';

/**
 * A quiet text link to another page in the app: muted, with a → that nudges on hover and no
 * underline (decision 0086). It stays 44px tall for touch. `className` adds layout only, such as
 * `-my-3` to keep a header row's height.
 */
export function TextLink({ className = '', children, ...rest }: ComponentPropsWithRef<typeof Link> & { children: ReactNode }) {
  return (
    <Link className={`group/textlink inline-flex min-h-11 items-center gap-1.5 text-sm text-muted transition-colors hover:text-text ${className}`} {...rest}>
      <span>{children}</span>
      <span aria-hidden className="transition-transform duration-150 ease-ui group-hover/textlink:translate-x-0.5 motion-reduce:transition-none">→</span>
    </Link>
  );
}

/** A link that goes somewhere in the app, drawn as a Button. */
export function ButtonLink({ variant = 'secondary', className = '', ...rest }: ComponentPropsWithRef<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={`${buttonBase} rounded-full ${defaultButtonSize} ${BUTTON_STYLES[variant]} ${className}`} {...rest} />;
}

export function Button({ variant = 'primary', size = 'default', busy, className = '', children, disabled, ...rest }: ButtonProps) {
  const styles = BUTTON_STYLES[variant];
  // `icon` is a 36px square for inside a field bar (its radius is the bar's 16px minus the bar's 6px padding).
  const sizing = size === 'icon' ? 'size-9 rounded-[0.625rem]' : `rounded-full ${size === 'compact' ? 'min-h-[2.375rem] px-4 pointer-coarse:min-h-12' : defaultButtonSize}`;
  return (
    <button
      className={`${buttonBase} ${sizing} disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <Spinner small /> : null}
      {children}
    </button>
  );
}

/**
 * A borderless surface. `sm` padding for a compact card inside a list or sidebar; `none` for content
 * that runs to the edges, such as a thumbnail (it clips to the rounded corners). `fill="page"` is the tinted
 * raised fill, for a card that sits inside a Panel.
 */
export function Card({ children, className = '', padding = 'md', fill = 'surface', as: Tag = 'section' }: {
  children: ReactNode; className?: string; padding?: 'none' | 'sm' | 'md'; fill?: 'surface' | 'page'; as?: 'section' | 'div' | 'dl';
}) {
  const space = { none: 'overflow-hidden', sm: 'p-4', md: 'p-4 sm:p-5' }[padding];
  return <Tag className={`rounded-card ${fill === 'surface' ? 'bg-surface' : 'bg-surface-raised'} ${space} ${className}`}>{children}</Tag>;
}

/**
 * A page section's box (decision 0073). Wrap a whole section, heading included, and space panels
 * with a grid gap instead of divider lines. Rows inside keep their dividers, with no boxes of their own.
 * `row` is a slim card holding one list row. `disclosure` is for an AnimatedDisclosure, whose trigger brings its own height.
 */
export function Panel({ children, padding = 'md', tone = 'default', className = '' }: {
  children: ReactNode; padding?: 'row' | 'sm' | 'md' | 'disclosure'; tone?: 'default' | 'feature'; className?: string;
}) {
  const space = { row: 'px-3 py-2 sm:px-4', sm: 'p-3 sm:p-4', md: 'p-4 sm:p-4.5', disclosure: 'px-4 py-1 sm:px-4.5' }[padding];
  // `feature` is the one spotlight card on a page: a dark-to-gold gradient with grain (decision 0086).
  const surface = tone === 'feature' ? 'panel-feature' : 'bg-surface';
  // No border (owner request, 2026-12-04): the full surface fill sets the section apart from the page.
  return <div className={`min-w-0 rounded-card ${surface} ${space} ${className}`}>{children}</div>;
}

/** The look shared by every text control: ink fill, gold border and ring on focus. Add height, padding and a border colour. */
export const controlClass = 'rounded-card border bg-ink text-base text-text transition-[border-color,box-shadow] duration-150 placeholder:text-muted/60 focus:border-gold focus:shadow-focus focus:outline-none';

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | undefined; hint?: string };

/** Marks a label whose field is required to publish. Fields use `aria-required`, not `required`, so incomplete drafts still autosave. */
export function RequiredMark() {
  return <span aria-hidden className="ml-0.5 text-muted">*</span>;
}

/** The legend for `RequiredMark`, once per form. */
export function RequiredNote({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-muted ${className}`}>* Required to publish</p>;
}

/** `aria-describedby` for a control inside a FieldShell. */
export function fieldDescription(id: string, error?: string, hint?: ReactNode) {
  return [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
}

/** Label, hint and error around one control. Give the control `id` and `aria-describedby={fieldDescription(…)}`. */
export function FieldShell({ id, label, required, hint, error, className = '', ref, children }: {
  id: string; label: ReactNode; required?: boolean | undefined; hint?: ReactNode; error?: string | undefined; className?: string; ref?: Ref<HTMLDivElement>; children: ReactNode;
}) {
  return (
    <div ref={ref} className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
        {required ? <RequiredMark /> : null}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({ label, error, hint, className = '', required, type, ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const input = (
    <input
      id={id}
      type={isPassword && shown ? 'text' : type}
      aria-required={required || undefined}
      aria-invalid={error ? true : undefined}
      aria-describedby={fieldDescription(id, error, hint)}
      className={`min-h-11 w-full border-line/60 px-3 ${isPassword ? 'pr-12 ' : ''}${controlClass}`}
      {...rest}
    />
  );
  return (
    <FieldShell id={id} label={label} required={required} hint={hint} error={error} className={className}>
      {isPassword ? (
        <div className="relative">
          {input}
          <IconButton label={shown ? 'Hide password' : 'Show password'} size="sm" aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute right-1 top-1/2 -translate-y-1/2">
            {shown ? <EyeOffIcon /> : <EyeIcon />}
          </IconButton>
        </div>
      ) : input}
    </FieldShell>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string | undefined; hint?: string };

export function TextAreaField({ label, error, hint, className = '', ...rest }: TextAreaProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} className={className}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={fieldDescription(id, error, hint)}
        className={`min-h-24 resize-y border-line/60 px-3 py-2.5 ${controlClass}`}
        {...rest}
      />
    </FieldShell>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string | undefined; hint?: string; children: ReactNode };

export function SelectField({ label, error, hint, children, className = '', required, ...rest }: SelectProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} required={required} hint={hint} error={error} className={className}>
      {/* The chevron and its right padding come from the global select rule in index.css. */}
      <select
        id={id}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={fieldDescription(id, error, hint)}
        className="min-h-11 w-full rounded-card border border-line/60 bg-ink pl-3 text-base text-text transition-[border-color] duration-150 focus:border-gold focus:outline-none"
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  );
}

type AlertProps = { tone?: 'error' | 'info' | 'note' | 'success'; title?: string; /** Shown inline before the title. */ icon?: ReactNode; children: ReactNode; onDismiss?: () => void; visible?: boolean; className?: string };

/** Keep conditional alerts mounted with `visible` so cleared messages can animate out. */
export function Alert({ visible = true, className, ...props }: AlertProps) {
  return <NoticePresence visible={visible} className={className}><AlertBody {...props} /></NoticePresence>;
}

function AlertBody({ tone = 'error', title, icon, children, onDismiss }: AlertProps) {
  const styles = {
    error: 'bg-danger/10 text-danger',
    info: 'bg-gold/10 text-text',
    // Grey, for context that needs no action.
    note: 'bg-surface-raised/40 text-text',
    success: 'bg-success/10 text-success',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-card px-3.5 py-3 text-sm ${styles}`}>
      {tone === 'note' ? (
        <InfoIcon className="mt-0.5 size-4 shrink-0 text-muted" />
      ) : null}
      <div className="min-w-0 flex-1">
        {title ? <p className={`font-semibold ${icon ? 'flex items-center gap-1.5' : ''}`}>{icon}{title}</p> : null}
        {/* With a title, the text after it is a little fainter so the title leads. */}
        <div className={`text-pretty ${title ? 'opacity-80' : ''}`}>{children}</div>
      </div>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} aria-label="Dismiss"
          className="-my-1.5 -mr-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-card opacity-80 hover:bg-current/10 hover:opacity-100">
          <CloseIcon />
        </button>
      ) : null}
    </div>
  );
}

export function Spinner({ small, label }: { small?: boolean; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2 text-muted">
      <span
        aria-hidden
        className={`${small ? 'size-4' : 'size-6'} animate-spin rounded-full border-2 border-current border-t-transparent`}
      />
      {label ? <span className="text-sm">{label}</span> : null}
    </span>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-start gap-2">
      <h2 className="text-base font-semibold text-text">{title}</h2>
      {children ? <div className="text-sm text-muted">{children}</div> : null}
      {action}
    </Card>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="break-words text-[1.875rem] font-medium leading-[1.15] tracking-[-0.04em] text-text sm:text-[2.125rem]">{children}</h1>;
}

export function PageHeader({ title, subtitle, actions, leading, spacing = 'default' }: {
  title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; leading?: ReactNode; spacing?: 'default' | 'roomy';
}) {
  return (
    // min-h-11 matches a header button, so the title doesn't shift when an action hides.
    <header className={`flex min-h-11 flex-wrap items-end justify-between gap-3 ${spacing === 'roomy' ? 'mb-8 sm:mb-10' : 'mb-6'}`}>
      <div className="flex min-w-0 items-center gap-4">
        {leading}
        <div className="min-w-0">
          <PageTitle>{title}</PageTitle>
          {subtitle ? <p className="mt-2 text-sm leading-normal text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions}
    </header>
  );
}

export type Crumb = { label: string; to: string };

/**
 * "Coach workspace / Clients / Maya Chen / Program" above a coach page's title (decisions 0085, 0089).
 * Plain text in line with the title. Earlier steps link back up; `current` is left out while it loads.
 * `className` is the margin below; pass "" inside a grid that spaces its children. `root` names the
 * first step for pages outside the coach workspace.
 */
export function Breadcrumb({ trail = [], current, className = 'mb-4', root = 'Coach workspace' }: { trail?: readonly Crumb[]; current?: string | undefined; className?: string; root?: string }) {
  const separator = <span aria-hidden className="text-muted/40">/</span>;
  return (
    <nav aria-label="Breadcrumb" className={className}>
      {/* py-2 keeps the old pill's height, so the bell beside it stays level. */}
      <ol role="list" className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 py-2 text-xs">
        <li className="text-muted">{root}</li>
        {trail.map((crumb) => (
          <li key={crumb.to} className="flex min-w-0 items-center gap-2.5">
            {separator}<Link to={crumb.to} className="truncate text-muted hover:text-text">{crumb.label}</Link>
          </li>
        ))}
        {current ? (
          <li className="flex min-w-0 items-center gap-2.5">
            {separator}<span aria-current="page" className="truncate font-medium text-text">{current}</span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}

/** Every badge is a filled pill with no border (owner request, 2026-12-04): the text colour tints the fill. */
const BADGE_STYLES = {
  neutral: 'text-muted bg-current/10',
  gold: 'text-gold-fg bg-current/10',
  danger: 'text-danger bg-current/10',
  success: 'text-success bg-current/10',
  info: 'text-info bg-current/10',
  violet: 'text-violet bg-current/10',
  // Grey fills, for kind labels on rows (Section, Exercise).
  raised: 'text-muted bg-surface-raised',
  'gold-soft': 'text-gold-fg bg-current/10',
  quiet: 'text-muted bg-surface-raised',
  'gold-tint': 'text-gold-fg bg-current/10',
} as const;

export type BadgeTone = keyof typeof BADGE_STYLES;

/** A key hint ("⌘K", "esc"); hidden from screen readers, so pair it with `aria-keyshortcuts`. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd aria-hidden className="rounded-[4px] bg-surface-raised px-1.5 py-0.5 font-sans text-[11px] leading-5 text-muted">{children}</kbd>;
}

/** `sm` is the compact label beside a heading. */
export function Badge({ children, tone = 'neutral', size = 'md', className = '' }: {
  children: ReactNode; tone?: BadgeTone; size?: 'sm' | 'md'; className?: string;
}) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 ${size === 'sm' ? 'text-[11px] font-medium leading-4' : 'text-xs'} ${BADGE_STYLES[tone]} ${className}`}>{children}</span>;
}

/** A page section's h2: gold icon, then the title. Add spacing with `className`. */
export function SectionHeading({ id, icon, children, className = '' }: { id?: string; icon: ReactNode; children: ReactNode; className?: string }) {
  return <h2 id={id} className={`flex items-center gap-2 text-base font-semibold ${className}`}><SectionTitle icon={icon}>{children}</SectionTitle></h2>;
}

/** A section heading's icon and text; put it inside an h2 with `flex items-center gap-2`, or use SectionHeading. */
export function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <><span aria-hidden className="inline-flex shrink-0 text-gold-fg">{icon}</span><span className="min-w-0">{children}</span></>;
}
