/**
 * Import Phase A over HTTP (decision 0083, FR-12 to FR-14, NFR-01): a coach reads a file, starts a
 * batch, records choices and saves a draft program; clients never see batches.
 *
 *   pnpm db:reset && pnpm test:api
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';
import { importFile } from '@/domain/imports/importFile';
import { commitPayload, defaultReview, reviewForCommit, reviewImport } from '@/domain/imports/review';
import { buildXlsx, mesocycleDay, type XCell } from '../imports/fixtures/build';

function localConfig() {
  if (process.env.SUPABASE_TEST_URL && process.env.SUPABASE_TEST_PUBLISHABLE_KEY) {
    return { url: process.env.SUPABASE_TEST_URL, key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY };
  }
  const out = execSync('pnpm exec supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const get = (k: string) => new RegExp(`^${k}="?([^"\\n]+)"?`, 'm').exec(out)?.[1] ?? '';
  return { url: get('API_URL'), key: get('PUBLISHABLE_KEY') || get('ANON_KEY') };
}

const { url, key } = localConfig();
const PASSWORD = 'local-dev-only-password';
const CLIENT_A = '10000000-0000-4000-b000-000000000001';

async function signedIn(email: string): Promise<SupabaseClient> {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}. Did you run pnpm db:reset?`);
  return client;
}

let coach: SupabaseClient;
let client: SupabaseClient;
let enrollmentId: string;

beforeAll(async () => {
  [coach, client] = await Promise.all([signedIn('matt@example.test'), signedIn('maya.chen@example.test')]);
  const enrollment = await coach.from('service_enrollments').select('id').eq('client_id', CLIENT_A).eq('service', 'mesocycle').single();
  expect(enrollment.error).toBeNull();
  enrollmentId = enrollment.data!.id;
});

describe('importing a program over HTTP', () => {
  it('reads a file, records choices and saves a draft program once', async () => {
    const rows = [
      { name: 'Leg Press', rir: { n: 46024, style: 'date' } as XCell, sets: [[450, 12]] as [string | number, string | number][] },
      { name: 'Leg Curl', rir: '1-2', sets: [['90 ds', 10]] as [string | number, string | number][] },
    ];
    const cells = { B2: 'PROGRAM STYLE:  Imported legs', B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1 Legs', rows }) };
    const result = await importFile(buildXlsx([{ name: 'Week 1', cells }]), `legs-${crypto.randomUUID()}.xlsx`);

    const created = await coach.rpc('create_import_batch', { p_enrollment_id: enrollmentId, p_result: result, p_review: defaultReview(result) });
    expect(created.error).toBeNull();
    const batchId = created.data as string;
    expect((await client.from('import_batches').select('id').eq('id', batchId)).data).toEqual([]);

    expect(result.issues.some((i) => i.code === 'RIR_DATE_CONVERTED')).toBe(false);
    // Program only here; the next test brings past results.
    const review = { ...defaultReview(result), scope: 'program' as const, title: 'Imported legs' };
    expect((await coach.rpc('save_import_review', { p_batch_id: batchId, p_expected_version: 1, p_review: review })).data).toBe(2);

    const reviewed = reviewImport(result, review);
    expect(reviewed.open).toBe(0);
    const idempotency = crypto.randomUUID();
    const payload = commitPayload(review, reviewed)!;
    const commit = () => coach.rpc('commit_import', { p_batch_id: batchId, p_idempotency_key: idempotency, p_review: reviewForCommit(review, reviewed), p_draft: payload.draft, p_history: payload.history });
    const saved = await commit();
    expect(saved.error).toBeNull();
    expect((await commit()).data).toBe(saved.data);

    const draft = await coach.rpc('get_program_draft', { p_program_id: saved.data });
    expect(draft.error).toBeNull();
    expect(draft.data.draft.title).toBe('Imported legs');
    expect(draft.data.draft.weeks[0].days[0].sections[0].exercises[0].prescription.targets[0].rir).toEqual({ min: 1, max: 2 });
    expect((await client.rpc('get_published_program', { p_program_id: saved.data })).error).not.toBeNull();
  });

  it('imports past results that reach the client’s log on first publish (decision 0084)', async () => {
    const rows = [
      { name: 'Leg Press', rir: 2, sets: [[450, 12], [450, 10]] as [string | number, string | number][] },
      { name: 'Leg Curl', rir: '1-2', sets: [['90 ds', 10]] as [string | number, string | number][] },
    ];
    const cells = { B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1 Legs', rows }) };
    const result = await importFile(buildXlsx([{ name: 'Week 1', cells }]), `past-${crypto.randomUUID()}.xlsx`);
    const annotation = result.issues.find((i) => i.code === 'LOAD_ANNOTATION')!;
    const review = { ...defaultReview(result, { hasCurrentProgram: true }), startDate: '2026-10-05', decisions: [{ issueId: annotation.id, action: 'keep' as const }] };
    expect(review).toMatchObject({ scope: 'program_and_results', placement: 'another' });
    const created = await coach.rpc('create_import_batch', { p_enrollment_id: enrollmentId, p_result: result, p_review: review });
    const reviewed = reviewImport(result, review);
    const payload = commitPayload(review, reviewed)!;
    expect(payload.history).toHaveLength(1);
    const saved = await coach.rpc('commit_import', { p_batch_id: created.data, p_idempotency_key: crypto.randomUUID(), p_review: reviewForCommit(review, reviewed), p_draft: payload.draft, p_history: payload.history });
    expect(saved.error).toBeNull();
    expect((await coach.rpc('publish_revision', { p_program_id: saved.data, p_expected_version: 1 })).error).toBeNull();

    const log = await client.rpc('get_training_log', { p_program_id: saved.data });
    expect(log.error).toBeNull();
    expect(log.data).toHaveLength(1);
    expect(log.data[0]).toMatchObject({ status: 'completed', performedOn: '2026-10-05', notes: 'Leg Curl, set 1: ds', updatedByStaff: true });
    expect(log.data[0].sets.map((s: { setNumber: number; loadValue: number; reps: number }) => [s.setNumber, s.loadValue, s.reps]))
      .toEqual(expect.arrayContaining([[1, 450, 12], [2, 450, 10], [1, 90, 10]]));
  });

  it('refuses a commit with a choice still missing', async () => {
    const cells = { B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1', rows: [{ name: 'Squat', rir: 'lots', sets: [] }] }) };
    const result = await importFile(buildXlsx([{ name: 'Week 1', cells }]), 'squat.xlsx');
    const created = await coach.rpc('create_import_batch', { p_enrollment_id: enrollmentId, p_result: result, p_review: defaultReview(result) });
    const reviewed = reviewImport(result, defaultReview(result));
    const res = await coach.rpc('commit_import', { p_batch_id: created.data, p_idempotency_key: crypto.randomUUID(), p_review: defaultReview(result), p_draft: reviewed.program });
    expect(res.error?.code).toBe('22023');
  });

  it('does not let a client start an import', async () => {
    const res = await client.rpc('create_import_batch', { p_enrollment_id: enrollmentId, p_result: {}, p_review: {} });
    expect(res.error?.code).toBe('42501');
  });
});
