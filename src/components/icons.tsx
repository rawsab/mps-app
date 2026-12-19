import type { SVGProps } from 'react';

/** Navigation glyphs drawn for this app on a 24px grid; stroke follows currentColor. */
function Icon({ children, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 shrink-0"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = () => (
  <Icon>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
  </Icon>
);

export const TrainingIcon = () => (
  <Icon>
    <path d="M6.5 6v12M3.5 8.5v7M17.5 6v12M20.5 8.5v7M6.5 12h11" />
  </Icon>
);

export const MesocycleIcon = () => (
  <Icon>
    <path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3M4.5 12a7.5 7.5 0 0 1 12.8-5.3" />
    <path d="M17.5 3.5v3.3h-3.3M6.5 20.5v-3.3h3.3M9.5 12h5" />
  </Icon>
);

export const NutritionIcon = () => (
  <Icon>
    <path d="M12 7c-1.2-1.4-3.3-1.9-5-.9-2.4 1.4-2.6 5-1.2 8.3C7 17.2 9 20 10.6 20c.6 0 .9-.3 1.4-.3s.8.3 1.4.3c1.6 0 3.6-2.8 4.8-5.6 1.4-3.3 1.2-6.9-1.2-8.3-1.7-1-3.8-.5-5 .9z" />
    <path d="M12 7c0-1.6.8-3 2.5-3.5" />
  </Icon>
);

export const ProgressIcon = () => (
  <Icon>
    <path d="M4 20h16M4.5 16l5-5 3.5 3.5L19.5 8" />
    <path d="M15 7.5h4.5V12" />
  </Icon>
);

export const ClientsIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
    <path d="M15.5 6a3 3 0 0 1 0 5.5M17.5 14.8c1.6.6 2.6 2 3 4.2" />
  </Icon>
);

export const TemplatesIcon = () => (
  <Icon>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M4 9.5h16M10 9.5V20" />
  </Icon>
);

export const ReviewsIcon = () => (
  <Icon>
    <path d="M4 13.5 6.5 5h11l2.5 8.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
    <path d="M4 13.5h4.5l1 2h5l1-2H20" />
  </Icon>
);

/** Filled, unlike the other glyphs: it's the bell button's only mark (decision 0088). */
export const BellIcon = () => (
  <Icon fill="currentColor">
    <path d="M6 9.5a6 6 0 0 1 12 0c0 4 1.5 6 2 6.5H4c.5-.5 2-2.5 2-6.5" />
    <path d="M10 19a2 2 0 0 0 4 0z" />
  </Icon>
);

export const MenuIcon = () => (
  <Icon>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
);

export const SidebarIcon = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </Icon>
);

export const SignOutIcon = () => (
  <Icon>
    <path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h10m-3-3 3 3-3 3" />
  </Icon>
);

/** Inline action glyphs, sized to sit beside button text. */
export const CopyIcon = () => (
  <Icon className="size-4 shrink-0">
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Icon>
);

/** An empty inbox tray, for "nothing waiting" states. */
export const InboxIcon = ({ className = 'size-5 shrink-0' }: { className?: string }) => (
  <Icon className={className}>
    <path d="M3.5 13.5h4.25l1.5 2.5h5.5l1.5-2.5h4.25" />
    <path d="M5.6 6.2 3.5 13.5v4a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4l-2.1-7.3a1.5 1.5 0 0 0-1.44-1.08H7.04A1.5 1.5 0 0 0 5.6 6.2Z" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon className="size-4 shrink-0" strokeWidth={2.2}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);
/** Two checks: marking many things done at once (a month paid, all activity read). */
export const DoubleCheckIcon = () => (
  <Icon className="size-4 shrink-0" strokeWidth={2.2}>
    <path d="m1.5 12.5 4.5 4.5L15.5 7.5M12.5 15.5 14 17l9.5-9.5" />
  </Icon>
);

/** A cross, the same weight as CheckIcon (No-show). */
export const CrossIcon = () => (
  <Icon className="size-4 shrink-0" strokeWidth={2.2}>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </Icon>
);

export const CheckCircleIcon = () => (
  <Icon className="size-5 shrink-0" strokeWidth={2}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.75 2.75L16 10" />
  </Icon>
);

export const SendIcon = () => (
  <Icon className="size-4 shrink-0">
    <path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z" />
  </Icon>
);

/** Close and dismiss buttons. */
export const CloseIcon = () => <Icon className="size-4" strokeWidth={2.4}><path d="m6 6 12 12M18 6 6 18" /></Icon>;
/** A circled "i", for context that needs no action. */
export const AlertCircleIcon = () => <Icon className="size-4 shrink-0" strokeWidth={1.92}><circle cx="12" cy="12" r="9.6" /><path d="M12 7.5v5M12 16.5v.01" /></Icon>;
export const InfoIcon = ({ className = 'size-4 shrink-0' }: { className?: string }) => <Icon className={className} strokeWidth={1.92}><circle cx="12" cy="12" r="9.6" /><path d="M12 10.8v6M12 7.5v.01" /></Icon>;
/** The "more actions" glyph on menu triggers. */
export const MoreIcon = () => <span aria-hidden className="text-xl leading-none">⋯</span>;
export const PlusIcon = () => <Icon className="size-4 shrink-0"><path d="M12 5v14M5 12h14" /></Icon>;
export const TrashIcon = () => <Icon className="size-4 shrink-0"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></Icon>;
export const ArchiveIcon = () => <Icon className="size-4 shrink-0"><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v12h14V8M10 12h4" /></Icon>;
export const ArrowRightIcon = () => <Icon className="size-4 shrink-0"><path d="M4 12h16m-6-6 6 6-6 6" /></Icon>;
export const ArrowUpIcon = () => <Icon className="size-4 shrink-0"><path d="M12 20V4m-6 6 6-6 6 6" /></Icon>;
export const ArrowDownIcon = () => <Icon className="size-4 shrink-0"><path d="M12 4v16m-6-6 6 6 6-6" /></Icon>;
export const MoveIcon = () => <Icon className="size-4 shrink-0"><path d="M4 12h16m-4-4 4 4-4 4M8 8l-4 4 4 4" /></Icon>;
export const CautionIcon = () => <Icon className="size-4 shrink-0"><path d="m12 3 10 18H2L12 3ZM12 9v5M12 17h.01" /></Icon>;
export const PauseIcon = () => <Icon className="size-4 shrink-0"><path d="M8 5v14M16 5v14" /></Icon>;
export const StopIcon = () => <Icon className="size-4 shrink-0"><rect x="5" y="5" width="14" height="14" rx="2" /></Icon>;
/** Two chain links: join a superset. */
export const LinkIcon = () => <Icon className="size-4 shrink-0"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Icon>;
/** A broken chain: leave a superset. */
export const UnlinkIcon = () => <Icon className="size-4 shrink-0"><path d="m13 6.3 1-1a4 4 0 0 1 5.7 5.7l-1 1M11 17.7l-1 1a4 4 0 0 1-5.7-5.7l1-1M8 3v3M3 8h3M16 21v-3M21 16h-3" /></Icon>;
export const PlayIcon = () => <Icon className="size-4 shrink-0"><path d="m8 4 12 8-12 8V4Z" /></Icon>;
export const PencilIcon = () => <Icon className="size-4 shrink-0"><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14z" /></Icon>;
export const DayIcon = () => <Icon><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 11h16" /></Icon>;
export const SectionIcon = () => <Icon><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></Icon>;
/** Two headed groups of indented rows: exercises grouped into sections. */
export const SectionsIcon = () => <Icon className="size-4 shrink-0"><path d="M4 5h9M8 9h12M4 14h9M8 18h12" /></Icon>;
/** What the client has logged: Lucide's "notebook-text" (ISC licence, lucide.dev). */
export const LogIcon = () => <Icon className="size-4 shrink-0"><path d="M2 6h4M2 10h4M2 14h4M2 18h4" /><rect width="16" height="20" x="4" y="2" rx="2" /><path d="M9.5 8h5M9.5 12H16M9.5 16H14" /></Icon>;
export const UndoIcon = () => <Icon className="size-4 shrink-0"><path d="m8 4-5 5 5 5M3 9h11a6 6 0 0 1 0 12" /></Icon>;
/** A file going up into a tray: importing (decision 0083). */
export const ImportIcon = ({ className = 'size-5 shrink-0' }: { className?: string }) => <Icon className={className}><path d="M12 15V3m-5 5 5-5 5 5" /><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></Icon>;
export const SpreadsheetIcon = () => <Icon><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M3 14h18M9 4v16M15 9v11" /></Icon>;
export const ChevronIcon = ({ open }: { open: boolean }) => <Icon className={`size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}><path d="m9 5 7 7-7 7" /></Icon>;
/** Step buttons (previous/next). Larger than the inline chevron so they read as controls. */
export const StepIcon = ({ direction }: { direction: 'previous' | 'next' }) => <Icon className="size-5 shrink-0"><path d={direction === 'previous' ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} /></Icon>;
export const StimulusIcon = () => <Icon className="size-4 shrink-0"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></Icon>;
export const ProgressionIcon = () => <Icon className="size-4 shrink-0"><path d="m3 17 6-6 4 4 8-8M15 7h6v6" /></Icon>;
export const SparkleIcon = () => <Icon><path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 10.9 10.1 9z" /><path d="M19 16.5v3.5M17.25 18.25h3.5" /></Icon>;
export const ChevronLeftIcon = () => <Icon className="size-5 shrink-0"><path d="m15 5-7 7 7 7" /></Icon>;
export const ChevronRightIcon = () => <Icon className="size-5 shrink-0"><path d="m9 5 7 7-7 7" /></Icon>;
export const ArrowUpRightIcon = () => <Icon className="size-4 shrink-0"><path d="M7 17 17 7M9 7h8v8" /></Icon>;
export const CalendarIcon = () => <Icon><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></Icon>;
/** Billing: a card with a stripe. */
export const BillingIcon = () => <Icon><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3 10h18M7 14.5h4" /></Icon>;
/** Recent activity: a clock with a return arrow. */
/** Time off (decision 0050): a calendar crossed out. */
export const TimeOffIcon = () => <Icon><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4M10 13.5l4 4M14 13.5l-4 4" /></Icon>;
/** Extra hours (decision 0050): a clock with a plus. */
export const ExtraHoursIcon = () => <Icon><circle cx="10.5" cy="13" r="7.5" /><path d="M10.5 9.5V13l2.2 1.5M19 3v5M16.5 5.5h5" /></Icon>;
export const HistoryIcon = () => <Icon><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7" /><path d="M4 4v4.7h4.7M12 8v4.5l3 1.8" /></Icon>;
/** Programs: a clipboard with lines. */
export const ProgramIcon = () => <Icon><rect x="5" y="4.5" width="14" height="16" rx="2" /><path d="M9 4.5V3.5h6v1M8.5 10h7M8.5 13.5h7M8.5 17h4.5" /></Icon>;
/** Overview: a grid of four tiles, for a page's summary widgets. */
export const OverviewIcon = () => <Icon><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Icon>;
/** To-dos: a checklist. */
export const TodoIcon = () => <Icon><path d="m4 6.5 1.5 1.5 3-3M4 12.5 5.5 14l3-3M4.5 18.5h3.5M11.5 7H20M11.5 13H20M11.5 18.5H20" /></Icon>;
/** Services: stacked layers. */
export const ServicesIcon = () => <Icon><path d="m12 4 8.5 4.5L12 13 3.5 8.5z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></Icon>;
/** Notes: a sticky note with a folded corner. */
export const NotesIcon = () => <Icon><path d="M14.5 20H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v9.5z" /><path d="M14.5 20v-4.5a1 1 0 0 1 1-1H20M8 9h8M8 12.5h4.5" /></Icon>;
/** A circled question mark: Help (decision 0057). */
export const HelpIcon = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 0 1 4.85.85c0 1.65-2.45 2.2-2.45 3.75M12 17v.01" /></Icon>;
/** Settings: a cog. `className` sizes it: size-5 by default, size-4 in a button or beside a heading (the cog fills its box, so it looks larger than other icons). */
export const SettingsIcon = ({ className = 'size-5 shrink-0' }: { className?: string } = {}) => <Icon className={className}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Icon>;
/** Search: a magnifier. */
export const SearchIcon = ({ className = 'size-5 shrink-0' }: { className?: string }) => <Icon className={className}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.4-4.4" /></Icon>;
/** One client: a single head and shoulders (ClientsIcon is the group). */
export const UserIcon = () => <Icon><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.7-3.6 3.4-5.5 7-5.5s6.3 1.9 7 5.5" /></Icon>;
/** Invitations: an envelope. */
export const InviteIcon = () => <Icon><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4 7 8 6 8-6" /></Icon>;

export const DownloadIcon = () => <Icon><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" /></Icon>;
export const FileIcon = () => <Icon><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v4h4" /></Icon>;
export const EyeIcon = () => <Icon className="size-4 shrink-0"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Icon>;
export const EyeOffIcon = () => <Icon className="size-4 shrink-0"><path d="M3 3l18 18M10.6 6.1A9.7 9.7 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.3 3.9M6.6 7.6C3.9 9.3 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Icon>;
