import { describe, expect, it } from 'vitest';
import { applyCommands, applyReversibleCommands } from '@/domain/programs/commands';
import { dayView } from '@/domain/programs/clientView';
import { ProgramDraft, type Exercise, type Section } from '@/domain/programs/contract';
import { cellText, gridRows, planAddGridStructure, planRenameGridSection } from '@/domain/programs/grid';
import { gridRowSpans } from '@/features/programs/gridTableLayout';

// Decision 0078: "Use sections" belongs to each day, not the week (FR-05).
const exercise = (id: string): Exercise => ({
  id, logicalKey: id, name: id, alternatives: [], groupId: null, demoUrl: null, muscles: [], notes: '',
  prescription: { setCount: { min: 3, max: 3 }, targets: [] },
});
const section = (id: string, exercises: Exercise[]): Section => ({ id, kind: 'main', title: `Title ${id}`, instructions: '', exercises });
const parse = (week: Record<string, unknown>) => ProgramDraft.parse({
  schemaVersion: 1, service: 'personal_training', title: 'Plan', coachNotes: '', resources: [], sharedSections: [],
  weeks: [{ id: 'w1', index: 1, label: '', startDate: null, ...week }],
});
const twoDays = () => parse({ days: [
  { id: 'd1', label: '', scheduledDate: null, useSections: true, sections: [section('s1', [exercise('a')]), section('s2', [exercise('b')])] },
  { id: 'd2', label: '', scheduledDate: null, useSections: false, sections: [section('s3', [exercise('c')]), section('s4', [exercise('d')])] },
] });

describe('sections per day (decision 0078)', () => {
  it('gives days saved before the change their week setting and drops the week key', () => {
    const doc = parse({ useSections: true, days: [
      { id: 'd1', label: '', scheduledDate: null, sections: [] },
      { id: 'd2', label: '', scheduledDate: null, useSections: false, sections: [] },
    ] });
    expect(doc.weeks[0]!.days.map((day) => day.useSections)).toEqual([true, false]);
    expect('useSections' in doc.weeks[0]!).toBe(false);
    expect(parse({ days: [{ id: 'd1', label: '', scheduledDate: null, sections: [] }] }).weeks[0]!.days[0]!.useSections).toBeUndefined();
  });

  it('shows titled blocks only on days that use sections', () => {
    const doc = twoDays();
    const [first, second] = doc.weeks[0]!.days;
    expect(dayView(doc, doc.weeks[0]!, first!).blocks.map((b) => b.title)).toEqual(['Title s1', 'Title s2']);
    expect(dayView(doc, doc.weeks[0]!, second!).blocks.map((b) => b.title)).toEqual([null]);
  });

  it('leaves the Section cell blank and merged across a day without sections', () => {
    const rows = gridRows(twoDays());
    expect(rows.map((row) => row.useSections)).toEqual([true, true, false, false]);
    expect(cellText(rows[2]!, 'section')).toBe('Title s3');
    const spans = gridRowSpans(rows);
    expect(spans.map((span) => span.section)).toEqual([
      { start: 0, length: 1 }, { start: 1, length: 1 }, { start: 2, length: 2 }, { start: 2, length: 2 },
    ]);
  });

  it('refuses to rename a hidden section', () => {
    const plan = planRenameGridSection(twoDays(), 'c', 'Strength');
    expect(plan.commands).toEqual([]);
    expect(plan.errors[0]?.message).toBe('Turn on sections for this day first');
  });

  it('turns sections on for a day when a section is added to it, with exact undo', () => {
    const doc = twoDays();
    const plan = planAddGridStructure(doc, { kind: 'section', dayId: 'd2', sectionKind: 'main', label: 'Finisher' });
    const result = applyReversibleCommands(doc, plan.commands);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.draft.weeks[0]!.days[1]!.useSections).toBe(true);
    const undone = applyCommands(result.draft, result.entry.undo);
    expect(undone.ok && undone.draft).toEqual(doc);
    const onDay = planAddGridStructure(doc, { kind: 'section', dayId: 'd1', sectionKind: 'main', label: 'Finisher' });
    expect(onDay.commands.some((command) => command.type === 'updateDay')).toBe(false);
  });
});
