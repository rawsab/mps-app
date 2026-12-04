import { describe, expect, it } from 'vitest';
import type { NormalizedImport } from '@/domain/imports/contract';
import { importFile } from '@/domain/imports/importFile';
import { addDays, commitPayload, defaultReview, pastSetKey, reviewForCommit, reviewImport, type ImportReview } from '@/domain/imports/review';
import { buildXlsx, mesocycleDay } from './fixtures/build';

// Decision 0084: placement, program dates and past mesocycle results.
type Row = { name: string; rir: string | number; sets: [string | number, string | number][] };

async function twoWeeks(): Promise<NormalizedImport> {
  const day = (originRow: number, title: string, rows: Row[]) => mesocycleDay({ originRow, title, rows });
  const week1 = {
    B5: 'Week 1',
    ...day(7, 'Day 1 Legs', [
      { name: 'Leg Press or', rir: 2, sets: [[450, 12], [450, 11]] },
      { name: 'Hack Squat', rir: 2, sets: [[200, 10]] },
      { name: 'Leg Curl', rir: '1-2', sets: [['90 ds', 10], ['80', 'lots']] },
    ]),
    ...day(16, 'Day 2 Pull', [{ name: 'Row', rir: 2, sets: [[150, 10], [150, 9], [150, 8]] }]),
  };
  const week2 = { B5: 'Week 2', ...day(7, 'Day 1 Legs', [{ name: 'Leg Press', rir: 1, sets: [[460, 12]] }]) };
  return importFile(buildXlsx([{ name: 'Week 1', cells: week1 }, { name: 'Week 2', cells: week2 }]), 'block.xlsx');
}

const ids = () => { let n = 0; return () => `00000000-0000-4000-a000-${String(++n).padStart(12, '0')}`; };
const find = (r: NormalizedImport, code: string, text?: string) => r.issues.find((i) => i.code === code && (!text || i.message.includes(text)))!;

/** Choices for every blocking issue in the fixture, with past results. */
function decided(r: NormalizedImport, extra: Partial<ImportReview> = {}): ImportReview {
  return {
    ...defaultReview(r), startDate: '2026-11-02', ...extra,
    decisions: [
      { issueId: find(r, 'EXERCISE_ALTERNATIVE').id, action: 'separate' },
      { issueId: find(r, 'LOAD_ANNOTATION').id, action: 'keep' },
      { issueId: find(r, 'RANGE_UNRECOGNIZED', 'lots').id, action: 'exclude', reason: 'Not readable' },
    ],
  };
}

describe('past results (decision 0084)', () => {
  it('chooses past results by default when the file has logged sets, and placement from the service', async () => {
    const r = await twoWeeks();
    expect(defaultReview(r)).toMatchObject({ scope: 'program_and_results', placement: 'current', startDate: null, setCountsFromLogs: true });
    expect(defaultReview(r, { hasCurrentProgram: true }).placement).toBe('another');
  });

  it('asks about logged sets once past results are included', async () => {
    const r = await twoWeeks();
    const reviewed = reviewImport(r, defaultReview(r));
    const state = (code: string, text?: string) => reviewed.issues.find((i) => i.issue === find(r, code, text))!;
    expect(state('LOAD_ANNOTATION')).toMatchObject({ state: 'open', actions: ['keep', 'exclude'] });
    expect(state('RANGE_UNRECOGNIZED', 'lots')).toMatchObject({ state: 'open', actions: ['exclude'] });
    expect(reviewed.saveProblems).toContain('Choose when Week 1 started, so each past workout has a date.');
    expect(commitPayload(defaultReview(r), reviewed)).toBeNull();
  });

  it('builds dated workouts, notes annotations and skips left-out sets', async () => {
    const r = await twoWeeks();
    const reviewed = reviewImport(r, decided(r));
    expect(reviewed.open).toBe(0);
    expect(reviewed.saveProblems).toEqual([]);
    expect(reviewed.history.map((s) => [s.label, s.date, s.sets.length])).toEqual([
      ['Week 1 · Day 1', '2026-11-02', 4], ['Week 1 · Day 2', '2026-11-03', 3], ['Week 2 · Day 1', '2026-11-09', 1],
    ]);
    const legs = reviewed.history[0]!;
    expect(legs.startTime).toBe('18:00');
    expect(legs.notes).toBe('Leg Curl, set 1: ds');
    const curl = reviewed.program!.weeks[0]!.days[0]!.sections[0]!.exercises[2]!;
    expect(legs.sets.filter((s) => s.exerciseId === curl.id)).toEqual([expect.objectContaining({ exerciseId: curl.id, fromExerciseId: curl.id, setNumber: 1, load: { mode: 'external', value: { min: 90, max: 90 }, unit: 'lb' }, reps: 10, edited: false, removed: false })]);
    expect(reviewed.program!.weeks.map((w) => w.startDate)).toEqual(['2026-11-02', '2026-11-09']);
  });

  it('lets a workout keep its own date', async () => {
    const r = await twoWeeks();
    const reviewed = reviewImport(r, decided(r, { dayDates: { 'weeks.0.days.1': '2026-11-05' } }));
    expect(reviewed.history[1]).toMatchObject({ date: '2026-11-05', suggestedDate: '2026-11-03' });
  });

  it('fills missing set counts from the most sets logged in one workout, only when asked', async () => {
    const r = await twoWeeks();
    const counts = (review: ImportReview) => reviewImport(r, review).program!.weeks.flatMap((w) => w.days.flatMap((d) => d.sections[0]!.exercises.map((e) => e.prescription.setCount?.max ?? null)));
    expect(counts(decided(r))).toEqual([2, 1, 1, 3, 1]);
    expect(counts(decided(r, { setCountsFromLogs: false }))).toEqual([null, null, null, null, null]);
  });

  it('counts a merged alternative’s sets apart from the slot’s own', async () => {
    const r = await twoWeeks();
    const review = decided(r);
    review.decisions[0] = { issueId: find(r, 'EXERCISE_ALTERNATIVE').id, action: 'accept' };
    const press = reviewImport(r, review).program!.weeks[0]!.days[0]!.sections[0]!.exercises[0]!;
    expect(press.prescription.setCount).toEqual({ min: 2, max: 2 });
  });

  it('gives a merged alternative’s sets to the slot, numbered after its own', async () => {
    const r = await twoWeeks();
    const review = decided(r);
    review.decisions[0] = { issueId: find(r, 'EXERCISE_ALTERNATIVE').id, action: 'accept' };
    const legs = reviewImport(r, review).history[0]!;
    const press = reviewImport(r, review).program!.weeks[0]!.days[0]!.sections[0]!.exercises[0]!;
    expect(legs.sets.filter((s) => s.exerciseId === press.id).map((s) => s.setNumber)).toEqual([1, 2, 3]);
  });

  it('sends workouts against the saved draft’s ids, and none with “Program only”', async () => {
    const r = await twoWeeks();
    const review = decided(r);
    const reviewed = reviewImport(r, review);
    const payload = commitPayload(review, reviewed, ids())!;
    const dayIds = payload.draft.weeks.flatMap((w) => w.days.map((d) => d.id));
    const exerciseIds = new Set(payload.draft.weeks.flatMap((w) => w.days.flatMap((d) => d.sections.flatMap((s) => s.exercises.map((e) => e.id)))));
    expect(payload.history.map((s) => s.dayId)).toEqual(dayIds);
    expect(payload.history.flatMap((s) => s.sets).every((set) => exerciseIds.has(set.exerciseId))).toBe(true);
    expect(payload.history[0]!.sets[0]).toMatchObject({ loadMode: 'external', loadValue: 450, loadUnit: 'lb', reps: 12, setNumber: 1 });
    const programOnly = { ...review, scope: 'program' as const };
    expect(commitPayload(reviewForCommit(programOnly, reviewImport(r, programOnly)), reviewImport(r, programOnly))!.history).toEqual([]);
  });

  it('needs a start date and a complete program for a past program', async () => {
    const r = await twoWeeks();
    const noDate = reviewImport(r, { ...decided(r), scope: 'program', placement: 'past', startDate: null });
    expect(noDate.saveProblems[0]).toBe('Choose when Week 1 started, so the past program sorts by when it ran.');
    const noCounts = reviewImport(r, { ...decided(r), placement: 'past', setCountsFromLogs: false });
    expect(noCounts.saveProblems.join(' ')).toContain('set count is missing');
    expect(reviewImport(r, { ...decided(r), placement: 'past' }).saveProblems).toEqual([]);
  });

  it('takes corrections to logged sets before saving, and leaves removed sets out', async () => {
    const r = await twoWeeks();
    const base = reviewImport(r, decided(r));
    const [first, second] = base.history[0]!.sets;
    const review = decided(r, { setEdits: { [first!.key]: { load: '460', reps: '11' }, [second!.key]: { removed: true } } });
    const reviewed = reviewImport(r, review);
    const sets = reviewed.history[0]!.sets;
    expect(sets[0]).toMatchObject({ load: { mode: 'external', value: { min: 460, max: 460 }, unit: 'lb' }, reps: 11, edited: true, original: { reps: 12 } });
    expect(sets[1]).toMatchObject({ removed: true });
    // The slot's set count follows the sets kept.
    expect(reviewed.program!.weeks[0]!.days[0]!.sections[0]!.exercises[0]!.prescription.setCount).toEqual({ min: 1, max: 1 });
    const payload = commitPayload(review, reviewed, ids())!;
    expect(payload.history[0]!.sets.length).toBe(base.history[0]!.sets.length - 1);
    expect(payload.history[0]!.sets[0]).toMatchObject({ loadValue: 460, loadUnit: 'lb', reps: 11 });
    expect(first!.key).toBe(pastSetKey('weeks.0.days.0', first!.fromExerciseId, 1));
  });

  it('keeps a correction that doesn’t read from being saved', async () => {
    const r = await twoWeeks();
    const key = reviewImport(r, decided(r)).history[0]!.sets[0]!.key;
    const reviewed = reviewImport(r, decided(r, { setEdits: { [key]: { load: 'heavy' } } }));
    expect(reviewed.history[0]!.sets[0]).toMatchObject({ error: expect.any(String), load: { value: { min: 450 } } });
    expect(reviewed.saveProblems.join(' ')).toContain('doesn’t read');
    expect(commitPayload(decided(r), reviewed)).toBeNull();
  });

  it('adds days without shifting across time zones', () => {
    expect(addDays('2026-03-07', 1)).toBe('2026-03-08');
    expect(addDays('2026-10-31', 7)).toBe('2026-11-07');
  });
});
