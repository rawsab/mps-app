import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatches } from 'react-router';
import {
  BellIcon,
  ChevronIcon,
  ClientsIcon,
  HelpIcon,
  SparkleIcon,
  HomeIcon,
  MesocycleIcon,
  MenuIcon,
  NutritionIcon,
  ProgressIcon,
  ReviewsIcon,
  CalendarIcon,
  BillingIcon,
  CloseIcon,
  SearchIcon,
  ServicesIcon,
  SidebarIcon,
  SignOutIcon,
  TemplatesIcon,
  TrainingIcon,
  UserIcon,
} from '@/components/icons';
import { IconButton } from '@/components/controls';
import { Avatar } from '@/components/Avatar';
import { Kbd } from '@/components/ui';
import { LoadingRegion, SkeletonText } from '@/components/Skeleton';
import { LegalFooter } from '@/components/LegalFooter';
import { ResizeHandle } from '@/components/ResizeHandle';
import { READ_FADE_MS, useUnreadCount } from '@/features/activity/api';
import { usePaymentNotices } from '@/features/billing/api';
import { ArnoldPanel } from '@/features/assistant/ArnoldPanel';
import { useArnold } from '@/features/assistant/useArnold';
import { useClients } from '@/features/clients/api';
import { useMeetingsLeftToday } from '@/features/scheduling/api';
import { CommandPalette } from '@/features/search/CommandPalette';
import { searchShortcut, useSearchShortcut } from '@/features/search/shortcut';
import { ThemeToggle } from '@/components/ThemeToggle';
import { HELP_PATH } from '@/domain/help/pages';
import { clientSections } from '@/lib/services';
import { signOut, useViewer } from './auth';
import { useHashTarget } from './useHashTarget';

type NavItem = { to: string; label: string; icon: ReactNode };

function SkipLink() {
  return <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-card focus:bg-surface focus:px-4 focus:py-3 focus:text-text">Skip to content</a>;
}

/** The client top bar's words; the gold line under the current one is `NavBar`. */
const navWord = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-12 items-center gap-2 px-3 pt-1.5 text-sm transition-colors ${isActive ? 'text-text' : 'text-muted hover:text-text'}`;

/**
 * The top bar's links with one gold line that slides under the current word (as in Tabs). It measures
 * the current top-level link or the Services button, and re-measures on navigation and resize.
 */
function NavBar({ children }: { children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    const measure = () => {
      const current = root.querySelector<HTMLElement>(":scope > a[aria-current='page'], :scope > div > button[data-active]");
      // The line sits inside the word's side padding. Hidden (phone width) navs measure as zero wide, so no line.
      const box = current?.getBoundingClientRect();
      setBar(current && box && box.width > 0 ? { left: box.left - root.getBoundingClientRect().left + 12, width: box.width - 24 } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [pathname]);
  return (
    <nav ref={nav} aria-label="Main" className="relative mr-2 hidden items-stretch self-stretch sm:flex">
      {children}
      {bar ? <span aria-hidden className="tab-bar pointer-events-none absolute -bottom-px left-0 h-0.5 rounded-full bg-gold" style={{ width: bar.width, transform: `translateX(${bar.left}px)` }} /> : null}
    </nav>
  );
}

/** Route `handle` for coach pages built around tables or grids, which get a wider column than the default. */
export const wideRoute = { wide: true };

function useWideRoute() {
  return useMatches().some((match) => (match.handle as { wide?: boolean } | undefined)?.wide);
}

/**
 * Route `handle` for a section whose pages share a frame that stays put between them (Help's topic
 * list). The section animates its own content instead.
 */
export const sectionRoute = (section: string) => ({ section });

function useRouteSection() {
  return useMatches().map((match) => (match.handle as { section?: string } | undefined)?.section).find(Boolean);
}

/** Route content settles in once when the route mounts (keyed by path, or by section); never on scroll. */
function RouteContent() {
  const location = useLocation();
  const section = useRouteSection();
  useHashTarget();
  // A new page opens at the top. Only the path counts, so switching a tab or day inside a page (search params) keeps its place,
  // and a link to a heading (hash) is left to useHashTarget.
  useEffect(() => { if (!location.hash) window.scrollTo(0, 0); }, [location.pathname]);
  return (
    <div key={section ?? location.pathname} className="page-enter">
      <Outlet />
    </div>
  );
}

/** The logo, linking to the signed-in person's home ("/" redirects by role). `src` and `className` style the picture. */
function BrandLink({ src = '/logo/mps-full-logo.png', className, onClick }: { src?: string; className: string; onClick?: () => void }) {
  return (
    <Link to="/" onClick={onClick} aria-label="Modern Physique Systems, home" className="inline-flex shrink-0 rounded-card">
      <img src={src} alt="" className={`brand-logo ${className}`} />
    </Link>
  );
}

function TopBar({ children, leading, className = '', contentWidth = 'max-w-5xl' }: { children?: ReactNode; leading?: ReactNode; className?: string; contentWidth?: string }) {
  return (
    <header className={`sticky top-0 z-10 border-b border-line bg-ink/90 backdrop-blur-md ${className}`}>
      <div className={`mx-auto flex ${contentWidth} items-center justify-between gap-3 px-4`}>
        <div className="flex min-w-0 items-center gap-1">
          {leading}
          <BrandLink className="my-3 h-8 w-auto max-w-[45vw] sm:max-w-none" />
        </div>
        <div className="flex items-center gap-1 self-stretch">
          {children}
          <ThemeToggle />
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out"
            className="btn-motion my-auto min-h-11 rounded-card px-3 text-sm text-muted hover:bg-surface-raised hover:text-text"
          >
            <span className="hidden sm:inline">Sign out</span><span className="sm:hidden"><SignOutIcon /></span>
          </button>
        </div>
      </div>
    </header>
  );
}

/** The picture is also the entry point to settings, including in collapsed navigation. */
function ProfileLink({ coach = false, collapsed = false, onNavigate }: { coach?: boolean; collapsed?: boolean; onNavigate?: () => void }) {
  const viewer = useViewer().data;
  // Clients see the coach's meeting link and e-transfer email, so a coach without them is nudged here.
  const setup = coach && !!viewer && (!viewer.scheduling?.meetingUrl || !viewer.etransferEmail);
  const label = setup ? 'Profile settings: setup required' : 'Profile settings';
  return (
    <NavLink to={coach ? '/coach/profile' : '/profile'} onClick={onNavigate} aria-label={label} title={label}
      className={`btn-motion flex min-h-11 min-w-11 items-center gap-3 rounded-card text-sm text-text ${coach ? 'hover:bg-surface-raised/60' : 'hover:bg-surface-raised'} ${collapsed ? 'justify-center' : coach ? 'px-2 py-2' : 'p-1'}`}>
      <Avatar url={viewer?.avatarUrl} name={viewer?.displayName ?? ''} />
      {coach && !collapsed ? <span className="min-w-0"><span className="block truncate font-medium">{viewer?.displayName || 'Your profile'}</span>{setup ? <span className="block text-xs font-medium text-gold-fg/70">Setup required</span> : <span className="block text-xs text-muted">Profile settings</span>}</span> : null}
    </NavLink>
  );
}

/** A label shortened where space is tight, with the full name kept for screen readers. */
function NavLabel({ label, short }: { label: string; short?: string }) {
  if (!short) return label;
  return <><span aria-hidden>{short}</span><span className="sr-only">{label}</span></>;
}

type ClientNavItem = NavItem & { short?: string };

/**
 * Client app (decision 0051, updated by decision 0058): Home, the services, Meetings, Progress and
 * Billing. With two or more services they share one Services menu, so the phone tab bar never has
 * more than five tabs.
 */
export function ClientLayout() {
  const viewer = useViewer();
  const sections = clientSections(viewer.data?.services ?? []);
  const services: (ClientNavItem & { show: boolean })[] = [
    { to: '/mesocycle', label: 'Mesocycle', icon: <MesocycleIcon />, show: sections.mesocycle },
    { to: '/personal-training', label: 'Personal training', short: 'PT', icon: <TrainingIcon />, show: sections.personalTraining },
    { to: '/nutrition', label: 'Nutrition', icon: <NutritionIcon />, show: sections.nutrition },
  ];
  const shown = services.filter((i) => i.show);
  const grouped = shown.length >= 2;
  const home: ClientNavItem = { to: '/home', label: 'Home', icon: <HomeIcon /> };
  const after: ClientNavItem[] = [
    { to: '/meetings', label: 'Meetings', icon: <CalendarIcon /> },
    ...(sections.progress ? [{ to: '/progress', label: 'Progress', icon: <ProgressIcon /> }] : []),
    { to: '/billing', label: 'Billing', icon: <BillingIcon /> },
  ];
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-16 w-full flex-col items-center justify-center gap-1 text-xs transition-colors ${isActive ? 'font-semibold text-gold-fg' : 'text-muted'}`;
  const topLink = (i: ClientNavItem) => (
    <NavLink key={i.to} to={i.to} className={navWord}>
      <span className="lg:hidden"><NavLabel label={i.label} short={i.short} /></span>
      <span className="hidden lg:inline">{i.label}</span>
    </NavLink>
  );
  const tabLink = (i: ClientNavItem) => (
    <li key={i.to} className="flex-1">
      <NavLink to={i.to} className={tab}>{i.icon}<NavLabel label={i.label} short={i.short} /></NavLink>
    </li>
  );

  return (
    <div className="flex min-h-dvh flex-col pb-24 sm:pb-0">
      <SkipLink />
      <TopBar contentWidth="max-w-[70rem]">
        <NavBar>
          {topLink(home)}
          {grouped ? <ServicesMenu items={shown} /> : shown.map(topLink)}
          {after.map(topLink)}
        </NavBar>
        <ProfileLink />
      </TopBar>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[70rem] flex-1 scroll-mt-20 px-4 py-8">
        <RouteContent />
      </main>
      <LegalFooter className="mx-auto mt-8 w-full max-w-[70rem] px-4 pb-8" />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 rounded-t-card bg-surface shadow-[0_-8px_24px_-8px_rgba(0,0,0,0.35)] pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        <ul className="mx-auto flex max-w-md justify-around">
          {tabLink(home)}
          {grouped ? <li className="flex-1"><ServicesTab items={shown} className={tab} /></li> : shown.map(tabLink)}
          {after.map(tabLink)}
        </ul>
      </nav>
    </div>
  );
}

/** The phone tab for grouped services: opens the Services page, and stays current inside any service. */
function ServicesTab({ items, className }: { items: ClientNavItem[]; className: (state: { isActive: boolean }) => string }) {
  const { pathname } = useLocation();
  const inService = items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  return <NavLink to="/services" className={({ isActive }) => className({ isActive: isActive || inService })}><ServicesIcon />Services</NavLink>;
}

/**
 * The top bar's Services dropdown: a disclosure of links rather than an ARIA menu, so it reads as
 * navigation. It is marked current while one of its sections is open, and closes on navigation,
 * Escape or a click outside. With a mouse it also opens on hover and closes shortly after the
 * pointer leaves, so it survives the gap between the word and the list. Phones get ServicesTab.
 */
const isActiveItem = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

function ServicesMenu({ items }: { items: ClientNavItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { pathname } = useLocation();
  const active = items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`));
  useEffect(() => setOpen(false), [pathname]);
  // Hover: a short delay before closing; `byHover` stops the click that follows a hover from closing it.
  const closeTimer = useRef<number | undefined>(undefined);
  const byHover = useRef(false);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  const hover = {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      window.clearTimeout(closeTimer.current);
      if (!open) { byHover.current = true; setOpen(true); }
    },
    onPointerLeave: (event: ReactPointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      closeTimer.current = window.setTimeout(() => { byHover.current = false; setOpen(false); }, 200);
    },
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div ref={root} className="relative flex" {...hover}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
      }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} data-active={active || undefined}
        onClick={() => {
          if (byHover.current) { byHover.current = false; return; }
          setOpen((value) => !value);
        }}
        className={`flex min-h-12 items-center gap-1 px-3 pt-1.5 text-sm transition-colors ${active ? 'text-text' : 'text-muted hover:text-text'}`}>
        Services
        <span aria-hidden className={`transition-transform duration-150 motion-reduce:transition-none ${open ? '-rotate-90' : 'rotate-90'}`}><ChevronIcon open={false} /></span>
      </button>
      {/* Always mounted so it can fade and slide both ways; `inert` + `invisible` keep it out of tab order and reading when closed. */}
      {(
        <ul id={id} inert={!open}
          className={`absolute left-0 top-full z-30 mt-px grid w-56 max-w-[calc(100vw-2rem)] origin-top rounded-card border border-line/60 bg-surface p-1 shadow-lg transition-[opacity,translate,scale,visibility] duration-250 ease-in-out motion-reduce:transition-none ${open ? 'visible translate-y-0 scale-100 opacity-100' : 'invisible -translate-y-1 scale-95 opacity-0'}`}>
          {items.map((i) => (
            <li key={i.to}>
              <NavLink to={i.to}
                className={({ isActive }) => `flex min-h-11 w-full items-center gap-3 rounded-card px-3 text-sm hover:bg-surface-raised ${isActive || pathname.startsWith(`${i.to}/`) ? 'bg-surface-raised font-medium text-text' : 'text-muted hover:text-text'}`}>
                <span aria-hidden className={`inline-flex shrink-0 ${isActiveItem(pathname, i.to) ? 'text-gold-fg' : ''}`}>{i.icon}</span>{i.label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const COACH_ITEMS: NavItem[] = [
  { to: '/coach/clients', label: 'Clients', icon: <ClientsIcon /> },
  { to: '/coach/meetings', label: 'Meetings', icon: <CalendarIcon /> },
  { to: '/coach/reviews', label: 'Activity', icon: <ReviewsIcon /> },
  { to: '/coach/templates', label: 'Templates', icon: <TemplatesIcon /> },
  { to: '/coach/billing', label: 'Billing', icon: <BillingIcon /> },
];

/** Staff management, for admins only (decision 0111). */
const STAFF_ITEM: NavItem = { to: '/coach/staff', label: 'Staff', icon: <UserIcon /> };

const SIDEBAR_STORAGE_KEY = 'mps.coachSidebar.collapsed';
const SIDEBAR_WIDTH_STORAGE_KEY = 'mps.coachSidebar.width';
const SIDEBAR_WIDTH = { min: 192, default: 224, max: 360 };

const SIDEBAR_COLLAPSED_WIDTH = 72;
// Dragging narrower than this collapses the sidebar; dragging wider than this from collapsed expands it.
const SIDEBAR_SNAP_WIDTH = 130;

const clampSidebarWidth = (width: number) => Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));

function readSidebarCollapsed() {
  try { return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'; } catch { return false; }
}

function readSidebarWidth() {
  try {
    const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    return stored ? clampSidebarWidth(stored) : SIDEBAR_WIDTH.default;
  } catch { return SIDEBAR_WIDTH.default; }
}

const ARNOLD_WIDTH_STORAGE_KEY = 'mps.arnoldPanel.width';
const ARNOLD_WIDTH = { min: 320, default: 384, max: 640 };
const clampArnoldWidth = (width: number) => Math.round(Math.min(ARNOLD_WIDTH.max, Math.max(ARNOLD_WIDTH.min, width)));

function readArnoldWidth() {
  try {
    const stored = Number(localStorage.getItem(ARNOLD_WIDTH_STORAGE_KEY));
    return stored ? clampArnoldWidth(stored) : ARNOLD_WIDTH.default;
  } catch { return ARNOLD_WIDTH.default; }
}

const REVIEWS_PATH = '/coach/reviews';
const MEETINGS_PATH = '/coach/meetings';
const unreadLabel = (count: number) => (count > 99 ? '99+' : String(count));

/** Keeps the last count on screen while the badge fades out at zero. */
function useShownCount(count: number) {
  const last = useRef(count);
  if (count > 0) last.current = count;
  return last.current;
}

/** A count on a nav item (Reviews: unread; Meetings: left today; Billing: payments to review): inline when expanded, a gold circle on the icon when collapsed. */
function UnreadBadge({ count, collapsed, label = 'unread' }: { count: number; collapsed: boolean; label?: string }) {
  const shown = useShownCount(count);
  if (shown === 0) return null;
  return (
    <span aria-hidden={count === 0} style={{ transitionDuration: `${READ_FADE_MS}ms` }}
      className={`rounded-full bg-surface-selected text-center font-medium tabular-nums leading-4 text-text transition-[opacity,transform] ease-out motion-reduce:transition-none ${count ? 'scale-100 opacity-100' : 'scale-50 opacity-0'} ${collapsed ? 'absolute -right-2.5 -top-2 h-4 min-w-4 px-1 text-[0.625rem]' : 'ml-auto min-w-5 px-1.5 text-xs leading-5'}`}>
      {unreadLabel(shown)}<span className="sr-only"> {label}</span>
    </span>
  );
}

/**
 * The bell at the top right of every coach page: unread Activity at a glance, opening Activity
 * (owner request, decision 0088). It scrolls away with the page rather than sticking.
 */
function ActivityBell({ unread }: { unread: number }) {
  const shown = useShownCount(unread);
  return (
    <Link to={REVIEWS_PATH} aria-label={unread ? `Activity, ${unread} unread` : 'Activity'} title="Activity"
      className="btn-motion absolute right-4 top-3.5 z-[9] hidden size-11 lg:inline-flex items-center justify-center rounded-full bg-surface text-text/85 hover:bg-surface-raised hover:text-text lg:right-8 lg:top-7.5">
      <BellIcon />
      {shown ? (
        <span aria-hidden style={{ transitionDuration: `${READ_FADE_MS}ms` }}
          className={`absolute -right-2 -top-2 h-5 min-w-5 rounded-full bg-gold px-1 text-center text-xs font-medium leading-5 tracking-tighter tabular-nums text-on-gold transition-[opacity,transform] ease-out motion-reduce:transition-none ${unread ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}>
          {unreadLabel(shown)}
        </span>
      ) : null}
    </Link>
  );
}

const CLIENTS_PATH = '/coach/clients';
/** Active clients listed under Clients before "Show more". */
const NAV_CLIENTS_SHOWN = 5;
/** Long enough for the collapse and every nav item's staggered entrance (`.nav-stagger` in index.css). */
const NAV_STAGGER_MS = 350;

/** Opens search: a field-like button in the expanded sidebar and drawer, an icon when collapsed. */
function SearchButton({ collapsed = false, onOpen }: { collapsed?: boolean; onOpen: () => void }) {
  const shortcut = searchShortcut();
  if (collapsed) {
    return (
      <div className="flex justify-center">
        <IconButton label="Search" title={`Search (${shortcut.label})`} aria-keyshortcuts={shortcut.aria} lift onClick={onOpen}><SearchIcon /></IconButton>
      </div>
    );
  }
  return (
    <button type="button" onClick={onOpen} aria-keyshortcuts={shortcut.aria}
      className="flex min-h-10 w-full items-center gap-3 overflow-hidden whitespace-nowrap rounded-card bg-ink px-3 text-sm text-muted transition-[color,background-color] duration-200 ease-out hover:bg-surface-raised hover:text-text motion-reduce:transition-none">
      <SearchIcon />
      <span className="flex-1 text-left">Search</span>
      <span className="pointer-coarse:hidden"><Kbd>{shortcut.label}</Kbd></span>
    </button>
  );
}

/**
 * Active clients under Clients, by name, joined to it by a line (decision 0054). The first five,
 * then "Show more" for the rest. RLS decides which clients come back.
 */
function NavClientList({ open, onNavigate }: { open: boolean; onNavigate?: () => void }) {
  const clients = useClients();
  const [all, setAll] = useState(false);
  // Collapsing the list starts it at five again.
  useEffect(() => { if (!open) setAll(false); }, [open]);
  const active = useMemo(() => (clients.data ?? []).filter((c) => c.status === 'active').sort((a, b) => a.full_name.localeCompare(b.full_name)), [clients.data]);
  const shown = all ? active : active.slice(0, NAV_CLIENTS_SHOWN);
  const row = 'flex min-h-9 w-full items-center rounded-r-card border-l py-1 pl-3.5 pr-2 text-left text-sm transition-colors pointer-coarse:min-h-11';

  if (clients.isPending) return <LoadingRegion label="Loading clients" className="py-1 pl-3.5"><SkeletonText width="w-28" className="py-2" /><SkeletonText width="w-20" className="py-2" /></LoadingRegion>;
  if (clients.error) return <p className="py-2 pl-3.5 text-xs text-muted">Couldn’t load clients.</p>;
  if (!active.length) return <p className="py-2 pl-3.5 text-xs text-muted">No active clients.</p>;
  return (
    <ul className="-ml-px">
      {shown.map((client) => (
        <li key={client.id}>
          <NavLink to={`${CLIENTS_PATH}/${client.id}`} onClick={onNavigate} title={client.full_name}
            className={({ isActive }) => `${row} ${isActive ? 'border-gold font-medium text-text' : 'border-transparent text-muted hover:text-text'}`}>
            <span className="truncate">{client.full_name}</span>
          </NavLink>
        </li>
      ))}
      {active.length > NAV_CLIENTS_SHOWN ? (
        <li>
          <button type="button" onClick={() => setAll((value) => !value)} className={`${row} border-transparent text-xs text-muted hover:text-text`}>
            {all ? 'Show less' : `Show ${active.length - NAV_CLIENTS_SHOWN} more`}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/** Sidebar and drawer links. Collapsed, the label stays as the accessible name and a hover title. */
const navRowClass = (collapsed: boolean, isActive: boolean) =>
  `flex min-h-11 items-center gap-3 rounded-card text-sm transition-[color,background-color,font-weight] duration-200 motion-reduce:transition-none ${collapsed ? 'justify-center' : 'px-3'} ${isActive ? 'bg-surface-raised font-medium text-text' : 'text-muted hover:bg-surface-raised hover:text-text'}`;

/** Opens the Ask Arnold panel (decision 0095). A button, not a page: the panel sits beside whatever page is open. */
function AskArnoldButton({ collapsed = false, open, onToggle }: { collapsed?: boolean; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} aria-controls="arnold-panel" title={collapsed ? 'Ask Arnold' : undefined}
      className={`${navRowClass(collapsed, open)} w-full`}>
      <span className={`transition-colors duration-200 motion-reduce:transition-none ${open ? 'text-gold-fg' : ''}`}><SparkleIcon /></span>
      <span className={collapsed ? 'sr-only' : 'flex-1 text-left'}>Ask Arnold</span>
    </button>
  );
}

/** Help sits apart from the main items, just above Profile settings (decision 0057). */
function HelpLink({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <NavLink to={HELP_PATH} onClick={onNavigate} title={collapsed ? 'Help' : undefined} className={({ isActive }) => navRowClass(collapsed, isActive)}>
      {({ isActive }) => (
        <>
          <span className={`transition-colors duration-200 motion-reduce:transition-none ${isActive ? 'text-gold-fg' : ''}`}><HelpIcon /></span>
          <span className={collapsed ? 'sr-only' : 'flex-1'}>Help</span>
        </>
      )}
    </NavLink>
  );
}

function CoachNavLinks({ collapsed = false, onNavigate, clientsOpen = false, onToggleClients }: {
  collapsed?: boolean; onNavigate?: () => void; clientsOpen?: boolean; onToggleClients?: () => void;
}) {
  const listId = useId();
  // The list is fetched on first expand, then stays mounted so it can animate closed.
  const clientsShown = useRef(false);
  if (clientsOpen) clientsShown.current = true;
  const expandable = !collapsed && !!onToggleClients;
  const unread = useUnreadCount().data ?? 0;
  const meetingsLeft = useMeetingsLeftToday();
  const paymentsToReview = usePaymentNotices().data?.length ?? 0;
  const items = useViewer().data?.staffRole === 'admin' ? [...COACH_ITEMS, STAFF_ITEM] : COACH_ITEMS;
  const badges: Record<string, { count: number; label: string } | undefined> = {
    [REVIEWS_PATH]: { count: unread, label: 'unread' },
    [MEETINGS_PATH]: { count: meetingsLeft, label: 'left today' },
    // Payments clients reported that still need recording (decision 0055).
    '/coach/billing': { count: paymentsToReview, label: 'to review' },
  };
  return (
    <ul className="flex flex-col gap-1">
      {items.map((i, index) => (
        <li key={i.to} className={`nav-stagger ${i.to === CLIENTS_PATH && expandable ? 'relative' : ''}`} style={{ '--stagger-index': index } as CSSProperties}>
          <NavLink
            to={i.to}
            onClick={onNavigate}
            title={collapsed ? (badges[i.to]?.count ? `${i.label} (${badges[i.to]!.count} ${badges[i.to]!.label})` : i.label) : undefined}
            className={({ isActive }) => `${navRowClass(collapsed, isActive)} ${i.to === CLIENTS_PATH && expandable ? 'pr-11' : ''}`}
          >
            {({ isActive }) => (
              <>
                <span className={`relative transition-colors duration-200 motion-reduce:transition-none ${isActive ? 'text-gold-fg' : ''}`}>
                  {i.icon}
                  {collapsed && badges[i.to] ? <UnreadBadge count={badges[i.to]!.count} label={badges[i.to]!.label} collapsed /> : null}
                </span>
                <span className={collapsed ? 'sr-only' : 'flex-1'}>{i.label}</span>
                {!collapsed && badges[i.to] ? <UnreadBadge count={badges[i.to]!.count} label={badges[i.to]!.label} collapsed={false} /> : null}
              </>
            )}
          </NavLink>
          {i.to === CLIENTS_PATH && expandable ? (
            <>
              {/* Beside the link rather than in it, so the row still opens the Clients page. */}
              <IconButton label="Active clients" size="sm" aria-expanded={clientsOpen} aria-controls={listId} onClick={onToggleClients} className="absolute right-1 top-1">
                <ChevronIcon open={clientsOpen} />
              </IconButton>
              <div id={listId} aria-hidden={!clientsOpen} inert={!clientsOpen} data-open={clientsOpen} className="animated-disclosure-content nav-clients">
                <div className="min-h-0 overflow-hidden">
                  {/* The line runs down from the centre of the Clients icon. */}
                  <div className="mb-1 ml-[1.375rem] mt-0.5 border-l border-line">
                    {clientsShown.current ? <NavClientList open={clientsOpen} onNavigate={onNavigate} /> : null}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Below lg the sidebar becomes a modal drawer on the native <dialog>: Escape, focus trap and focus return come with it. */
function CoachDrawer({ onClose, onSearch, onArnold, arnoldOpen, clientsOpen, onToggleClients }: { onClose: () => void; onSearch: () => void; onArnold: () => void; arnoldOpen: boolean; clientsOpen: boolean; onToggleClients: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Widening past lg swaps the drawer for the sidebar.
    const wide = window.matchMedia('(min-width: 64rem)');
    const closeIfWide = () => { if (wide.matches) dialog?.close(); };
    wide.addEventListener('change', closeIfWide);
    return () => wide.removeEventListener('change', closeIfWide);
  }, []);

  // Slide out first; onAnimationEnd closes the dialog. Reduced motion closes straight away.
  const dismiss = () => {
    const dialog = ref.current;
    if (!dialog || dialog.hasAttribute('data-closing')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return dialog.close();
    dialog.setAttribute('data-closing', '');
  };

  return (
    <dialog
      ref={ref}
      aria-label="Coach navigation"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === 'drawer-out') e.currentTarget.close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
      className="drawer m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-line/60 bg-sidebar p-0 text-text backdrop:bg-ink/75"
    >
      <div className="flex h-full flex-col gap-4 p-3">
        <div className="flex items-center justify-between gap-2 pl-2">
          <BrandLink className="h-7 w-auto" onClick={dismiss} />
          <IconButton label="Close navigation" lift onClick={dismiss}>
            <CloseIcon />
          </IconButton>
        </div>
        <SearchButton onOpen={() => { onSearch(); dismiss(); }} />
        <nav aria-label="Coach" className="min-h-0 flex-1 overflow-y-auto">
          <CoachNavLinks onNavigate={dismiss} clientsOpen={clientsOpen} onToggleClients={onToggleClients} />
        </nav>
        <AskArnoldButton open={arnoldOpen} onToggle={() => { onArnold(); dismiss(); }} />
        <HelpLink onNavigate={dismiss} />
        <ProfileLink coach onNavigate={dismiss} />
      </div>
    </dialog>
  );
}

/** Matt's workspace: Clients, Templates, Activity in a collapsible sidebar (lg+) or a drawer (below). */
export function CoachLayout() {
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed);
  const [width, setWidth] = useState(readSidebarWidth);
  const [resizing, setResizing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // The Ask Arnold panel and its chat live here, so the conversation survives page changes.
  const [arnoldOpen, setArnoldOpen] = useState(false);
  // Where the coach is, so "this client" and "this program" mean the one on screen.
  const here = useLocation();
  const params = Object.assign({}, ...useMatches().map((m) => m.params)) as { clientId?: string; programId?: string };
  const arnold = useArnold({ path: here.pathname, clientId: params.clientId, programId: params.programId });
  const [arnoldWidth, setArnoldWidth] = useState(readArnoldWidth);
  const [arnoldResizing, setArnoldResizing] = useState(false);
  const resizeArnold = (next: number) => {
    const clamped = clampArnoldWidth(next);
    setArnoldWidth(clamped);
    try { localStorage.setItem(ARNOLD_WIDTH_STORAGE_KEY, String(clamped)); } catch { /* Storage unavailable: the width lasts for this visit. */ }
  };
  // Search chosen in the drawer opens once the drawer has slid away.
  const searchAfterDrawer = useRef(false);
  // Shared by the sidebar and the drawer; collapsed on every visit.
  const [clientsOpen, setClientsOpen] = useState(false);
  const toggleClients = () => setClientsOpen((value) => !value);
  const unread = useUnreadCount().data ?? 0;
  useSearchShortcut(searchOpen, setSearchOpen);
  const shortcut = searchShortcut();
  const contentWidth = useWideRoute() ? 'max-w-[96rem]' : 'max-w-7xl';

  const resize = (next: number) => {
    if (next < SIDEBAR_SNAP_WIDTH) { if (!collapsed) setCollapsedTo(true); return; }
    if (collapsed) setCollapsedTo(false);
    const clamped = clampSidebarWidth(next);
    setWidth(clamped);
    try { localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped)); } catch { /* Storage unavailable: the width lasts for this visit. */ }
  };

  // Collapsing narrows the sidebar first, then Clients to Activity fade in one after another.
  const [staggering, setStaggering] = useState(false);
  const staggerTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(staggerTimer.current), []);
  const toggleCollapsed = () => setCollapsedTo(!collapsed);
  function setCollapsedTo(next: boolean) {
    setCollapsed(next);
    // The list is hidden while collapsed; expanding again starts it closed.
    if (next) setClientsOpen(false);
    try { localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next)); } catch { /* Storage unavailable: the choice lasts for this visit. */ }
    window.clearTimeout(staggerTimer.current);
    const stagger = next && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setStaggering(stagger);
    if (stagger) staggerTimer.current = window.setTimeout(() => setStaggering(false), NAV_STAGGER_MS);
  }

  return (
    <div className="min-h-dvh lg:flex">
      <SkipLink />
      <aside
        data-stagger={staggering || undefined}
        style={collapsed ? undefined : { width }}
        // The width eases when collapsing, but follows the pointer directly while dragging.
        className={`sticky top-0 hidden h-dvh shrink-0 flex-col gap-4 border-r border-line/60 bg-sidebar py-3 lg:flex ${resizing ? 'select-none' : 'transition-[width] duration-200'} ${collapsed ? 'w-[4.5rem] px-3.5' : 'px-3'}`}
      >
        <ResizeHandle label="Resize sidebar" edge="right" width={collapsed ? SIDEBAR_COLLAPSED_WIDTH : width} min={SIDEBAR_WIDTH.min} max={SIDEBAR_WIDTH.max} reset={SIDEBAR_WIDTH.default} onResize={resize} onDragging={setResizing} />
        <div className={`flex min-h-11 items-center ${collapsed ? 'justify-center' : 'pl-2'}`}>
          {collapsed ? (
            <BrandLink src="/logo/mps-logo-gold.png" className="w-10" />
          ) : (
            <BrandLink className="h-7 w-auto" />
          )}
        </div>
        <SearchButton collapsed={collapsed} onOpen={() => setSearchOpen(true)} />
        <nav aria-label="Coach" className="min-h-0 flex-1 overflow-y-auto">
          <CoachNavLinks collapsed={collapsed} clientsOpen={clientsOpen} onToggleClients={toggleClients} />
        </nav>
        <div className="flex flex-col gap-1">
          <AskArnoldButton collapsed={collapsed} open={arnoldOpen} onToggle={() => setArnoldOpen((v) => !v)} />
          <HelpLink collapsed={collapsed} />
          <ProfileLink coach collapsed={collapsed} />
        </div>
        {/* Even 4px inset all round. The tray's 16px corner minus that inset is the buttons' 12px corner, so a hover fill sits flush. Collapsed, 36px buttons fit the 44px column. */}
        <div className={`flex gap-1 rounded-2xl bg-ink p-1 ${collapsed ? 'flex-col items-center' : 'items-center'}`}>
          <ThemeToggle size={collapsed ? 'sm' : 'md'} />
          <IconButton label="Sign out" title="Sign out" size={collapsed ? 'sm' : 'md'} lift onClick={() => void signOut()}>
            <SignOutIcon />
          </IconButton>
          <IconButton
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            size={collapsed ? 'sm' : 'md'}
            lift
            onClick={toggleCollapsed}
            className={collapsed ? '' : 'ml-auto'}
          >
            <SidebarIcon />
          </IconButton>
        </div>
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <TopBar
          className="lg:hidden"
          leading={
            <IconButton label={unread ? `Open navigation (${unread} unread activity items)` : 'Open navigation'} lift onClick={() => setDrawerOpen(true)} className="relative -ml-2">
              <MenuIcon />
              <span aria-hidden style={{ transitionDuration: `${READ_FADE_MS}ms` }}
                className={`absolute right-2 top-2 size-2 rounded-full bg-gold transition-[opacity,transform] motion-reduce:transition-none ${unread ? 'opacity-100' : 'scale-50 opacity-0'}`} />
            </IconButton>
          }
        >
          <IconButton label="Search" title={`Search (${shortcut.label})`} aria-keyshortcuts={shortcut.aria} lift onClick={() => setSearchOpen(true)} className="my-auto">
            <SearchIcon />
          </IconButton>
        </TopBar>
        <main id="main-content" tabIndex={-1} className={`relative mx-auto w-full ${contentWidth} flex-1 scroll-mt-20 px-4 pb-8 pt-2 lg:scroll-mt-4 lg:px-8 lg:pt-12`}>
          <ActivityBell unread={unread} />
          <RouteContent />
        </main>
        <LegalFooter className={`mx-auto mt-8 w-full ${contentWidth} px-4 pb-8 lg:px-8`} />
      </div>
      <ArnoldPanel arnold={arnold} open={arnoldOpen} onClose={() => setArnoldOpen(false)} width={arnoldWidth} resizing={arnoldResizing}
        resizer={<ResizeHandle label="Resize Ask Arnold" edge="left" width={arnoldWidth} min={ARNOLD_WIDTH.min} max={ARNOLD_WIDTH.max} reset={ARNOLD_WIDTH.default}
          onResize={resizeArnold} onDragging={setArnoldResizing} className="max-lg:hidden" />} />
      {drawerOpen ? (
        <CoachDrawer
          onClose={() => {
            setDrawerOpen(false);
            if (searchAfterDrawer.current) setSearchOpen(true);
            searchAfterDrawer.current = false;
          }}
          onSearch={() => { searchAfterDrawer.current = true; }}
          onArnold={() => setArnoldOpen((v) => !v)}
          arnoldOpen={arnoldOpen}
          clientsOpen={clientsOpen}
          onToggleClients={toggleClients}
        />
      ) : null}
      {searchOpen ? <CommandPalette onClose={() => setSearchOpen(false)} onAskArnold={(question) => { setArnoldOpen(true); if (question.trim()) arnold.send(question); }} /> : null}
    </div>
  );
}
