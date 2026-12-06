import { describe, expect, it } from 'vitest';
import { applyEdits, summariseChanges, type DraftLike, type Edit } from '../../supabase/functions/_shared/assistant-draft';
import { prescriptionText } from '../../supabase/functions/_shared/assistant-kit';

const target = (reps: [number, number], rir: number) => ({ effort: { kind: 'reps', reps: { min: reps[0], max: reps[1] }, perSide: false }, load: null, rir: { min: rir, max: rir }, rpe: null, annotations: [] });
const ex = (id: string, name: string, sets = 3) => ({ id, name, logicalKey: name.toLowerCase(), demoUrl: null, notes: '', alternatives: [{ id: `${id}-alt`, name: 'Alt' }], prescription: { setCount: { min: sets, max: sets }, targets: [target([8, 12], 3)] } });
const week = (n: number): DraftLike['weeks'][number] => ({
  id: `w${n}`, index: n, label: `Week ${n}`,
  days: [
    { id: `w${n}d1`, label: 'Legs', sections: [{ id: `w${n}s1`, exercises: [ex(`w${n}e1`, 'Leg Press'), ex(`w${n}e2`, 'Squat')] }] },
    { id: `w${n}d2`, label: 'Pull', sections: [{ id: `w${n}s2`, exercises: [ex(`w${n}e3`, 'Cable Row'), ex(`w${n}e4`, 'Machine Row')] }] },
  ],
});
const draft = (): DraftLike => ({ title: 'Block', weeks: [week(1), week(2), week(3)] });
let counter = 0;
const newId = () => `new-${++counter}`;
const edit = (e: Edit) => applyEdits(draft(), [e], newId);

describe('prescriptionText', () => {
  it('writes sets, reps, RIR and load on one line', () => {
    expect(prescriptionText(ex('a', 'x').prescription)).toBe('3 sets x 8-12 reps RIR 3');
    const loaded = { setCount: { min: 3, max: 3 }, targets: [{ ...target([5, 5], 2), load: { mode: 'external', value: { min: 100, max: 100 }, unit: 'lb' } }] };
    expect(prescriptionText(loaded)).toBe('3 sets x 5 reps RIR 2 load 100 lb');
  });
  it('keeps "?" targets and stack loads distinct from numbers', () => {
    expect(prescriptionText({ setCount: { min: 2, max: 2 }, targets: [{ effort: { kind: 'to_find', perSide: false }, load: { mode: 'to_find' }, rir: null, rpe: null, annotations: [] }] })).toBe('2 sets x reps: client finds them load: client finds it');
    expect(prescriptionText({ setCount: null, targets: [] })).toBe('not prescribed');
  });
});

describe('applyEdits', () => {
  it('changes one exercise in every week and leaves the input alone', () => {
    const input = draft();
    const { draft: out, changes } = applyEdits(input, [{ op: 'set_rir', day: 1, exercise: 'leg press', value: 2 }], newId);
    expect(out.weeks.map((w) => w.days[0]!.sections[0]!.exercises[0]!.prescription.targets[0]!.rir)).toEqual([{ min: 2, max: 2 }, { min: 2, max: 2 }, { min: 2, max: 2 }]);
    expect(input.weeks[0]!.days[0]!.sections[0]!.exercises[0]!.prescription.targets[0]!.rir).toEqual({ min: 3, max: 3 });
    expect(summariseChanges(changes)).toEqual(['Leg Press, day 1 (Legs), weeks 1-3: RIR 3 → RIR 2']);
  });
  it('shows only the part that changed, and skips weeks that already match', () => {
    const d = draft();
    d.weeks[1]!.days[0]!.sections[0]!.exercises[1]!.prescription.setCount = { min: 4, max: 4 };
    const { changes } = applyEdits(d, [{ op: 'set_sets', day: 1, exercise: 'Squat', value: 4 }], newId);
    expect(summariseChanges(changes)).toEqual(['Squat, day 1 (Legs), weeks 1, 3: 3 sets → 4 sets']);
    expect(() => applyEdits(d, [{ op: 'set_sets', week: 2, day: 1, exercise: 'Squat', value: 4 }], newId)).toThrow(/change nothing/);
    expect(summariseChanges(applyEdits(draft(), [{ op: 'set_reps', week: 1, day: 1, exercise: 'Squat', value: 5 }], newId).changes)).toEqual(['Squat, day 1 (Legs), week 1: 8-12 reps → 5 reps']);
  });
  it('limits an edit to one week', () => {
    const { draft: out } = edit({ op: 'set_sets', week: 2, day: 1, exercise: 'Squat', value: 5 });
    expect(out.weeks.map((w) => w.days[0]!.sections[0]!.exercises[1]!.prescription.setCount)).toEqual([{ min: 3, max: 3 }, { min: 5, max: 5 }, { min: 3, max: 3 }]);
  });
  it('sets reps as a range and keeps per side', () => {
    const { draft: out } = edit({ op: 'set_reps', week: 1, day: 1, exercise: 'Squat', value: 6, max: 8 });
    expect(out.weeks[0]!.days[0]!.sections[0]!.exercises[1]!.prescription.targets[0]!.effort).toEqual({ kind: 'reps', reps: { min: 6, max: 8 }, perSide: false });
  });
  it('never sets a load without a unit', () => {
    expect(() => edit({ op: 'set_load', day: 1, exercise: 'Squat', value: 100 })).toThrow(/lb or kg/);
    const { draft: out } = edit({ op: 'set_load', week: 1, day: 1, exercise: 'Squat', value: 100, unit: 'kg' });
    expect(out.weeks[0]!.days[0]!.sections[0]!.exercises[1]!.prescription.targets[0]!.load).toEqual({ mode: 'external', value: { min: 100, max: 100 }, unit: 'kg' });
  });
  it('resizes per-set targets when the set count changes', () => {
    const d = draft();
    const e0 = d.weeks[0]!.days[0]!.sections[0]!.exercises[0]!;
    e0.prescription.targets = [target([8, 8], 3), target([6, 6], 2), target([4, 4], 1)];
    const { draft: out } = applyEdits(d, [{ op: 'set_sets', week: 1, day: 1, exercise: 'Leg Press', value: 4 }], newId);
    expect(out.weeks[0]!.days[0]!.sections[0]!.exercises[0]!.prescription.targets).toHaveLength(4);
  });
  it('refuses reps on a timed exercise, bad ranges and unknown exercises', () => {
    const d = draft();
    d.weeks[0]!.days[0]!.sections[0]!.exercises[0]!.prescription.targets = [{ effort: { kind: 'duration', seconds: { min: 30, max: 30 }, perSide: false }, load: null, rir: null, rpe: null, annotations: [] }];
    expect(() => applyEdits(d, [{ op: 'set_reps', week: 1, day: 1, exercise: 'Leg Press', value: 8 }], newId)).toThrow(/timed/);
    expect(() => edit({ op: 'set_rir', exercise: 'Squat', value: 12 })).toThrow(/RIR must be/);
    expect(() => edit({ op: 'set_rir', exercise: 'Squat', value: 3, max: 1 })).toThrow();
    expect(() => edit({ op: 'set_sets', exercise: 'Deadlift', value: 3 })).toThrow(/no exercise like "Deadlift"/);
    expect(() => edit({ op: 'set_sets', week: 9, exercise: 'Squat', value: 3 })).toThrow(/no week 9/);
  });
  it('asks for the full name when a name matches two exercises', () => {
    expect(() => edit({ op: 'set_sets', day: 2, exercise: 'row', value: 3 })).toThrow(/several exercises/);
    expect(() => edit({ op: 'set_sets', day: 2, exercise: 'Cable Row', value: 4 })).not.toThrow();
  });
  it('swaps an exercise, changing its identity but not its targets', () => {
    const { draft: out } = edit({ op: 'swap_exercise', week: 1, day: 1, exercise: 'Squat', text: 'Hack Squat' });
    const swapped = out.weeks[0]!.days[0]!.sections[0]!.exercises[1]!;
    expect(swapped).toMatchObject({ name: 'Hack Squat', logicalKey: 'hack-squat', demoUrl: null });
    expect(swapped.prescription.setCount).toEqual({ min: 3, max: 3 });
  });
  it('edits notes and names', () => {
    const { draft: out } = applyEdits(draft(), [
      { op: 'exercise_note', week: 1, day: 1, exercise: 'Squat', text: 'Pause at the bottom' }, { op: 'day_note', week: 1, day: 1, text: 'Warm up well' },
      { op: 'rename_day', week: 1, day: 2, text: 'Back' }, { op: 'rename_week', week: 2, text: 'Deload' },
    ], newId);
    expect(out.weeks[0]!.days[0]!.sections[0]!.exercises[1]!.notes).toBe('Pause at the bottom');
    expect(out.weeks[0]!.days[0]!.notes).toBe('Warm up well');
    expect(out.weeks[0]!.days[1]!.label).toBe('Back');
    expect(out.weeks[1]!.label).toBe('Deload');
  });
  it('adds and removes days and weeks with fresh ids and renumbering', () => {
    const added = applyEdits(draft(), [{ op: 'add_week' }], newId).draft;
    expect(added.weeks).toHaveLength(4);
    expect(added.weeks[3]).toMatchObject({ index: 4, label: 'Week 4' });
    const ids = added.weeks.flatMap((w) => [w.id, ...w.days.flatMap((d) => [d.id, ...d.sections.flatMap((s) => [s.id, ...s.exercises.flatMap((e) => [e.id, ...e.alternatives.map((a) => a.id)])])])]);
    expect(new Set(ids).size).toBe(ids.length);
    const removed = applyEdits(draft(), [{ op: 'remove_week', week: 1 }], newId).draft;
    expect(removed.weeks.map((w) => [w.index, w.label])).toEqual([[1, 'Week 1'], [2, 'Week 2']]);
    const day = applyEdits(draft(), [{ op: 'add_day', week: 1, text: 'Arms' }, { op: 'remove_day', week: 1, day: 1 }], newId).draft;
    expect(day.weeks[0]!.days.map((d) => d.label)).toEqual(['Pull', 'Arms']);
    expect(() => applyEdits({ weeks: [week(1)] }, [{ op: 'remove_week', week: 1 }], newId)).toThrow(/at least one week/);
  });
  it('reports which edit failed and bounds the list', () => {
    expect(() => applyEdits(draft(), [{ op: 'set_sets', exercise: 'Squat', value: 3 }, { op: 'set_sets', exercise: 'Nope', value: 3 }], newId)).toThrow(/^edit 2 \(set_sets\)/);
    expect(() => applyEdits(draft(), [], newId)).toThrow();
    expect(() => applyEdits(draft(), Array.from({ length: 21 }, () => ({ op: 'set_sets' as const, exercise: 'Squat', value: 3 })), newId)).toThrow();
  });
});
