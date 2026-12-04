import { describe, expect, it } from 'vitest';
import { buildExcerpts, columnLetter } from '@/domain/imports/excerpt';
import { importFile } from '@/domain/imports/importFile';
import { buildDocx, buildXlsx, mesocycleDay } from './fixtures/build';

// Decision 0083: Review shows an issue's cells where they sit in the file.
describe('source excerpts', () => {
  it('names columns as a spreadsheet does', () => {
    expect([1, 2, 26, 27, 52].map(columnLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AZ']);
  });

  it('shows the cells around a spreadsheet issue with the issue cells marked', async () => {
    const rows = [{ name: 'Leg Press or', rir: 2, sets: [[450, 12]] as [string | number, string | number][] }, { name: 'Smith Squat', rir: 2, sets: [[250, 10]] as [string | number, string | number][] }];
    const r = await importFile(buildXlsx([{ name: 'Week 1', cells: mesocycleDay({ originRow: 3, title: 'Day 1', rows }) }]), 'alt.xlsx');
    const issue = r.issues.find((i) => i.code === 'EXERCISE_ALTERNATIVE')!;
    const [excerpt] = buildExcerpts(r.sourceItems, issue.sourceItemIds);
    expect(excerpt).toMatchObject({ kind: 'sheet', sheet: 'Week 1', columns: [1, 2, 3, 4, 5, 6] });
    if (excerpt?.kind !== 'sheet') throw new Error('expected a sheet');
    expect(excerpt.rows.map((r) => r.row)).toEqual([4, 5, 6, 7]);
    const row5 = excerpt.rows.find((r) => r.row === 5)!.cells;
    expect(row5.map((c) => c.text)).toEqual(['', 'Leg Press or', '2', '450', '12', '']);
    expect(row5.map((c) => c.highlighted)).toEqual([false, true, false, false, false, false]);
    // The day's later Weight and Reps columns lie past the window.
    expect(excerpt.moreRight).toBe(true);
  });

  it('shows Word table rows with their neighbours', async () => {
    const r = await importFile(buildDocx([{ table: [['Day 1', 'Sets', 'Reps'], ['Squat', 'three', '8'], ['Row', '3', '10']] }]), 's.docx');
    const issue = r.issues.find((i) => i.code === 'RANGE_UNRECOGNIZED')!;
    const [excerpt] = buildExcerpts(r.sourceItems, issue.sourceItemIds);
    if (excerpt?.kind !== 'table') throw new Error('expected a table');
    expect(excerpt.rows.map((r) => r.cells.map((c) => c.text))).toEqual([['Day 1', 'Sets', 'Reps'], ['Squat', 'three', '8'], ['Row', '3', '10']]);
    expect(excerpt.rows[1]!.cells.map((c) => c.highlighted)).toEqual([false, true, false]);
  });
});
