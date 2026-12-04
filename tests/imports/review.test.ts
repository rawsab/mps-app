import { describe, expect, it } from 'vitest';
import type { NormalizedImport } from '@/domain/imports/contract';
import { importFile } from '@/domain/imports/importFile';
import { defaultReview, draftForSave, issueActions, reviewForCommit, reviewImport, suggestedTitle, type ImportDecision } from '@/domain/imports/review';
import { buildDocx, buildXlsx, fileProperties, mesocycleDay } from './fixtures/build';

// Decision 0083: Phase A review replays Matt's choices over the parsed file.
const exercises = (p: NonNullable<ReturnType<typeof reviewImport>['program']>) => p.weeks.flatMap((w) => w.days.flatMap((d) => d.sections.flatMap((s) => s.exercises)));
const issue = (r: NormalizedImport, code: string) => r.issues.find((i) => i.code === code)!;
/** These cases look at the program alone; past results have their own tests below. */
const programOnly = (r: NormalizedImport) => ({ ...defaultReview(r), scope: 'program' as const });
const decide = (r: NormalizedImport, decisions: ImportDecision[]) => reviewImport(r, { ...programOnly(r), decisions });

async function mesocycle() {
  const rows = [
    { name: 'Leg Press or', rir: 2, sets: [[450, 12]] as [string | number, string | number][], tempo: '3-1-1' },
    { name: 'Smith Squat', rir: 'lots', sets: [['90 ds', 8]] as [string | number, string | number][] },
    { name: 'Leg Curl', rir: '1-2', sets: [[100, 10]] as [string | number, string | number][] },
  ];
  const cells = { B2: 'PROGRAM STYLE:  Legs block', B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1 Legs', rows, insertTempo: true }) };
  return importFile(buildXlsx([{ name: 'Week 1', cells }]), 'legs.xlsx');
}

describe('import review (Phase A, program only)', () => {
  it('sets past-result issues aside and leaves program issues open', async () => {
    const r = await mesocycle();
    const reviewed = reviewImport(r, programOnly(r));
    const state = (code: string) => reviewed.issues.find((i) => i.issue.code === code)!.state;
    expect(state('LOAD_ANNOTATION')).toBe('not_needed');
    expect(state('HISTORY_DATE_REQUIRED')).toBe('not_needed');
    expect(state('RANGE_UNRECOGNIZED')).toBe('open');
    expect(state('EXERCISE_ALTERNATIVE')).toBe('open');
    expect(reviewed.open).toBe(3);
    expect(reviewed.logged).toEqual({ sessions: 1, sets: 3, feedback: 0 });
    expect(reviewed.history).toEqual([]);
    expect(draftForSave(reviewed)).toBeNull();
  });

  it('applies accepted suggestions, notes and alternatives, then saves with fresh ids', async () => {
    const r = await mesocycle();
    const tempo = r.issues.find((i) => i.message.includes('"Tempo"'))!;
    const reviewed = decide(r, [
      { issueId: issue(r, 'RANGE_UNRECOGNIZED').id, action: 'edit', text: '1-2' },
      { issueId: issue(r, 'EXERCISE_ALTERNATIVE').id, action: 'accept' },
      { issueId: tempo.id, action: 'notes' },
    ]);
    expect(reviewed.open).toBe(0);
    const [press, curl] = exercises(reviewed.program!);
    expect(press).toMatchObject({ name: 'Leg Press', groupId: null, notes: 'Tempo: 3-1-1', alternatives: [{ name: 'Smith Squat' }] });
    expect(press!.prescription.targets[0]!.rir).toEqual({ min: 2, max: 2 });
    // Smith Squat's RIR fix no longer applies once it is an alternative.
    const rir = reviewed.issues.find((i) => i.issue.code === 'RANGE_UNRECOGNIZED')!;
    expect(rir.state).toBe('not_needed');
    // Saved choices record why each set-aside blocking issue needs nothing, for the server's check.
    const forCommit = reviewForCommit({ ...programOnly(r), decisions: [
      { issueId: rir.issue.id, action: 'edit', text: '1-2' }, { issueId: issue(r, 'EXERCISE_ALTERNATIVE').id, action: 'accept' }, { issueId: tempo.id, action: 'notes' },
    ] }, reviewed);
    const blocking = r.issues.filter((i) => i.severity === 'blocking' && !['HISTORY_DATE_REQUIRED', 'LOAD_UNIT_UNKNOWN'].includes(i.code));
    for (const b of blocking) expect(forCommit.decisions.some((d) => d.issueId === b.id), b.code).toBe(true);
    expect(forCommit.decisions.find((d) => d.issueId === rir.issue.id)).toMatchObject({ action: 'exclude', reason: expect.stringContaining('alternative') });
    expect(reviewImport(r, forCommit).program).toEqual(reviewed.program);
    expect(curl!.name).toBe('Leg Curl');
    const saved = draftForSave(reviewed, (() => { let n = 0; return () => `00000000-0000-4000-a000-${String(++n).padStart(12, '0')}`; })())!;
    expect(saved.title).toBe('legs');
    expect(JSON.stringify(saved)).not.toMatch(/"id":"w1/);
  });

  it('keeps alternatives as separate exercises and RIR from the suggestion', async () => {
    const r = await mesocycle();
    const tempo = r.issues.find((i) => i.message.includes('"Tempo"'))!;
    const reviewed = decide(r, [
      { issueId: issue(r, 'RANGE_UNRECOGNIZED').id, action: 'edit', text: '1-2' },
      { issueId: issue(r, 'EXERCISE_ALTERNATIVE').id, action: 'separate' },
      { issueId: tempo.id, action: 'exclude', reason: 'Not used' },
    ]);
    const list = exercises(reviewed.program!);
    expect(list.map((e) => [e.name, e.groupId])).toEqual([['Leg Press', null], ['Smith Squat', null], ['Leg Curl', null]]);
    expect(list[1]!.prescription.targets[0]!.rir).toEqual({ min: 1, max: 2 });
    expect(list[0]!.notes).toBe('');
  });

  it('needs a reason to leave something out, and an edit that reads', async () => {
    const r = await mesocycle();
    const rir = issue(r, 'RANGE_UNRECOGNIZED');
    expect(issueActions(rir)).toEqual(['edit', 'exclude']);
    const noReason = decide(r, [{ issueId: rir.id, action: 'exclude' }]).issues.find((i) => i.issue.id === rir.id)!;
    expect(noReason).toMatchObject({ state: 'open', error: 'Say why it’s left out.' });
    const bad = decide(r, [{ issueId: rir.id, action: 'edit', text: 'lots' }]).issues.find((i) => i.issue.id === rir.id)!;
    expect(bad.state).toBe('open');
    expect(bad.error).toBeTruthy();
    const good = decide(r, [{ issueId: rir.id, action: 'edit', text: '2-3' }]);
    expect(good.issues.find((i) => i.issue.id === rir.id)!.state).toBe('resolved');
    expect(exercises(good.program!)[1]!.prescription.targets[0]!.rir).toEqual({ min: 2, max: 3 });
  });

  it('uses the chosen unit for loads written without one', async () => {
    const doc = buildDocx([{ table: [['Day 1', 'Sets', 'Reps', 'Weight'], ['Squat', '3', '8', '40'], ['Row', '3', '10', '20 kg']] }]);
    const r = await importFile(doc, 'session.docx');
    const lb = reviewImport(r, programOnly(r));
    expect(lb.issues.find((i) => i.issue.code === 'LOAD_UNIT_UNKNOWN')!.state).toBe('resolved');
    expect(exercises(lb.program!).map((e) => e.prescription.targets[0]!.load)).toEqual([
      { mode: 'external', value: { min: 40, max: 40 }, unit: 'lb' }, { mode: 'external', value: { min: 20, max: 20 }, unit: 'kg' },
    ]);
    const kg = reviewImport(r, { ...programOnly(r), loadUnit: 'kg' });
    expect(exercises(kg.program!)[0]!.prescription.targets[0]!.load).toMatchObject({ unit: 'kg' });
    expect(draftForSave(lb)).not.toBeNull();
  });

  it('applies per-set targets and keeps unreadable prescriptions as notes', async () => {
    const doc = buildDocx([
      { table: [['Day 1', 'Sets', 'Reps'], ['Push-up', '2', '20, 18']] },
      { table: [['Finisher'], ['Carry', 'walk to the wall and back']] },
    ]);
    const r = await importFile(doc, 'session.docx');
    const perSet = issue(r, 'PER_SET_TARGETS_AMBIGUOUS');
    const notes = r.issues.find((i) => i.code === 'UNRECOGNIZED_CONTENT' && i.target?.column === 'notes')!;
    const reviewed = decide(r, [{ issueId: perSet.id, action: 'accept' }, { issueId: notes.id, action: 'notes' }]);
    expect(reviewed.open).toBe(0);
    const pushUp = reviewed.program!.weeks[0]!.days[0]!.sections[0]!.exercises[0]!;
    expect(pushUp.prescription.targets.map((t) => t.effort)).toEqual([
      { kind: 'reps', reps: { min: 20, max: 20 }, perSide: false }, { kind: 'reps', reps: { min: 18, max: 18 }, perSide: false },
    ]);
    expect(reviewed.program!.sharedSections[0]!.exercises[0]!.notes).toBe('walk to the wall and back');
  });

  it('ignores a choice that does not fit the item', async () => {
    const r = await mesocycle();
    const alt = issue(r, 'EXERCISE_ALTERNATIVE');
    const reviewed = decide(r, [{ issueId: alt.id, action: 'edit', text: 'Squat' }]).issues.find((i) => i.issue.id === alt.id)!;
    expect(reviewed).toMatchObject({ state: 'open', decision: null });
  });

  it('names the program after the file, whatever its labels and properties say', async () => {
    const table = { table: [['Day 1', 'Sets', 'Reps'], ['Squat', '3', '8']] };
    expect(suggestedTitle(await importFile(buildDocx([table], undefined, fileProperties({ title: 'Session 4' })), 'Maya_session_5.docx'))).toBe('Maya session 5');
    expect(suggestedTitle(await mesocycle())).toBe('legs');
  });
});
