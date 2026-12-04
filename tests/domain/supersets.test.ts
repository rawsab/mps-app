import { describe, expect, it } from 'vitest';
import { applyCommands } from '@/domain/programs/commands';
import type { Exercise, ProgramDraft, Section } from '@/domain/programs/contract';
import { gridRows } from '@/domain/programs/grid';
import { planSuperset, supersetMarks } from '@/domain/programs/supersets';

const exercise = (id: string, groupId: string | null = null): Exercise => ({
  id, logicalKey: id, name: id, groupId, alternatives: [], demoUrl: null, muscles: [], notes: '',
  prescription: { setCount: { min: 3, max: 3 }, targets: [] },
});
const section = (id: string, exercises: Exercise[]): Section => ({ id, kind: 'main', title: id, instructions: '', exercises });
const draft = (...sections: Section[]): ProgramDraft => ({
  schemaVersion: 1, service: 'personal_training', title: 'PT', coachNotes: '', resources: [], sharedSections: [],
  weeks: [{ id: 'w1', index: 1, label: '', startDate: null, days: [{ id: 'd1', label: '', scheduledDate: null, useSections: true, sections }] }],
});
let sequence = 0;
const id = () => `g${++sequence}`;
const groups = (doc: ProgramDraft) => doc.weeks[0]!.days[0]!.sections.map((s) => s.exercises.map((e) => e.groupId));
const apply = (doc: ProgramDraft, plan: ReturnType<typeof planSuperset>) => {
  const result = applyCommands(doc, plan.commands);
  if (!result.ok) throw new Error('commands failed');
  return result.draft;
};

describe('supersets in the spreadsheet', () => {
  it('labels consecutive members A1, A2, B1 per section and ignores a lone group id', () => {
    const doc = draft(
      section('s1', [exercise('A', 'x'), exercise('B', 'x'), exercise('C'), exercise('D', 'y'), exercise('E', 'y'), exercise('F', 'z')]),
      section('s2', [exercise('G', 'w'), exercise('H', 'w')]),
    );
    expect(supersetMarks(gridRows(doc)).map((mark) => mark && `${mark.label}${mark.first ? '^' : ''}${mark.last ? '$' : ''}`))
      .toEqual(['A1^', 'A2$', null, 'B1^', 'B2$', null, 'A1^', 'A2$']);
  });

  it('never joins exercises across sections, even with the same group id', () => {
    const doc = draft(section('s1', [exercise('A', 'x')]), section('s2', [exercise('B', 'x')]));
    expect(supersetMarks(gridRows(doc))).toEqual([null, null]);
  });

  it('joins the exercise above, bringing along a superset the row starts', () => {
    const doc = draft(section('s1', [exercise('A'), exercise('B', 'y'), exercise('C', 'y')]));
    expect(groups(apply(doc, planSuperset(doc, 'B', true, () => 'n')))).toEqual([['n', 'n', 'n']]);
  });

  it('extends an existing superset above', () => {
    const doc = draft(section('s1', [exercise('A', 'x'), exercise('B', 'x'), exercise('C')]));
    expect(groups(apply(doc, planSuperset(doc, 'C', true, id)))).toEqual([['x', 'x', 'x']]);
  });

  it('refuses to join the first exercise of a section', () => {
    const doc = draft(section('s1', [exercise('A')]));
    expect(planSuperset(doc, 'A', true, id)).toEqual({ commands: [], error: expect.stringContaining('first exercise') });
  });

  it('leaving splits the superset and clears parts left with one exercise', () => {
    const doc = draft(section('s1', [exercise('A', 'x'), exercise('B', 'x'), exercise('C', 'x'), exercise('D', 'x')]));
    const [after] = groups(apply(doc, planSuperset(doc, 'B', false, () => 'n')));
    expect(after).toEqual([null, null, 'n', 'n']);
    const [end] = groups(apply(doc, planSuperset(doc, 'C', false, () => 'n')));
    expect(end).toEqual(['x', 'x', null, null]);
  });

  it('leaving a two-exercise superset clears both', () => {
    const doc = draft(section('s1', [exercise('A', 'x'), exercise('B', 'x')]));
    expect(groups(apply(doc, planSuperset(doc, 'A', false, id)))).toEqual([[null, null]]);
  });
});
