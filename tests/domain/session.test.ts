import { describe, expect, it } from 'vitest';
import { applyCommands } from '@/domain/programs/commands';
import type { Exercise, ProgramDraft, SetTarget } from '@/domain/programs/contract';
import { cellText, gridRows, planEdits } from '@/domain/programs/grid';
import { compactEffortEdits, compactEffortText, compactLoadEdits, compactLoadText, sessionDays, sessionEffortColumns } from '@/domain/programs/session';

const target = (patch: Partial<SetTarget> = {}): SetTarget => ({ effort: { kind: 'reps', reps: { min: 10, max: 10 }, perSide: false }, load: null, rir: null, rpe: null, annotations: [], ...patch });
const exercise = (id: string, targets: SetTarget[] = [target()]): Exercise => ({
  id, logicalKey: id, name: id, groupId: null, alternatives: [], demoUrl: null, muscles: [], notes: '',
  prescription: { setCount: { min: targets.length || 3, max: targets.length || 3 }, targets },
});
const draft = (exercises: Exercise[]): ProgramDraft => ({
  schemaVersion: 1, service: 'personal_training', title: 'PT', coachNotes: '', resources: [], sharedSections: [],
  weeks: [{ id: 'w1', index: 1, label: '', startDate: null, useSections: false, days: [
    { id: 'd1', label: 'Push', scheduledDate: null, sections: [{ id: 's1', kind: 'main', title: '', instructions: '', exercises }] },
    { id: 'd2', label: '', scheduledDate: null, sections: [] },
  ] }],
});
const row = (doc: ProgramDraft, id = 'a') => gridRows(doc).find((r) => r.exerciseId === id)!;
/** Types `text` into the compact cell and returns the exercise's row afterwards. */
function typeLoad(doc: ProgramDraft, text: string) {
  const plan = planEdits(doc, compactLoadEdits(row(doc), text));
  if (plan.errors.length) return plan.errors[0]!.message;
  const result = applyCommands(doc, plan.commands);
  if (!result.ok) throw new Error('commands failed');
  return row(result.draft);
}

describe('Session view', () => {
  it('lists days with their week and focus', () => {
    expect(sessionDays(draft([]))).toEqual([
      { weekId: 'w1', dayId: 'd1', label: 'Week 1 · Day 1', focus: 'Push' },
      { weekId: 'w1', dayId: 'd2', label: 'Week 1 · Day 2', focus: '' },
    ]);
  });

  it('shows the RPE or RIR the day uses, else the service default', () => {
    const rows = (t: SetTarget) => gridRows(draft([exercise('a', [t])]));
    expect(sessionEffortColumns('personal_training', rows(target()))).toEqual(['rpe']);
    expect(sessionEffortColumns('mesocycle', rows(target()))).toEqual(['rir']);
    expect(sessionEffortColumns('personal_training', rows(target({ rir: { min: 2, max: 2 } })))).toEqual(['rir']);
  });

  it('reads and writes load in one cell, round-tripping what it shows', () => {
    const doc = draft([exercise('a')]);
    for (const [typed, shown] of [['135 lb', '135 lb'], ['bw', 'BW'], ['BW +10 kg', 'BW +10 kg'], ['red band', 'Band: red'], ['Band: light', 'Band: light'],
      ['pin 7-8', 'Pin 7-8'], ['assisted 40 lb', 'Assisted 40 lb'], ['none', '—'], ['', '']] as const) {
      const after = typeLoad(doc, typed);
      expect(typeof after === 'string' ? after : compactLoadText(after)).toBe(shown);
      if (typeof after !== 'string' && shown) expect(compactLoadText(typeLoad(doc, shown) as ReturnType<typeof row>)).toBe(shown);
    }
  });

  it('never guesses a unit: a bare number keeps the current unit, or none', () => {
    const none = typeLoad(draft([exercise('a')]), '140');
    expect(typeof none !== 'string' && [cellText(none, 'loadMode'), cellText(none, 'unit')]).toEqual(['Weight', '']);
    const kg = typeLoad(draft([exercise('a', [target({ load: { mode: 'external', value: { min: 50, max: 50 }, unit: 'kg' } })])]), '55');
    expect(typeof kg !== 'string' && compactLoadText(kg)).toBe('55 kg');
    const assisted = typeLoad(draft([exercise('a', [target({ load: { mode: 'assisted', value: { min: 40, max: 40 }, unit: 'lb' } })])]), '30');
    expect(typeof assisted !== 'string' && compactLoadText(assisted)).toBe('Assisted 30 lb');
  });

  it('keeps per-set loads and refuses a unit on a stack', () => {
    const perSet = typeLoad(draft([exercise('a', [target(), target(), target()])]), '135 / 145 / 155 lb');
    expect(typeof perSet !== 'string' && compactLoadText(perSet)).toBe('135 / 145 / 155 lb');
    expect(typeLoad(draft([exercise('a')]), 'pin 7 lb')).toMatch(/pin number/i);
  });

  it('puts per side on the reps', () => {
    const doc = draft([exercise('a')]);
    const plan = planEdits(doc, compactEffortEdits(row(doc), '12 per side'));
    const result = applyCommands(doc, plan.commands);
    expect(result.ok && compactEffortText(row(result.draft))).toBe('12 per side');
    expect(compactEffortEdits(row(doc), '10 / 8 / 6').map((e) => e.text)).toEqual(['10 / 8 / 6', '']);
  });
});

describe('Compact load paste', () => {
  it('pastes a copied compact Load cell back into mode, load and unit', async () => {
    const { planPaste } = await import('@/domain/programs/grid');
    const doc = draft([exercise('a'), exercise('b')]);
    const rows = gridRows(doc);
    const columns = [{ key: 'load', label: 'Load', editable: true }] as const;
    const plan = planPaste(doc, rows, 0, 0, [['135 lb'], ['Pin 7']], columns, (r, e) => (e.column === 'load' ? compactLoadEdits(r, e.text) : [e]));
    expect(plan.errors).toEqual([]);
    const result = applyCommands(doc, plan.commands);
    expect(result.ok && [compactLoadText(row(result.draft, 'a')), compactLoadText(row(result.draft, 'b'))]).toEqual(['135 lb', 'Pin 7']);
  });
});
