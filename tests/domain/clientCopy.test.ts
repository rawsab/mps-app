import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openArchive } from '@/domain/imports/archive';
import { cellText, readWorkbook } from '@/domain/imports/xlsx';
import { clientCopy, clientCopyFileName } from '@/domain/programs/clientCopy';
import { ProgramDraft } from '@/domain/programs/contract';
import { writeDocx } from '@/lib/docx';
import { writeStyledXlsx } from '@/lib/styledXlsx';

const logo = new Uint8Array(readFileSync('public/logo/mps-full-logo.png'));
const exercise = (id: string, name: string, extra: object = {}) => ({
  id, logicalKey: id, name, notes: '', alternatives: [], groupId: null, demoUrl: null, muscles: [],
  prescription: { setCount: { min: 3, max: 3 }, targets: [{ effort: { kind: 'reps', reps: { min: 8, max: 10 }, perSide: false }, load: null, rir: { min: 1, max: 2 }, rpe: null, annotations: [] }] },
  ...extra,
});
const draft = (service: 'personal_training' | 'mesocycle') => ProgramDraft.parse({
  schemaVersion: 1, service, title: 'Strength', programTheme: 'Size', coachNotes: 'Watch the knee', resources: [],
  sharedSections: [],
  weeks: [{ id: 'wk', index: 1, label: '', startDate: null, days: [
    { id: 'd1', label: 'Legs', scheduledDate: null, sections: [{ id: 's1', kind: 'main', title: 'Main', instructions: '', exercises: [exercise('e1', 'Squat', { notes: '=SUM(A1)' })] }] },
    { id: 'd2', label: '', scheduledDate: null, sections: [] },
  ] }],
});

describe('client copy (decision 0093)', () => {
  it('lays out a week with the day starts marked and an empty day as one cell', () => {
    const copy = clientCopy(draft('mesocycle'), 'Maya Chen');
    expect(copy.description).toBe('Size');
    expect(copy.subtitle).toBe('Maya Chen · Mesocycle · Size');
    expect(copy.tables[0]).toMatchObject({ heading: 'Week 1', dayStarts: [0, 1] });
    expect(copy.tables[0]!.rows[1]).toHaveLength(1);
    expect(copy.details[0]).toEqual({ label: 'Prepared for', value: 'Maya Chen' });
  });

  it('puts a day note in one cell below that day, and leaves days without notes alone', () => {
    const withNote = ProgramDraft.parse({ ...draft('personal_training'), weeks: [{ ...draft('personal_training').weeks[0]!, days: [
      { ...draft('personal_training').weeks[0]!.days[0]!, notes: ' Keep the dowel on your back. ' }, draft('personal_training').weeks[0]!.days[1]!] }] });
    const table = clientCopy(withNote, 'Maya Chen').tables[0]!;
    expect(table.noteRows).toEqual([1]);
    expect(table.rows[1]).toEqual(['Notes: Keep the dowel on your back.']);
    expect(table.dayStarts).toEqual([0, 2]);
    expect(clientCopy(draft('personal_training'), 'Maya Chen').tables[0]!.noteRows).toEqual([]);
    // Both writers accept a note row.
    expect(() => writeStyledXlsx(clientCopy(withNote, 'Maya Chen'), logo)).not.toThrow();
    expect(strFromU8(unzipSync(writeDocx(clientCopy(withNote, 'Maya Chen'), logo))['word/document.xml']!)).toContain('Keep the dowel on your back.');
  });

  it('writes a styled workbook the importer can read, with the logo, and keeps ranges and "=" as text', () => {
    const bytes = writeStyledXlsx(clientCopy(draft('mesocycle'), 'Maya Chen'), logo);
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['xl/media/logo.png', 'xl/drawings/drawing1.xml', 'xl/drawings/drawing2.xml']));
    const book = readWorkbook(openArchive(bytes, 'copy.xlsx'));
    expect(book.sheets.map((s) => s.name)).toEqual(['Program', 'Week 1']);
    const text = book.sheets[1]!.cells.map(cellText);
    expect(text).toEqual(expect.arrayContaining(['Strength', 'Squat', '1-2', '=SUM(A1)']));
    expect(book.sheets.flatMap((s) => s.cells).filter((c) => c.formula)).toHaveLength(0);
  });

  it('writes a Word document with the title, the exercise rows, the logo and the notice in the footer', () => {
    const copy = clientCopy(draft('personal_training'), 'Maya Chen');
    const files = unzipSync(writeDocx(copy, logo));
    const body = strFromU8(files['word/document.xml']!);
    expect(body).toContain('Strength');
    expect(body).toContain('Squat');
    expect(body).toContain('rIdLogo');
    expect(strFromU8(files['word/footer1.xml']!)).toContain('not to be copied');
    expect(files['word/media/logo.png']).toBeTruthy();
  });

  it('names the file as a client copy', () => {
    expect(clientCopyFileName('Maya Chen', { title: 'Strength', service: 'mesocycle' }, 'xlsx')).toBe('Maya Chen - Strength (client copy).xlsx');
  });
});
