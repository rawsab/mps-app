// Shared pieces for the coach assistant (decision 0094): types, dates in the coach's zone, argument
// checks, client lookup and widget helpers. No Deno or Node globals, and no imports, so the Edge
// Function (Deno) and the unit tests (Node) load the same files.

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export type DbResult<T> = { data: T | null; error: { message: string } | null };
export type ClientRow = { id: string; full_name: string; status: string };
/** Every call runs as the signed-in coach, so row-level security decides what comes back. */
export interface AssistantDb {
  rpc(name: string, args: Record<string, unknown>): Promise<DbResult<unknown>>;
  clients(): Promise<DbResult<ClientRow[]>>;
  /** A plain table read, also under the coach's own token. */
  table(name: string, select: string, filter?: { eq?: Record<string, string>; isNull?: string[]; limit?: number }): Promise<DbResult<unknown[]>>;
}

/** Where the coach is in the app, so "this client" and "this program" work. */
export type PageContext = { path: string; clientId?: string; programId?: string };

// ---------------------------------------------------------------------------
// What the model's work produces for the panel
// ---------------------------------------------------------------------------
export type Tone = 'good' | 'warn' | 'bad';
/** Blocks the panel draws itself from its own components. The model never sends HTML (decision 0106). */
export type Widget =
  | { kind: 'stats'; title?: string; items: { label: string; value: string; hint?: string; tone?: Tone; meter?: number; /** Draw the value as a pill in this tone. */ pill?: Tone | 'neutral' }[] }
  | { kind: 'list'; title: string; empty?: string; rows: { title: string; sub?: string; badge?: string; tone?: Tone; pills?: { text: string; tone?: Tone | 'info' }[]; /** A gold bar down the side, for a meeting. */ accent?: boolean; href?: string; group?: string }[] }
  | { kind: 'trend'; title: string; unit: string; points: { label: string; value: number }[] }
  /** Short, wide link cards to pages in the coach workspace. `href` must start with /coach/; the panel drops any other. */
  | { kind: 'links'; title?: string; items: { label: string; sub?: string; badge?: string; tone?: Tone; href: string }[] };

export type TimeOffProposal = {
  kind: 'time_off';
  startsAt: string;
  endsAt: string;
  note: string;
  summary: string;
  conflicts: { client: string; time: string; minutes: number }[];
};
export type ActionKind =
  | 'meeting_note' | 'attendance' | 'mark_read' | 'meeting_add' | 'meeting_reschedule' | 'meeting_cancel'
  | 'request_response' | 'duplicate_program' | 'assign_template' | 'set_current_program' | 'draft_edit' | 'payment';
/**
 * A change the coach confirms in the chat. `args` holds only ids and values; the browser maps `kind`
 * to a fixed app function, so a proposal can never name a function to run.
 */
export type ActionProposal = {
  kind: ActionKind;
  title: string;
  /** The exact effect, one line each. */
  lines: string[];
  /** A figure shown large with a caption beneath it (a payment's amount). */
  headline?: { value: string; caption: string };
  /** Pairs shown side by side under the lines, each with its label small above the value ("From", "To"). */
  fields?: { label: string; value: string }[];
  /** Before and after, one box pair per change (a program edit). */
  changes?: { what: string; where: string; before: string; after: string }[];
  /** Cautions shown after the fields. */
  warnings?: string[];
  /** Who is told, or an empty string when nobody is. */
  notifies: string;
  confirmLabel: string;
  declineLabel: string;
  args: Record<string, unknown>;
  /** The app can reverse this after it is saved. */
  undoable?: boolean;
  /** What the app update to the model says once saved. */
  savedNote: string;
};
export type Proposal = TimeOffProposal | ActionProposal;

export type AssistantResult = {
  answer: string;
  /** One step per tool call, in order: `label` and `detail` are for the coach to read. */
  toolsUsed: { name: string; args: unknown; ok: boolean; label: string; detail: string }[];
  proposals: Proposal[];
  widgets: Widget[];
  tokens: { in: number; out: number };
};

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
export type Group = 'core' | 'meetings' | 'training' | 'programs' | 'nutrition' | 'billing' | 'requests';
export type Ctx = {
  db: AssistantDb; embed: (text: string) => Promise<number[]>; tz: string; now: Date;
  proposals: Proposal[]; widgets: Widget[]; page: PageContext | null; clientRows?: Promise<ClientRow[]>;
};
export type Param = { d: string; type?: 'string' | 'integer' | 'number' | 'boolean' | 'array'; optional?: boolean; enum?: readonly string[]; items?: object };
export type Tool = {
  name: string; group: Group; description: string; params: Record<string, Param>; run: (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;
  /** What the step is called in the chat, and a short detail drawn from its arguments. */
  label: string; detail: (args: Record<string, unknown>) => string;
};

export const s = (d: string, optional = false): Param => ({ d, optional });
export const int = (d: string, optional = false): Param => ({ d, type: 'integer', optional });
export const num = (d: string, optional = false): Param => ({ d, type: 'number', optional });
export const oneOf = (d: string, values: readonly string[], optional = false): Param => ({ d, enum: values, optional });

export const MAX_WIDGETS = 4;
export const MAX_PROPOSALS = 3;
export function addWidget(ctx: Ctx, widget: Widget) { if (ctx.widgets.length < MAX_WIDGETS) ctx.widgets.push(widget); }
export function addProposal(ctx: Ctx, proposal: Proposal): boolean {
  if (ctx.proposals.length >= MAX_PROPOSALS) return false;
  ctx.proposals.push(proposal);
  return true;
}

export async function ok<T>(p: Promise<DbResult<T>>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

// ---------------------------------------------------------------------------
// Arguments. Models send numbers as strings and leave things out, so every tool reads them here.
// ---------------------------------------------------------------------------
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function text(a: Record<string, unknown>, key: string, max = 500): string {
  const v = a[key];
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${key} is required`);
  return v.trim().slice(0, max);
}
export function optText(a: Record<string, unknown>, key: string, max = 500): string {
  const v = a[key];
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
export function whole(a: Record<string, unknown>, key: string, min: number, max: number): number {
  const n = Number(a[key]);
  if (a[key] === undefined || a[key] === '' || !Number.isInteger(n) || n < min || n > max) throw new Error(`${key} must be a whole number from ${min} to ${max}`);
  return n;
}
export function optWhole(a: Record<string, unknown>, key: string, min: number, max: number, fallback: number): number {
  return a[key] === undefined || a[key] === '' || a[key] === null ? fallback : whole(a, key, min, max);
}
export function id(a: Record<string, unknown>, key: string): string {
  const v = text(a, key, 40);
  if (!UUID.test(v)) throw new Error(`${key} must be an id taken from a tool result`);
  return v.toLowerCase();
}
export function oneOfValue<T extends string>(a: Record<string, unknown>, key: string, values: readonly T[]): T {
  const v = typeof a[key] === 'string' ? (a[key] as string).trim().toLowerCase() : '';
  const hit = values.find((x) => x === v);
  if (!hit) throw new Error(`${key} must be one of: ${values.join(', ')}`);
  return hit;
}

// ---------------------------------------------------------------------------
// Dates in the coach's time zone
// ---------------------------------------------------------------------------
export type Day = [number, number, number];

export function parseDay(value: unknown): Day {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!m) throw new Error('dates must look like YYYY-MM-DD');
  const day: Day = [+m[1]!, +m[2]!, +m[3]!];
  const check = new Date(Date.UTC(day[0], day[1] - 1, day[2]));
  if (check.getUTCFullYear() !== day[0] || check.getUTCMonth() !== day[1] - 1 || check.getUTCDate() !== day[2]) throw new Error('that date does not exist');
  return day;
}

export const fmtDay = (d: Day) => `${d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`;
export function addDays(d: Day, n: number): Day {
  const x = new Date(Date.UTC(d[0], d[1] - 1, d[2] + n));
  return [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()];
}
export const dayNumber = (d: Day) => Date.UTC(d[0], d[1] - 1, d[2]) / 86_400_000;

function offsetMs(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(at));
  const p = Object.fromEntries(parts.map((x) => [x.type, +x.value]));
  const shown = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return shown - Math.floor(at / 1000) * 1000;
}

/** The instant a wall-clock time happens in the zone. A second pass settles times near a daylight-saving change. */
export function zonedInstant(tz: string, day: Day, hour = 0, minute = 0): Date {
  const guess = Date.UTC(day[0], day[1] - 1, day[2], hour, minute);
  const first = guess - offsetMs(tz, guess);
  return new Date(guess - offsetMs(tz, first));
}

export function todayIn(tz: string, now: Date): Day {
  return parseDay(new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now));
}

export const weekdayOf = (d: Day) => new Date(Date.UTC(d[0], d[1] - 1, d[2], 12)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
export const clock = (tz: string, at: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).format(new Date(at));
export const dateOf = (tz: string, at: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(at));

/** The coach's time as a time-of-day, written "9:00 AM". */
export function clock12(tz: string, at: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(at));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Dec 8", or the text as given when it is not a date. */
export function shortDay(value: unknown): string {
  try { const d = parseDay(value); return `${MONTHS[d[1] - 1]} ${d[2]}`; } catch { return typeof value === 'string' ? value : ''; }
}
/** "Thursday, Dec 10, 2026" */
export const longDay = (d: Day) => `${weekdayOf(d)}, ${MONTHS[d[1] - 1]} ${d[2]}, ${d[0]}`;
export function dayRange(from: unknown, to: unknown): string {
  const a = shortDay(from), b = shortDay(to);
  return a === b ? a : `${a} to ${b}`;
}
/** "Wed, Dec 9 at 11:00 AM" for an instant in the coach's zone. */
export function whenText(tz: string, at: string): string {
  const d = parseDay(dateOf(tz, at));
  return `${weekdayOf(d).slice(0, 3)}, ${shortDay(fmtDay(d))} at ${clock12(tz, at)}`;
}

export const money = (cents: number) => `$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------
// Clients: the coach says a name, the tools need an id
// ---------------------------------------------------------------------------
export function clientsOf(ctx: Ctx): Promise<ClientRow[]> {
  ctx.clientRows ??= ok(ctx.db.clients());
  return ctx.clientRows;
}

const THIS_CLIENT = /^(this|the|that|current)( client)?$|^(them|him|her|they|their)$/i;

/** Finds one client by id or by name, or throws a message that tells the model what to ask. */
export async function resolveClient(ctx: Ctx, value: unknown): Promise<ClientRow> {
  const clients = await clientsOf(ctx);
  const q = typeof value === 'string' ? value.trim() : '';
  if (!q || THIS_CLIENT.test(q)) {
    const here = ctx.page?.clientId && clients.find((c) => c.id === ctx.page!.clientId);
    if (here) return here;
    throw new Error('say which client; the coach is not on a client page');
  }
  if (UUID.test(q)) {
    const byId = clients.find((c) => c.id === q.toLowerCase());
    if (byId) return byId;
    throw new Error('no client has that id');
  }
  const lower = q.toLowerCase();
  const exact = clients.filter((c) => c.full_name.toLowerCase() === lower);
  if (exact.length === 1) return exact[0]!;
  const words = lower.split(/\s+/);
  const hits = clients.filter((c) => { const names = c.full_name.toLowerCase().split(/\s+/); return words.every((w) => names.some((n) => n.startsWith(w))); });
  if (hits.length === 1) return hits[0]!;
  if (!hits.length) throw new Error(`no client matches "${q}"; use list_clients to see the names`);
  throw new Error(`"${q}" matches ${hits.length} clients: ${hits.map((c) => c.full_name).join(', ')}. Ask the coach which one`);
}

export const clientHref = (clientId: string, section = '') => `/coach/clients/${clientId}${section}`;

// ---------------------------------------------------------------------------
// Shared reads
// ---------------------------------------------------------------------------
export type MeetingRow = {
  id?: string; clientId?: string; clientName: string; startsAt: string; durationMinutes: number; status: string; services: string[]; title?: string | null;
};

export async function meetingsBetween(ctx: Ctx, from: Date, to: Date, clientId?: string): Promise<MeetingRow[]> {
  const args: Record<string, unknown> = { p_from: from.toISOString(), p_to: to.toISOString() };
  if (clientId) args.p_client_id = clientId;
  return (await ok(ctx.db.rpc('list_meetings', args))) as MeetingRow[];
}

const SERVICE_NAMES: Record<string, string> = { personal_training: 'Personal training', mesocycle: 'Mesocycle', nutrition: 'Nutrition' };
export const serviceName = (key: string) => SERVICE_NAMES[key] ?? key;

type Range = { min: number; max: number } | null | undefined;
const rangeText = (r: Range, suffix = '') => (r ? (r.min === r.max ? `${r.min}${suffix}` : `${r.min}-${r.max}${suffix}`) : '');

type Load = { mode?: string; value?: Range; unit?: string | null; added?: { value: number; unit: string | null } | null; label?: string };
function loadText(l: Load): string {
  switch (l.mode) {
    case 'external': return `load ${rangeText(l.value)} ${l.unit ?? ''}`.trim();
    case 'assisted': return `assisted ${rangeText(l.value)} ${l.unit ?? ''}`.trim();
    case 'bodyweight': return l.added ? `bodyweight + ${l.added.value} ${l.added.unit ?? ''}`.trim() : 'bodyweight';
    case 'band': return `band ${l.label ?? ''}`.trim();
    case 'stack': return `stack pin ${rangeText(l.value)}`;
    case 'to_find': return 'load: client finds it';
    default: return '';
  }
}

/** One line for an exercise's target: "3 sets x 8-12 reps RIR 2 load 100 lb". Worked out here so the model does not read the nested document. */
export function prescriptionText(prescription: unknown): string {
  const p = prescription as { setCount?: Range; targets?: { effort?: { kind?: string; reps?: Range; seconds?: Range; perSide?: boolean } | null; load?: Load | null; rir?: Range; rpe?: Range }[] } | null;
  if (!p) return 'not prescribed';
  const t = p.targets?.[0];
  const parts: string[] = [];
  if (p.setCount) parts.push(`${rangeText(p.setCount)} set${p.setCount.max === 1 ? '' : 's'}`);
  if (t?.effort?.kind === 'reps') parts.push(`x ${rangeText(t.effort.reps)} reps${t.effort.perSide ? ' per side' : ''}`);
  else if (t?.effort?.kind === 'duration') parts.push(`x ${rangeText(t.effort.seconds)} seconds${t.effort.perSide ? ' per side' : ''}`);
  else if (t?.effort?.kind === 'to_find') parts.push('x reps: client finds them');
  if (t?.rir) parts.push(`RIR ${rangeText(t.rir)}`);
  if (t?.rpe) parts.push(`RPE ${rangeText(t.rpe)}`);
  if (t?.load) parts.push(loadText(t.load));
  if ((p.targets?.length ?? 0) > 1) parts.push('(different targets per set)');
  return parts.filter(Boolean).join(' ') || 'not prescribed';
}

/** Lower case, with a plural "s" dropped from each word, so "cable rows" finds "Cable Row". */
export const normName = (name: string) => name.toLowerCase().split(/\s+/).map((w) => w.replace(/([^s])s$/, '$1')).join(' ').trim();
