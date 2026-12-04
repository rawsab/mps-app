import { describe, expect, it } from 'vitest';
import { summarize } from '@/domain/imports/contract';
import { importFile } from '@/domain/imports/importFile';
import { buildDocx, buildXlsx, fileProperties, mesocycleDay } from './fixtures/build';

// Decision 0083 (import Phase A): the templates only vary in how many rows, days and weeks they hold.
const rows = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({
  name: `${prefix} ${i + 1}`, rir: '1-2', sets: [[100, 10]] as [string | number, string | number][],
}));

describe('varying template sizes', () => {
  it('reads two week sheets with different day and exercise counts', async () => {
    const week1 = {
      B2: 'PROGRAM STYLE:  Hypertrophy', B3: 'PROGRAM THEME:  Size and shape', B5: 'Week 1',
      ...mesocycleDay({ originRow: 7, title: 'Day 1 Push', rows: rows(2, 'Press') }),
      ...mesocycleDay({ originRow: 14, title: 'Day 2 Pull', rows: rows(5, 'Row') }),
      ...mesocycleDay({ originRow: 24, title: 'Day 3 Legs', rows: rows(1, 'Squat') }),
    };
    const week2 = {
      B5: 'Week 2',
      ...mesocycleDay({ originRow: 7, title: 'Day 1 Upper', rows: rows(6, 'Upper') }),
      ...mesocycleDay({ originRow: 18, title: 'Day 2 Lower', rows: rows(3, 'Lower') }),
    };
    const r = await importFile(buildXlsx([{ name: 'Week 1', cells: week1 }, { name: 'Week 2', cells: week2 }]), 'block.xlsx');
    expect(r.program!.weeks.map((w) => w.days.map((d) => d.sections[0]!.exercises.length))).toEqual([[2, 5, 1], [6, 3]]);
    expect(summarize(r)).toMatchObject({ weeks: 2, days: 5, exercises: 17 });
    expect(r.program!.programTheme).toBe('Size and shape');
    expect(r.program!.coachNotes).toBe('');
  });

  it('reads personal training days of different lengths and shared warm-ups', async () => {
    const day = (title: string, n: number) => ({ table: [[title, 'Sets', 'Reps', 'Weight', 'RPE'], ...Array.from({ length: n }, (_, i) => [`${title} move ${i + 1}`, '3', '10', '20 lb', '7'])] });
    const doc = buildDocx([day('Warm-up', 2), day('Day 1 Legs', 4), day('Day 2 Arms', 1), day('Day 3 Full body', 7)]);
    const r = await importFile(doc, 'session.docx');
    expect(r.program!.sharedSections.map((s) => s.exercises.length)).toEqual([2]);
    expect(r.program!.weeks[0]!.days.map((d) => d.sections[0]!.exercises.length)).toEqual([4, 1, 7]);
    expect(r.issues.filter((i) => i.severity === 'blocking')).toEqual([]);
  });
});

describe('file properties', () => {
  it('reads title, author, editor, date and application as excluded metadata', async () => {
    const props = fileProperties({ title: 'Maya block 3', creator: 'Matt', lastModifiedBy: 'Priya', modified: '2026-10-02T14:00:00Z', application: 'Microsoft Excel' });
    const cells = { B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1', rows: rows(1, 'Press') }) };
    const r = await importFile(buildXlsx([{ name: 'Week 1', cells }], { extraParts: props }), 'x.xlsx');
    expect(r.document).toEqual({ title: 'Maya block 3', subject: null, creator: 'Matt', lastModifiedBy: 'Priya', created: null, modified: '2026-10-02T14:00:00Z', application: 'Microsoft Excel' });
    const item = r.sourceItems.find((i) => i.id === 'docProps/core.xml#dc:title')!;
    expect(item.location).toEqual({ kind: 'file_property', part: 'docProps/core.xml', name: 'dc:title' });
    expect(item.disposition).toMatchObject({ status: 'excluded' });
  });

  it('reads Word files too, and files without properties', async () => {
    const table = { table: [['Day 1', 'Sets', 'Reps'], ['Squat', '3', '8']] };
    const withProps = await importFile(buildDocx([table], undefined, fileProperties({ title: 'Session 4' })), 's.docx');
    expect(withProps.document?.title).toBe('Session 4');
    const without = await importFile(buildDocx([table]), 's.docx');
    expect(without.document).toMatchObject({ title: null, creator: null });
  });

  it('points exercise issues at the field to fix', async () => {
    const doc = buildDocx([{ table: [['Day 1', 'Sets', 'Reps', 'Weight'], ['Squat', 'three', '8', '40']] }]);
    const r = await importFile(doc, 's.docx');
    const squat = r.program!.weeks[0]!.days[0]!.sections[0]!.exercises[0]!;
    expect(r.issues.find((i) => i.code === 'RANGE_UNRECOGNIZED')!.target).toEqual({ exerciseId: squat.id, column: 'sets' });
    expect(r.issues.find((i) => i.code === 'LOAD_UNIT_UNKNOWN')).toBeDefined();
  });
});

describe('reference sheets (decision 0084)', () => {
  const training = { B5: 'Week 1', ...mesocycleDay({ originRow: 7, title: 'Day 1', rows: rows(1, 'Press') }) };

  it('skips the feedback guide clients already see, and says so', async () => {
    const guide = { B2: 'Stimulus Estimation Assessment Tool', B3: 'How hard was it?', L2: 'Set Progression Assessment Tool', L3: 'Soreness Score', M3: 'Performance Score' };
    const r = await importFile(buildXlsx([{ name: 'Week 1', cells: training }, { name: 'Additional Resources', cells: guide }]), 'g.xlsx');
    expect(r.program!.resources).toEqual([]);
    expect(r.issues.find((i) => i.code === 'DUPLICATE_RESOURCE')!.severity).toBe('info');
    expect(r.sourceItems.filter((i) => i.location.kind === 'cell' && i.location.sheet === 'Additional Resources').every((i) => i.disposition.status === 'excluded')).toBe(true);
  });

  it('still adds any other reference sheet', async () => {
    const tips = { B2: 'Gym Etiquette Tips', B3: 'Wipe the bench after use.' };
    const r = await importFile(buildXlsx([{ name: 'Week 1', cells: training }, { name: 'Tips', cells: tips }]), 't.xlsx');
    expect(r.program!.resources).toEqual([{ id: 'r1', title: 'Tips', body: '## Gym Etiquette Tips\nWipe the bench after use.', url: null }]);
  });
});
