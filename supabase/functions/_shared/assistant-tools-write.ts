// Propose tools for the coach assistant (decision 0106). None of them saves anything: each checks the
// request against the coach's real data, then adds a proposal the coach confirms in the chat. What the
// card shows (names, times, amounts) comes from the database, never from the model's wording.
import {
  type ActionProposal, type Ctx, type MeetingRow, type Tool, type TimeOffProposal,
  addProposal, clock, clock12, dateOf, id, int, longDay, meetingsBetween, money, num, ok, oneOf, oneOfValue, optText,
  parseDay, resolveClient, s, serviceName, shortDay, text, todayIn, UUID, whenText, whole, zonedInstant, type Param,
} from './assistant-kit.ts';
import { loadProgram } from './assistant-tools-read.ts';
import { applyEdits, EDIT_OPS, groupChanges, MAX_EDITS, summariseChanges, type Edit } from './assistant-draft.ts';

const STATUS = 'PROPOSED, NOT SAVED. Ask the coach to confirm.';

type Meeting = {
  id: string; clientId: string; clientName: string; startsAt: string; durationMinutes: number; status: string; services: string[]; notes: string | null;
  request?: { status: string } | null;
};
async function meetingOf(ctx: Ctx, meetingId: string): Promise<Meeting> {
  const m = (await ok(ctx.db.rpc('get_meeting', { p_meeting_id: meetingId }))) as Meeting | null;
  if (!m) throw new Error('meeting not found');
  return m;
}
/** The app refuses to move or cancel a meeting while the client's request for it is open, so say so before proposing. */
function noOpenRequest(m: Meeting) {
  if (m.request?.status === 'pending') throw new Error(`${m.clientName} has an open request for this meeting. Answer it first with propose_request_response (list_pending_requests shows it)`);
}
const meetingLine = (ctx: Ctx, m: Meeting) => `${m.clientName} · ${whenText(ctx.tz, m.startsAt)} · ${m.durationMinutes} min`;

/** Adds the proposal and builds what the model sees back. */
function propose(ctx: Ctx, p: ActionProposal, extra: Record<string, unknown> = {}) {
  if (!addProposal(ctx, p)) throw new Error('too many proposals in one answer; finish these first');
  return { status: STATUS, proposal: [p.title, ...p.lines], notified: p.notifies || 'nobody', ...extra };
}

function time(v: unknown): [number, number] {
  const m = typeof v === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(v) : null;
  if (!m || +m[1]! > 23 || +m[2]! > 59) throw new Error('times must look like HH:MM');
  return [+m[1]!, +m[2]!];
}
/** The instant for a date and a HH:MM time in the coach's zone, which must still be ahead. */
function futureInstant(ctx: Ctx, a: Record<string, unknown>): Date {
  const at = zonedInstant(ctx.tz, parseDay(a.date), ...time(a.start_time));
  if (at <= ctx.now) throw new Error('that time has already passed');
  return at;
}
const overlapsText = (ctx: Ctx, rows: MeetingRow[], ignoreId?: string) =>
  rows.filter((m) => m.status === 'scheduled' && m.id !== ignoreId).map((m) => `${m.clientName} at ${clock12(ctx.tz, m.startsAt)}`);

/**
 * The program a request means: the id if given, else the one open on the page, else the client's current
 * training program. Asks the model to name the service when a client follows two.
 */
async function programFor(ctx: Ctx, a: Record<string, unknown>): Promise<string> {
  // A made-up id is ignored; the page or the client decides instead.
  if (typeof a.program_id === 'string' && UUID.test(a.program_id.trim())) return id(a, 'program_id');
  const named = typeof a.client === 'string' && a.client.trim();
  if (ctx.page?.programId && !named) return ctx.page.programId;
  const c = await resolveClient(ctx, a.client);
  const r = (await ok(ctx.db.rpc('get_client_meetings', { p_client_id: c.id }))) as { services: { service: string; status: string; currentProgramId: string | null }[] };
  const service = typeof a.service === 'string' && a.service ? oneOfValue(a, 'service', ['personal_training', 'mesocycle'] as const) : '';
  const current = r.services.filter((x) => x.status === 'active' && x.currentProgramId && x.service !== 'nutrition' && (!service || x.service === service));
  if (current.length === 1) return current[0]!.currentProgramId!;
  if (!current.length) throw new Error(`${c.full_name} has no current training program; use list_programs to find one`);
  throw new Error(`${c.full_name} follows ${current.map((x) => serviceName(x.service)).join(' and ')}. Ask which service, or pass service`);
}
const PROGRAM_PARAMS = {
  program_id: s('programId from list_programs. Leave out to use the program on the coach\'s page, or the client\'s current program', true),
  client: s('Client name, when program_id is left out', true),
  service: oneOf('Which of the client\'s current programs, when they follow two', ['personal_training', 'mesocycle'], true),
};

export const WRITE_TOOLS: Tool[] = [
  // ----- meetings: time off -----
  {
    name: 'propose_time_off', group: 'meetings', label: 'Prepared time off', detail: (a) => `${shortDay(a.date)}, ${String(a.start_time ?? '')} to ${String(a.end_time ?? '')}`,
    description: "Propose blocking time off in the coach's calendar. This does NOT save anything: the coach confirms in the app. Times are 24-hour HH:MM in the coach's time zone.",
    params: { date: s('Day, YYYY-MM-DD'), start_time: s('Start, HH:MM'), end_time: s('End, HH:MM, after the start, same day'), note: s('Only a reason the coach gave; leave out otherwise. Never make one up', true) },
    run: async (ctx, a) => {
      const day = parseDay(a.date);
      const startsAt = zonedInstant(ctx.tz, day, ...time(a.start_time)), endsAt = zonedInstant(ctx.tz, day, ...time(a.end_time));
      if (endsAt <= startsAt) throw new Error('the end must be after the start, on the same day');
      if (endsAt <= ctx.now) throw new Error('that time has already passed');
      const conflicts = (await meetingsBetween(ctx, startsAt, endsAt))
        .filter((m) => m.status === 'scheduled')
        .map((m) => ({ client: m.clientName, time: clock(ctx.tz, m.startsAt), minutes: m.durationMinutes }));
      const proposal: TimeOffProposal = {
        kind: 'time_off', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), note: optText(a, 'note'),
        summary: `${longDay(day)} · ${clock(ctx.tz, startsAt.toISOString())} to ${clock(ctx.tz, endsAt.toISOString())}`, conflicts,
      };
      addProposal(ctx, proposal);
      return {
        status: STATUS, proposal: proposal.summary, scheduledMeetingsInsideIt: conflicts,
        // The model once claimed saving would remove a meeting. It does not.
        meetings: 'Saving time off never cancels, moves or removes a meeting. Any meeting inside it stays scheduled.',
      };
    },
  },

  // ----- meetings -----
  {
    name: 'propose_meeting', group: 'meetings', label: 'Prepared a new meeting', detail: (a) => `${String(a.client ?? '')}, ${shortDay(a.date)} ${String(a.start_time ?? '')}`.trim(),
    description: 'Propose adding one meeting with a client. Does NOT save: the coach confirms. Times are 24-hour HH:MM in the coach\'s time zone.',
    params: {
      client: s('Client name'), date: s('Day, YYYY-MM-DD'), start_time: s('Start, HH:MM'), minutes: int('Length in minutes, 10 to 240'),
      service: oneOf('Which service the meeting is for; leave out to use their only active service', ['personal_training', 'mesocycle', 'nutrition'], true),
    },
    run: async (ctx, a) => {
      const c = await resolveClient(ctx, a.client);
      const startsAt = futureInstant(ctx, a);
      const minutes = whole(a, 'minutes', 10, 240);
      const r = (await ok(ctx.db.rpc('get_client_meetings', { p_client_id: c.id }))) as { services: { service: string; status: string }[] };
      const active = r.services.filter((x) => x.status === 'active').map((x) => x.service);
      const service = typeof a.service === 'string' && a.service ? oneOfValue(a, 'service', ['personal_training', 'mesocycle', 'nutrition'] as const) : active.length === 1 ? active[0]! : '';
      if (!service) throw new Error(`which service is it for? ${c.full_name} has: ${active.map(serviceName).join(', ') || 'none active'}`);
      if (!active.includes(service)) throw new Error(`${c.full_name} has no active ${serviceName(service)} service`);
      const clashes = overlapsText(ctx, await meetingsBetween(ctx, startsAt, new Date(startsAt.getTime() + minutes * 60_000)));
      return propose(ctx, {
        kind: 'meeting_add', title: 'Add a meeting',
        lines: [`${c.full_name} · ${whenText(ctx.tz, startsAt.toISOString())} · ${minutes} min · ${serviceName(service)}`, ...(clashes.length ? [`Overlaps: ${clashes.join(', ')}. Both stay scheduled.`] : [])],
        notifies: `${c.full_name} sees the new meeting in their app.`, confirmLabel: 'Add meeting', declineLabel: 'Not now',
        args: { clientId: c.id, services: [service], startsAt: startsAt.toISOString(), durationMinutes: minutes },
        savedNote: `Meeting added: ${c.full_name}, ${whenText(ctx.tz, startsAt.toISOString())}.`,
      }, { overlaps: clashes });
    },
  },
  {
    name: 'propose_reschedule', group: 'meetings', label: 'Prepared a reschedule', detail: (a) => `${shortDay(a.date)} ${String(a.start_time ?? '')}`.trim(),
    description: 'Propose moving one meeting to a new start time, keeping its length. Does NOT save: the coach confirms. Check find_open_times first when the coach has not named an exact time.',
    params: { meeting_id: s('meetingId from list_meetings'), date: s('New day, YYYY-MM-DD'), start_time: s('New start, HH:MM') },
    run: async (ctx, a) => {
      const m = await meetingOf(ctx, id(a, 'meeting_id'));
      if (m.status !== 'scheduled') throw new Error(`that meeting is ${m.status}, so it cannot be moved`);
      noOpenRequest(m);
      if (new Date(m.startsAt) <= ctx.now) throw new Error('that meeting has already started');
      const startsAt = futureInstant(ctx, a);
      const open = ((await ok(ctx.db.rpc('list_open_times', { p_meeting_id: m.id }))) as { times: string[] } | null)?.times ?? [];
      const inOpen = open.some((t) => new Date(t).getTime() === startsAt.getTime());
      const clashes = overlapsText(ctx, await meetingsBetween(ctx, startsAt, new Date(startsAt.getTime() + m.durationMinutes * 60_000)), m.id);
      return propose(ctx, {
        kind: 'meeting_reschedule', title: 'Move a meeting',
        lines: [`${m.clientName} · ${m.durationMinutes} min`],
        fields: [{ label: 'From', value: whenText(ctx.tz, m.startsAt) }, { label: 'To', value: whenText(ctx.tz, startsAt.toISOString()) }],
        warnings: [...(inOpen ? [] : ['This time is outside your open times.']), ...(clashes.length ? [`Overlaps: ${clashes.join(', ')}.`] : [])],
        notifies: `${m.clientName} sees the new time in their app.`, confirmLabel: 'Move meeting', declineLabel: 'Not now', undoable: true,
        args: { meetingId: m.id, startsAt: startsAt.toISOString(), durationMinutes: m.durationMinutes, previousStartsAt: m.startsAt },
        savedNote: `Meeting moved: ${m.clientName}, now ${whenText(ctx.tz, startsAt.toISOString())}.`,
      }, { insideOpenTimes: inOpen, overlaps: clashes });
    },
  },
  {
    name: 'propose_cancel', group: 'meetings', label: 'Prepared a cancellation', detail: () => '',
    description: 'Propose cancelling one upcoming meeting. Does NOT save: the coach confirms. The meeting can be reinstated afterwards.',
    params: { meeting_id: s('meetingId from list_meetings'), reason: s('Only a reason the coach gave; leave out otherwise. Never make one up', true) },
    run: async (ctx, a) => {
      const m = await meetingOf(ctx, id(a, 'meeting_id'));
      if (m.status !== 'scheduled') throw new Error(`that meeting is already ${m.status}`);
      noOpenRequest(m);
      if (new Date(m.startsAt) <= ctx.now) throw new Error('that meeting has already started');
      const reason = optText(a, 'reason', 300);
      return propose(ctx, {
        kind: 'meeting_cancel', title: 'Cancel a meeting',
        lines: [meetingLine(ctx, m), ...(reason ? [`Reason: ${reason}`] : [])],
        notifies: `${m.clientName} sees it as cancelled in their app.`, confirmLabel: 'Cancel meeting', declineLabel: 'Keep it', undoable: true,
        args: { meetingId: m.id, reason },
        savedNote: `Meeting cancelled: ${m.clientName}, ${whenText(ctx.tz, m.startsAt)}.`,
      });
    },
  },
  {
    name: 'propose_meeting_note', group: 'meetings', label: 'Prepared a meeting note', detail: () => '',
    description: "Propose adding to the coach's private notes on a meeting. Does NOT save: the coach confirms. The note is added after any notes already there.",
    params: { meeting_id: s('meetingId from list_meetings'), note: s('The text to add') },
    run: async (ctx, a) => {
      const m = await meetingOf(ctx, id(a, 'meeting_id'));
      const add = text(a, 'note', 2000);
      const before = (m.notes ?? '').trim();
      const notes = before ? `${before}\n${add}` : add;
      if (notes.length > 5000) throw new Error('the notes would be too long');
      return propose(ctx, {
        kind: 'meeting_note', title: 'Add a meeting note',
        lines: [meetingLine(ctx, m), `Adds: ${add}`, before ? 'Your earlier notes stay above it.' : 'There are no notes yet.'],
        notifies: '', confirmLabel: 'Save note', declineLabel: 'Not now',
        args: { meetingId: m.id, notes }, savedNote: `Note saved on the meeting with ${m.clientName}.`,
      });
    },
  },

  // ----- requests and to-dos -----
  {
    name: 'propose_attendance', group: 'requests', label: 'Prepared attendance', detail: () => '',
    description: 'Propose recording attendance for past meetings: completed or no show. Does NOT save: the coach confirms. Only meetings from list_attendance_to_record can be used.',
    params: {
      meeting_ids: { d: 'meetingIds from list_attendance_to_record', type: 'array', items: { type: 'string' } },
      status: oneOf('What happened', ['completed', 'no_show']),
    },
    run: async (ctx, a) => {
      const raw = Array.isArray(a.meeting_ids) ? a.meeting_ids : typeof a.meeting_ids === 'string' ? a.meeting_ids.split(/[,\s]+/) : [];
      const ids = [...new Set(raw.filter((x): x is string => typeof x === 'string' && UUID.test(x)).map((x) => x.toLowerCase()))];
      if (!ids.length || ids.length > 30) throw new Error('send 1 to 30 meeting ids');
      const status = oneOfValue(a, 'status', ['completed', 'no_show'] as const);
      const waiting = (await ok(ctx.db.rpc('list_meetings_needing_attendance', {}))) as MeetingRow[];
      const rows = ids.map((x) => waiting.find((w) => w.id === x));
      if (rows.some((r) => !r)) throw new Error('one of those meetings is not waiting for attendance; use list_attendance_to_record');
      const shown = (rows as MeetingRow[]).slice(0, 8).map((m) => `${m.clientName} · ${whenText(ctx.tz, m.startsAt)}`);
      const word = status === 'completed' ? 'Completed' : 'No show';
      return propose(ctx, {
        kind: 'attendance', title: `Record attendance: ${word.toLowerCase()}`,
        lines: [...shown, ...(rows.length > 8 ? [`and ${rows.length - 8} more`] : [])],
        notifies: '', confirmLabel: `Record ${rows.length}`, declineLabel: 'Not now', undoable: true,
        args: { meetingIds: ids, status }, savedNote: `Attendance recorded as ${word.toLowerCase()} for ${rows.length} meeting${rows.length === 1 ? '' : 's'}.`,
      });
    },
  },
  {
    name: 'propose_mark_read', group: 'requests', label: 'Prepared mark as read', detail: () => '',
    description: 'Propose marking all of the coach\'s unread client updates as read. Does NOT save: the coach confirms.',
    params: {},
    run: async (ctx) => {
      const n = Number((await ok(ctx.db.rpc('count_unread_activity', {}))) ?? 0);
      if (!n) return { status: 'Nothing is unread, so there is nothing to propose.' };
      return propose(ctx, {
        kind: 'mark_read', title: 'Mark updates as read', lines: [`${n} unread update${n === 1 ? '' : 's'} will be marked as read.`], notifies: '',
        confirmLabel: 'Mark as read', declineLabel: 'Not now', args: {}, savedNote: 'All updates marked as read.',
      });
    },
  },
  {
    name: 'propose_request_response', group: 'requests', label: 'Prepared a reply to a request', detail: (a) => (a.accept === false || a.accept === 'false' ? 'Decline' : 'Accept'),
    description: 'Propose accepting or declining a client request from list_pending_requests. Does NOT save: the coach confirms. Accepting a cancel request cancels the meeting; accepting a reschedule request moves it to the time the client asked for.',
    params: {
      request_id: s('requestId from list_pending_requests'), request_kind: oneOf('kind from list_pending_requests', ['meeting_request', 'service_request']),
      accept: { d: 'true to accept, false to decline', type: 'boolean' }, reply: s('A message to the client, only if the coach gave one; leave out otherwise', true),
    },
    run: async (ctx, a) => {
      const requestId = id(a, 'request_id');
      const kind = oneOfValue(a, 'request_kind', ['meeting_request', 'service_request'] as const);
      const accept = a.accept === true || a.accept === 'true';
      if (!accept && a.accept !== false && a.accept !== 'false') throw new Error('accept must be true or false');
      const reply = optText(a, 'reply', 500);
      let lines: string[], who: string, title: string;
      if (kind === 'meeting_request') {
        const rows = (await ok(ctx.db.rpc('list_pending_meeting_requests', {}))) as { request: { id: string; kind: string; preferredStartsAt: string | null }; clientName: string; startsAt: string }[];
        const r = rows.find((x) => x.request.id === requestId);
        if (!r) throw new Error('that request is not pending');
        const k = r.request.kind;
        if (accept && k !== 'cancel' && !r.request.preferredStartsAt) throw new Error('this request names no new time; the coach must choose one on the Meetings page');
        who = r.clientName;
        title = accept ? (k === 'cancel' ? 'Approve a cancellation' : 'Approve a reschedule') : 'Decline a request';
        lines = [`${who} asked to ${k === 'cancel' ? 'cancel' : 'move'} the meeting on ${whenText(ctx.tz, r.startsAt)}.`,
          accept ? (k === 'cancel' ? 'Approving cancels the meeting.' : `Approving moves it to ${whenText(ctx.tz, r.request.preferredStartsAt!)}.`) : 'Declining leaves the meeting as it is.'];
      } else {
        const rows = (await ok(ctx.db.rpc('list_pending_service_requests', {}))) as { id: string; clientName: string; service: string }[];
        const r = rows.find((x) => x.id === requestId);
        if (!r) throw new Error('that request is not pending');
        who = r.clientName;
        title = accept ? 'Accept a service request' : 'Decline a service request';
        lines = [`${who} asked to add ${serviceName(r.service)}.`, accept ? `Accepting adds ${serviceName(r.service)} for them.` : 'Declining leaves their services as they are.'];
      }
      if (reply) lines.push(`Your message: ${reply}`);
      return propose(ctx, {
        kind: 'request_response', title, lines, notifies: `${who} sees your answer in their app.`,
        confirmLabel: accept ? (kind === 'service_request' ? 'Accept' : 'Approve') : 'Decline', declineLabel: 'Not now',
        args: { requestId, requestKind: kind, accept, reply }, savedNote: `${accept ? 'Accepted' : 'Declined'} the request from ${who}.`,
      });
    },
  },

  // ----- programs -----
  {
    name: 'propose_duplicate_program', group: 'programs', label: 'Prepared a program copy', detail: (a) => (a.to_client ? `to ${String(a.to_client)}` : ''),
    description: "Propose copying a training program into a new DRAFT: for the same client, or for another client with to_client (same service, needs their active enrollment). The original is untouched. Does NOT save: the coach confirms. The copy is never published.",
    params: {
      ...PROGRAM_PARAMS, to_client: s('Copy for this other client; leave out to copy within the same client', true),
      replace: { d: 'true to archive the original and make the copy current (same client only)', type: 'boolean', optional: true },
    },
    run: async (ctx, a) => {
      const programId = await programFor(ctx, a);
      const rows = (await ok(ctx.db.table('programs', 'id, service, client_id, enrollment_id, archived_at, clients(full_name)', { eq: { id: programId } }))) as { id: string; service: string; client_id: string; enrollment_id: string; archived_at: string | null; clients: { full_name: string } | null }[];
      const src = rows[0];
      if (!src) throw new Error('program not found');
      if (src.service === 'nutrition') throw new Error('nutrition programs cannot be copied this way');
      const { doc, source } = await loadProgram(ctx, programId);
      const replace = a.replace === true || a.replace === 'true';
      const owner = src.clients?.full_name ?? 'this client';
      if (a.to_client && String(a.to_client).trim()) {
        if (replace) throw new Error('replace only works within the same client');
        const target = await resolveClient(ctx, a.to_client);
        if (target.id === src.client_id) throw new Error('that is the same client; leave to_client out to copy within them');
        const r = (await ok(ctx.db.rpc('get_client_meetings', { p_client_id: target.id }))) as { services: { service: string; status: string; enrollmentId: string }[] };
        const enr = r.services.find((x) => x.service === src.service && x.status === 'active');
        if (!enr) throw new Error(`${target.full_name} has no active ${serviceName(src.service)} service to copy this into`);
        return propose(ctx, {
          kind: 'duplicate_program', title: 'Copy a program to another client',
          lines: [`Copy "${doc.title}" (${owner}, ${source === 'draft' ? 'working draft' : 'published'}) to ${target.full_name}.`, 'It arrives as a draft on their account. Nothing is published and the original is unchanged.'],
          notifies: '', confirmLabel: 'Create draft', declineLabel: 'Not now',
          args: { programId, toEnrollmentId: enr.enrollmentId, clientId: target.id, replace: false }, savedNote: `Draft of "${doc.title}" created for ${target.full_name}.`,
        });
      }
      return propose(ctx, {
        kind: 'duplicate_program', title: 'Duplicate a program',
        lines: [`Copy "${doc.title}" (${owner}, ${source === 'draft' ? 'working draft' : 'published'}) as a new draft.`, replace ? 'The original is archived and the copy becomes their current program.' : 'The original is unchanged.', 'The copy is a draft: nothing is published.'],
        notifies: '', confirmLabel: 'Create draft', declineLabel: 'Not now',
        args: { programId, clientId: src.client_id, replace }, savedNote: `Draft copy of "${doc.title}" created for ${owner}.`,
      });
    },
  },
  {
    name: 'propose_assign_template', group: 'programs', label: 'Prepared a template assignment', detail: (a) => String(a.client ?? ''),
    description: "Propose starting a client's program from a template (a new DRAFT on the client's active enrollment of the template's service). Does NOT save: the coach confirms. Nothing is published.",
    params: { template_id: s('templateId from list_templates'), client: s('Client name', true) },
    run: async (ctx, a) => {
      const c = await resolveClient(ctx, a.client);
      const templateId = id(a, 'template_id');
      const t = ((await ok(ctx.db.table('templates', 'id, service, title, archived_at', { eq: { id: templateId } }))) as { id: string; service: string; title: string; archived_at: string | null }[])[0];
      if (!t || t.archived_at) throw new Error('template not found');
      const r = (await ok(ctx.db.rpc('get_client_meetings', { p_client_id: c.id }))) as { services: { service: string; status: string; enrollmentId: string }[] };
      const enr = r.services.find((x) => x.service === t.service && x.status === 'active');
      if (!enr) throw new Error(`${c.full_name} has no active ${serviceName(t.service)} service for this template`);
      return propose(ctx, {
        kind: 'assign_template', title: 'Start a program from a template',
        lines: [`Create a draft for ${c.full_name} from "${t.title}" (${serviceName(t.service)}).`, 'It stays a draft until you publish it. The template is unchanged.'],
        notifies: '', confirmLabel: 'Create draft', declineLabel: 'Not now',
        args: { templateId, enrollmentId: enr.enrollmentId, clientId: c.id }, savedNote: `Draft from template "${t.title}" created for ${c.full_name}.`,
      });
    },
  },
  {
    name: 'propose_set_current_program', group: 'programs', label: 'Prepared a current program change', detail: () => '',
    description: "Propose making a program the one a client follows now for its service. Does NOT save: the coach confirms. The program must have a published version.",
    params: { program_id: s('programId from list_programs') },
    run: async (ctx, a) => {
      const programId = id(a, 'program_id');
      const rows = (await ok(ctx.db.table('programs', 'id, service, client_id, enrollment_id, current_revision_id, archived_at, clients(full_name), program_revisions!program_revisions_program_id_client_id_fkey(id, title, status)', { eq: { id: programId } }))) as { id: string; service: string; client_id: string; enrollment_id: string; current_revision_id: string | null; archived_at: string | null; clients: { full_name: string } | null; program_revisions: { id: string; title: string; status: string }[] }[];
      const p = rows[0];
      if (!p) throw new Error('program not found');
      if (p.archived_at) throw new Error('that program is archived; restore it first');
      const published = p.program_revisions.find((r) => r.id === p.current_revision_id);
      if (!published) throw new Error('that program has no published version yet, so clients cannot follow it');
      const who = p.clients?.full_name ?? 'the client';
      return propose(ctx, {
        kind: 'set_current_program', title: 'Change the current program',
        lines: [`Make "${published.title}" the current ${serviceName(p.service)} program for ${who}.`],
        notifies: `${who} sees it as their program.`, confirmLabel: 'Make current', declineLabel: 'Not now',
        args: { enrollmentId: p.enrollment_id, programId, clientId: p.client_id }, savedNote: `"${published.title}" is now ${who}'s current program.`,
      });
    },
  },
  {
    name: 'propose_draft_edit', group: 'programs', label: 'Prepared a program edit', detail: (a) => `${Array.isArray(a.edits) ? a.edits.length : 0} edit(s)`,
    description: "Propose edits to a program's DRAFT, shown as a before and after list. Does NOT save and never publishes: the coach confirms, and clients keep seeing the published version until the coach publishes. "
      + 'Each edit has an op: set_sets (value = sets), set_reps (value = min, max = max), set_rir (value, max), set_load (value, max, unit lb or kg), swap_exercise (text = new exercise), exercise_note (text), day_note (text), rename_day (text), rename_week (text), add_day (text = label), remove_day, add_week (copies the last week), remove_week. '
      + 'week and day count from 1; leave week out to edit every week, leave day out for every day. exercise is the exercise name.',
    params: {
      ...PROGRAM_PARAMS,
      edits: {
        d: `1 to ${MAX_EDITS} edits`, type: 'array', items: {
          type: 'object', required: ['op'],
          properties: {
            op: { type: 'string', enum: [...EDIT_OPS] }, week: { type: 'integer' }, day: { type: 'integer' }, exercise: { type: 'string' },
            value: { type: 'number' }, max: { type: 'number' }, unit: { type: 'string', enum: ['lb', 'kg'] }, text: { type: 'string' },
          },
        },
      } satisfies Param,
    },
    run: async (ctx, a) => {
      const programId = await programFor(ctx, a);
      const raw = typeof a.edits === 'string' ? (JSON.parse(a.edits) as unknown) : a.edits;
      if (!Array.isArray(raw)) throw new Error('edits must be a list');
      // Models send numbers as text; the edit list carries real numbers.
      const edits: Edit[] = raw.map((e: Record<string, unknown>) => ({
        op: e.op as Edit['op'], week: e.week == null ? undefined : Number(e.week), day: e.day == null ? undefined : Number(e.day), exercise: typeof e.exercise === 'string' ? e.exercise : undefined,
        value: e.value == null ? undefined : Number(e.value), max: e.max == null ? undefined : Number(e.max), unit: e.unit === 'lb' || e.unit === 'kg' ? e.unit : undefined, text: typeof e.text === 'string' ? e.text : undefined,
      }));
      const info = ((await ok(ctx.db.table('programs', 'id, service, client_id, archived_at, clients(full_name)', { eq: { id: programId } }))) as { service: string; client_id: string; archived_at: string | null; clients: { full_name: string } | null }[])[0];
      if (!info) throw new Error('program not found');
      if (info.service === 'nutrition') throw new Error('nutrition programs cannot be edited this way');
      if (info.archived_at) throw new Error('that program is archived');
      const { doc, source, lockVersion } = await loadProgram(ctx, programId);
      let n = 0;
      const { changes } = applyEdits(doc as never, edits, () => `new-${++n}`);
      const lines = summariseChanges(changes);
      const groups = groupChanges(changes);
      const owner = info.clients?.full_name ?? 'this client';
      return propose(ctx, {
        kind: 'draft_edit', title: `Edit "${doc.title}" (${owner})`,
        lines: [source === 'published' ? 'This program is live. The edits go into a new draft; clients keep seeing the published version until you publish.' : 'The edits go into the working draft. Nothing is published.'],
        changes: groupChanges(changes).slice(0, 12),
        warnings: groups.length > 12 ? [`and ${groups.length - 12} more changes`] : undefined,
        notifies: '', confirmLabel: 'Save to draft', declineLabel: 'Not now',
        // The lock version the diff was made from (null while only a published version exists): a changed draft stops the save.
        args: { programId, clientId: info.client_id, edits, lockVersion }, savedNote: `Edits saved to the draft of "${doc.title}". Not published.`,
      }, { changes: lines.slice(0, 30) });
    },
  },

  // ----- billing -----
  {
    name: 'propose_payment', group: 'billing', label: 'Prepared a payment', detail: (a) => `${String(a.client ?? '')} ${String(a.amount ?? '')}`.trim(),
    description: 'Propose recording a payment a client made. Does NOT save: the coach confirms the amount, client and method. Amount is in dollars. A recorded payment cannot be undone from here.',
    params: {
      client: s('Client name'), amount: num('Amount in dollars, for example 150 or 75.50'),
      method: oneOf('How they paid', ['e_transfer', 'cash', 'other']), received_on: s('Day it was received, YYYY-MM-DD; leave out for today', true), note: s('Only a note the coach gave; leave out otherwise. Never make one up', true),
    },
    run: async (ctx, a) => {
      const c = await resolveClient(ctx, a.client);
      const dollars = Number(typeof a.amount === 'string' ? a.amount.replace(/[$,\s]/g, '') : a.amount);
      const cents = Math.round(dollars * 100);
      if (!Number.isFinite(dollars) || cents < 1 || cents > 1_000_000) throw new Error('the amount must be from $0.01 to $10,000');
      const method = oneOfValue(a, 'method', ['e_transfer', 'cash', 'other'] as const);
      const today = todayIn(ctx.tz, ctx.now);
      const on = a.received_on ? parseDay(a.received_on) : today;
      const onText = `${on[0]}-${String(on[1]).padStart(2, '0')}-${String(on[2]).padStart(2, '0')}`;
      if (onText > dateOf(ctx.tz, ctx.now.toISOString())) throw new Error('a payment cannot be dated in the future');
      const b = (await ok(ctx.db.rpc('get_client_billing', { p_client_id: c.id }))) as { summary: { balanceCents: number; creditCents: number } };
      const after = b.summary.balanceCents - b.summary.creditCents - cents;
      const methodWord = { e_transfer: 'e-transfer', cash: 'cash', other: 'other method' }[method];
      return propose(ctx, {
        kind: 'payment', title: 'Record a payment',
        headline: { value: money(cents), caption: `from ${c.full_name} by ${methodWord}, received ${shortDay(onText)}` },
        lines: [`Balance now: ${b.summary.balanceCents > 0 ? `${money(b.summary.balanceCents)} owing` : b.summary.creditCents > 0 ? `${money(b.summary.creditCents)} credit` : 'settled'}.`,
          `Balance after: ${after > 0 ? `${money(after)} owing` : after < 0 ? `${money(after)} credit` : 'settled'}.`, ...(optText(a, 'note', 200) ? [`Note: ${optText(a, 'note', 200)}`] : [])],
        notifies: '', confirmLabel: `Record ${money(cents)}`, declineLabel: 'Not now',
        args: { clientId: c.id, amountCents: cents, method, receivedOn: onText, note: optText(a, 'note', 200) },
        savedNote: `Payment recorded: ${money(cents)} from ${c.full_name} by ${methodWord}.`,
      }, { balanceAfter: after > 0 ? `${money(after)} owing` : after < 0 ? `${money(after)} credit` : 'settled' });
    },
  },
];
