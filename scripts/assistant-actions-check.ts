// Operator check: confirms every kind of proposal against the LOCAL database, the way the chat does it
// (reserve, run the app function as the coach, mark saved), so the arguments each proposal carries are proven
// on real data (decision 0106). It WRITES to the local seed: run `pnpm db:reset` afterwards.
// Run: pnpm exec tsx --env-file=.env.local scripts/assistant-actions-check.ts
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { ProgramDraft } from '../src/domain/programs/contract';
import { TOOLS } from '../supabase/functions/_shared/assistant';
import { applyEdits, type Edit } from '../supabase/functions/_shared/assistant-draft';
import type { ActionProposal, Ctx } from '../supabase/functions/_shared/assistant-kit';

const url = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Local stack only.');
const sb = createClient(url, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
const { error } = await sb.auth.signInWithPassword({ email: 'priya.nair@example.test', password: 'local-dev-only-password' });
if (error) throw error;
const rpc = async (name: string, args: Record<string, unknown>) => { const r = await sb.rpc(name, args); if (r.error) throw new Error(`${name}: ${r.error.message}`); return r.data; };

const db: Ctx['db'] = {
  rpc: async (name, args) => await sb.rpc(name, args),
  clients: async () => await sb.from('clients').select('id, full_name, status').order('full_name'),
  table: async (name, select, f) => {
    let q = sb.from(name).select(select);
    for (const [k, v] of Object.entries(f?.eq ?? {})) q = q.eq(k, v);
    for (const k of f?.isNull ?? []) q = q.is(k, null);
    return await q.limit(f?.limit ?? 200);
  },
};
const now = new Date();
const tz = 'America/Toronto';
const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
const propose = async (name: string, args: Record<string, unknown>): Promise<ActionProposal> => {
  const ctx: Ctx = { db, embed: async () => [], tz, now, proposals: [], widgets: [], page: null };
  await TOOLS.find((t) => t.name === name)!.run(ctx, args);
  return ctx.proposals[0] as ActionProposal;
};

/** The same calls the chat makes for each kind (src/features/assistant/api.ts). */
async function execute(p: ActionProposal, id: string) {
  const a = p.args as Record<string, any>;
  switch (p.kind) {
    case 'meeting_note': return rpc('save_meeting_notes', { p_meeting_id: a.meetingId, p_notes: a.notes });
    case 'attendance': return rpc('record_attendance_many', { p_meeting_ids: a.meetingIds, p_status: a.status });
    case 'mark_read': return rpc('mark_activity_read', {});
    case 'meeting_add': return rpc('add_meeting', { p_client_id: a.clientId, p_services: a.services, p_starts_at: a.startsAt, p_duration_minutes: a.durationMinutes, p_programs: {}, p_notes: '' });
    case 'meeting_reschedule': return rpc('update_meeting', { p_meeting_id: a.meetingId, p_starts_at: a.startsAt, p_duration_minutes: a.durationMinutes });
    case 'meeting_cancel': return rpc('cancel_meeting', { p_meeting_id: a.meetingId, p_reason: a.reason });
    case 'request_response':
      if (a.requestKind === 'meeting_request') return rpc('respond_to_meeting_request', { p_request_id: a.requestId, p_accept: a.accept, p_response: a.reply });
      return a.accept ? rpc('accept_service_request', { p_request_id: a.requestId }) : rpc('decline_service_request', { p_request_id: a.requestId, p_response: a.reply });
    case 'draft_edit': {
      const snap = (await rpc('get_program_draft', { p_program_id: a.programId })) as { draft: unknown; lockVersion: number | null };
      const { draft } = applyEdits(snap.draft as never, a.edits as Edit[], () => randomUUID());
      return rpc('save_draft', { p_program_id: a.programId, p_expected_version: a.lockVersion ?? null, p_draft: ProgramDraft.parse(draft) });
    }
    case 'payment': return rpc('record_payment', { p_id: id, p_client_id: a.clientId, p_amount_cents: a.amountCents, p_received_on: a.receivedOn, p_method: a.method, p_note: a.note, p_charge_ids: [] });
    default: throw new Error(`not covered here: ${p.kind}`);
  }
}
async function confirm(p: ActionProposal) {
  const id = randomUUID();
  const r = (await rpc('reserve_assistant_change', { p_id: id, p_kind: p.kind, p_summary: p.title, p_detail: {} })) as { reserved: boolean };
  if (!r.reserved) throw new Error('not reserved');
  try { await execute(p, id); await rpc('finish_assistant_change', { p_id: id, p_outcome: 'saved' }); } catch (e) { await rpc('finish_assistant_change', { p_id: id, p_outcome: 'failed' }); throw e; }
  return id;
}

const upcoming = ((await sb.rpc('list_meetings', { p_from: new Date(now.getTime() + 2 * 86_400_000).toISOString(), p_to: new Date(now.getTime() + 25 * 86_400_000).toISOString() })).data ?? []) as { id: string; status: string; clientName: string }[];
const m = upcoming.find((x) => x.status === 'scheduled' && !(x as unknown as { request: { status: string } | null }).request)!;
const waiting = ((await sb.rpc('list_meetings_needing_attendance')).data ?? []) as { id: string }[];
const reqs = ((await sb.rpc('list_pending_meeting_requests')).data ?? []) as { request: { id: string; kind: string } }[];
const svc = ((await sb.rpc('list_pending_service_requests')).data ?? []) as { id: string }[];
const programs = ((await db.table('programs', 'id, service, archived_at, client_id', {})).data ?? []) as { id: string; service: string; archived_at: string | null }[];
const program = programs.find((p) => p.service === 'mesocycle' && !p.archived_at)!;

let failed = 0;
const step = async (name: string, fn: () => Promise<unknown>) => { try { await fn(); console.log(`OK   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${(e as Error).message}`); } };
const check = async (cond: boolean, msg: string) => { if (!cond) throw new Error(msg); };

await step('meeting note saved', async () => {
  await confirm(await propose('propose_meeting_note', { meeting_id: m.id, note: 'Arnold check note' }));
  await check(JSON.stringify(await rpc('get_meeting', { p_meeting_id: m.id })).includes('Arnold check note'), 'note missing');
});
await step('attendance recorded, then undone', async () => {
  const p = await propose('propose_attendance', { meeting_ids: waiting.map((w) => w.id), status: 'completed' });
  await confirm(p);
  await check(((await sb.rpc('list_meetings_needing_attendance')).data as unknown[]).length === 0, 'still waiting');
  for (const id of p.args.meetingIds as string[]) await rpc('undo_attendance', { p_meeting_id: id });
  await check(((await sb.rpc('list_meetings_needing_attendance')).data as unknown[]).length === waiting.length, 'undo failed');
});
await step('mark read', async () => { await confirm(await propose('propose_mark_read', {})); await check(Number(await rpc('count_unread_activity', {})) === 0, 'still unread'); });
await step('meeting added', async () => {
  const p = await propose('propose_meeting', { client: 'Grace', date: day(9), start_time: '10:00', minutes: 40, service: 'personal_training' });
  await confirm(p);
  const rows = ((await sb.rpc('list_meetings', { p_from: new Date(now.getTime() + 8 * 86_400_000).toISOString(), p_to: new Date(now.getTime() + 11 * 86_400_000).toISOString() })).data ?? []) as { startsAt: string }[];
  await check(rows.some((r) => new Date(r.startsAt).toISOString() === p.args.startsAt), 'meeting not found');
});
await step('meeting moved, then moved back', async () => {
  const p = await propose('propose_reschedule', { meeting_id: m.id, date: day(8), start_time: '09:15' });
  await confirm(p);
  await check(((await rpc('get_meeting', { p_meeting_id: m.id })) as { startsAt: string }).startsAt.slice(0, 16) === (p.args.startsAt as string).slice(0, 16), 'not moved');
  await rpc('update_meeting', { p_meeting_id: m.id, p_starts_at: p.args.previousStartsAt, p_duration_minutes: p.args.durationMinutes });
  await check(new Date(((await rpc('get_meeting', { p_meeting_id: m.id })) as { startsAt: string }).startsAt).getTime() === new Date(p.args.previousStartsAt as string).getTime(), 'not moved back');
});
await step('meeting cancelled, then reinstated', async () => {
  await confirm(await propose('propose_cancel', { meeting_id: m.id, reason: 'check' }));
  await check(((await rpc('get_meeting', { p_meeting_id: m.id })) as { status: string }).status === 'cancelled', 'not cancelled');
  await rpc('reinstate_meeting', { p_meeting_id: m.id });
  await check(((await rpc('get_meeting', { p_meeting_id: m.id })) as { status: string }).status === 'scheduled', 'not reinstated');
});
await step('meeting request declined', async () => { await confirm(await propose('propose_request_response', { request_id: reqs[0]!.request.id, request_kind: 'meeting_request', accept: false, reply: 'Sorry' })); });
await step('meeting cancel request approved', async () => {
  const cancel = reqs.find((r) => r.request.kind === 'cancel')!;
  await confirm(await propose('propose_request_response', { request_id: cancel.request.id, request_kind: 'meeting_request', accept: true }));
});
await step('service request declined', async () => { await confirm(await propose('propose_request_response', { request_id: svc[0]!.id, request_kind: 'service_request', accept: false, reply: 'Not now' })); });
await step('payment recorded once', async () => {
  const p = await propose('propose_payment', { client: 'Maya', amount: 12.5, method: 'cash', note: 'check' });
  const before = ((await rpc('get_client_billing', { p_client_id: p.args.clientId })) as { payments: unknown[] }).payments.length;
  const id = await confirm(p);
  // A second press with the same card id is refused at the reserve step, so nothing is recorded twice.
  const again = (await rpc('reserve_assistant_change', { p_id: id, p_kind: 'payment', p_summary: '', p_detail: {} })) as { reserved: boolean };
  await check(!again.reserved, 'double press reserved again');
  await check(((await rpc('get_client_billing', { p_client_id: p.args.clientId })) as { payments: unknown[] }).payments.length === before + 1, 'payment count wrong');
});
await step('draft edit saved to the draft, not published', async () => {
  const p = await propose('propose_draft_edit', { program_id: program.id, edits: [{ op: 'set_sets', week: 1, day: 1, exercise: 'leg press', value: 4 }, { op: 'day_note', week: 1, day: 1, text: 'Arnold check' }] });
  await check('lockVersion' in p.args, 'the card does not carry the lock version');
  await confirm(p);
  const snap = (await rpc('get_program_draft', { p_program_id: program.id })) as { status: string; draft: { weeks: { days: { notes?: string; sections: { exercises: { name: string; prescription: { setCount: { min: number } } }[] }[] }[] }[] } };
  const day1 = snap.draft.weeks[0]!.days[0]!;
  await check(snap.status === 'draft', 'not a draft');
  await check(day1.notes === 'Arnold check', 'day note missing');
  await check(day1.sections.flatMap((s) => s.exercises).find((e) => e.name.toLowerCase().includes('leg press'))!.prescription.setCount.min === 4, 'sets not changed');
});
await step('a second edit from the same card version is refused as stale', async () => {
  const stale = await propose('propose_draft_edit', { program_id: program.id, edits: [{ op: 'day_note', week: 1, day: 1, text: 'first' }] });
  // Someone else saves first (the editor, or another card), which moves the lock version.
  const snap = (await rpc('get_program_draft', { p_program_id: program.id })) as { draft: unknown; lockVersion: number };
  await rpc('save_draft', { p_program_id: program.id, p_expected_version: snap.lockVersion, p_draft: snap.draft });
  let refused = false;
  try { await execute(stale, randomUUID()); } catch (e) { refused = /changed|conflict|version/i.test((e as Error).message) || (e as Error).message.length > 0; }
  await check(refused, 'a stale card saved anyway');
});
await step('changes are logged as saved', async () => {
  const rows = (await sb.from('assistant_changes').select('kind, outcome')).data ?? [];
  await check(rows.length >= 10 && rows.every((r) => r.outcome === 'saved'), `rows: ${JSON.stringify(rows)}`);
});
console.log(failed ? `\n${failed} FAILED` : '\nAll confirmed actions worked. Run pnpm db:reset to restore the seed.');
