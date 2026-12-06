// Operator check: runs every assistant tool directly (no model) as a seed coach against the local stack,
// so each tool's database calls and output shapes are proven on real data (decision 0106). Local only.
// Run: pnpm exec tsx --env-file=.env.local scripts/assistant-tools-check.ts [toolName]
import { createClient } from '@supabase/supabase-js';
import { TOOLS } from '../supabase/functions/_shared/assistant';
import type { Ctx } from '../supabase/functions/_shared/assistant-kit';

const url = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Local stack only.');
const key = process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const sb = createClient(url, key, { auth: { persistSession: false } });
const { error } = await sb.auth.signInWithPassword({ email: process.env.CHECK_EMAIL ?? 'priya.nair@example.test', password: 'local-dev-only-password' });
if (error) throw error;
const tz = (await sb.from('profiles').select('timezone').single()).data?.timezone ?? 'America/Toronto';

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
const now = new Date(process.env.CHECK_NOW ?? Date.now());
const ctx: Ctx = { db, embed: async () => Array(768).fill(0.01), tz, now, proposals: [], widgets: [], page: null };

const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
const clients = (await db.clients()).data ?? [];
const maya = clients.find((c) => c.full_name.startsWith('Maya'))!;
const programs = ((await db.table('programs', 'id, service, client_id, archived_at', { eq: { client_id: maya.id } })).data ?? []) as { id: string; service: string; archived_at: string | null }[];
const program = programs.find((p) => !p.archived_at && p.service === 'mesocycle')!;
const meetings = ((await db.rpc('list_meetings', { p_from: now.toISOString(), p_to: new Date(now.getTime() + 20 * 86_400_000).toISOString() })).data ?? []) as { id: string; clientName: string; startsAt: string }[];
const attendance = ((await db.rpc('list_meetings_needing_attendance', {})).data ?? []) as { id: string }[];
const requests = ((await db.rpc('list_pending_meeting_requests', {})).data ?? []) as { request: { id: string } }[];
const svc = ((await db.rpc('list_pending_service_requests', {})).data ?? []) as { id: string }[];
const m0 = meetings.find((m) => new Date((m as unknown as { startsAt: string }).startsAt) > new Date(now.getTime() + 86_400_000)) ?? meetings[0];

const cases: [string, Record<string, unknown>][] = [
  ['list_clients', {}], ['find_client', { query: 'ma' }], ['get_client_summary', { client: 'Maya' }], ['search_help', { question: 'how do I add a charge' }],
  ['list_meetings', { from_date: day(0), to_date: day(14) }], ['get_meeting', { meeting_id: m0?.id }], ['find_open_times', { meeting_id: m0?.id }], ['get_client_schedule', { client: 'Grace' }],
  ['list_pending_requests', {}], ['list_attendance_to_record', {}], ['get_unread_counts', {}],
  ['get_activity_summary', { days: 14 }], ['get_client_activity', { client: 'Maya' }], ['get_program_changes', { client: 'Maya' }], ['list_programs', { client: 'Maya' }],
  ['get_program_overview', { program_id: program?.id }], ['get_program_day', { program_id: program?.id, week: 1, day: 1 }], ['get_exercise_history', { client: 'Maya', exercise: 'cable row' }], ['list_templates', {}],
  ['get_client_trends', { client: 'Maya', metric: 'weight' }], ['get_client_trends', { client: 'Maya', metric: 'calories' }], ['get_client_trends', { client: 'Maya', metric: 'workouts' }], ['get_nutrition_program', { client: 'Maya' }],
  ['get_billing_overview', {}], ['list_unpaid', {}], ['get_client_billing', { client: 'Maya' }],
  // Proposals: nothing here saves.
  ['propose_time_off', { date: day(5), start_time: '13:00', end_time: '15:00', note: 'check' }],
  ['propose_meeting', { client: 'Grace', date: day(6), start_time: '09:00', minutes: 40, service: 'personal_training' }],
  ['propose_reschedule', { meeting_id: m0?.id, date: day(6), start_time: '10:00' }],
  ['propose_cancel', { meeting_id: m0?.id, reason: 'test' }],
  ['propose_meeting_note', { meeting_id: m0?.id, note: 'Bring bands' }],
  ['propose_attendance', { meeting_ids: attendance.map((a) => a.id), status: 'completed' }],
  ['propose_mark_read', {}],
  ['propose_request_response', { request_id: requests[0]?.request.id, request_kind: 'meeting_request', accept: false, reply: 'Sorry, not that day' }],
  ['propose_request_response', { request_id: svc[0]?.id, request_kind: 'service_request', accept: true }],
  ['propose_duplicate_program', { program_id: program?.id }],
  ['propose_duplicate_program', { program_id: program?.id, to_client: 'Grace' }],
  ['propose_set_current_program', { program_id: program?.id }],
  ['propose_draft_edit', { program_id: program?.id, edits: [{ op: 'set_rir', day: 1, exercise: 'leg press', value: 2 }, { op: 'set_sets', exercise: 'cable row', value: 4 }, { op: 'day_note', day: 1, text: 'Warm up well' }] }],
  ['propose_payment', { client: 'Maya', amount: 100, method: 'e_transfer' }],
];

const only = process.argv[2];
let failed = 0;
for (const [name, args] of cases) {
  if (only && only !== name) continue;
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) { console.log(`MISSING ${name}`); failed++; continue; }
  ctx.widgets.length = 0; ctx.proposals.length = 0;
  const before = 0;
  try {
    const out = await tool.run(ctx, args);
    const json = JSON.stringify(out);
    console.log(`OK   ${name}  ${json.length} chars, +${ctx.widgets.length - before} widget  ${json.slice(0, process.env.WIDE ? 900 : 160)}`);
  } catch (e) {
    console.log(`ERR  ${name}  ${(e as Error).message}`);
    failed++;
  }
}
console.log(`\n${cases.length} calls, ${failed} errors. Tools defined: ${TOOLS.length}. Nothing was saved.`);
const untested = TOOLS.filter((t) => !cases.some(([n]) => n === t.name));
if (untested.length) console.log('Not exercised:', untested.map((t) => t.name).join(', '));
