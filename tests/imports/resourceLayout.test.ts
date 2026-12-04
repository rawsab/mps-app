import { describe, expect, it } from 'vitest';
import { sheetToResourceText, type LayoutCell } from '@/domain/imports/resourceLayout';
import { parseResourceBody } from '@/domain/programs/resourceText';

// Reference sheets keep their layout as resource text (decision 0084 follow-up). Made-up content.
const cell = (ref: string, text: string): LayoutCell => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return { row: Number(m[2]), col: m[1]!.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), text };
};

describe('reference sheets as resource text', () => {
  it('reads side-by-side areas one after the other, not row by row', () => {
    const text = sheetToResourceText([
      cell('B2', 'Warm Up Guide'), cell('L2', 'Cool Down Guide'),
      cell('B3', 'Walk for five minutes.'), cell('L3', 'Stretch each muscle you trained.'),
      cell('B4', 'Then do two light sets.'), cell('L4', 'Breathe slowly.'),
    ]);
    expect(text).toBe('## Warm Up Guide\nWalk for five minutes.\nThen do two light sets.\n\n## Cool Down Guide\nStretch each muscle you trained.\nBreathe slowly.');
  });

  it('makes rows with several cells a table, and a label over the values its column axis', () => {
    const text = sheetToResourceText([
      cell('L1', 'Energy'),
      cell('K3', 'Sleep'), cell('M3', '0.0'), cell('N3', '1.0'),
      cell('L5', '0.0'), cell('M5', 'Add 1 set'), cell('N5', 'Recovery'),
      cell('L7', '1.0'), cell('M7', 'Add 2 sets'), cell('N7', 'Drop a set'),
    ]);
    expect(parseResourceBody(text)).toEqual([{
      kind: 'matrix', rowAxis: 'Sleep', columnAxis: 'Energy', columns: ['0', '1'],
      rows: [{ label: '0', cells: ['Add 1 set', 'Recovery'] }, { label: '1', cells: ['Add 2 sets', 'Drop a set'] }],
    }]);
  });

  it('keeps plain tables, questions as text and pipes out of cells', () => {
    const blocks = parseResourceBody(sheetToResourceText([
      cell('B1', 'Effort Score Guide'), cell('B2', 'How hard was it?'),
      cell('B3', '0 to 3'), cell('D3', 'Add a set | maybe two'), cell('B4', '4 to 6'), cell('D4', 'Keep the sets'),
    ]));
    expect(blocks).toEqual([
      { kind: 'heading', text: 'Effort Score Guide' },
      { kind: 'text', text: 'How hard was it?' },
      { kind: 'table', header: ['0 to 3', 'Add a set / maybe two'], rows: [['4 to 6', 'Keep the sets']] },
    ]);
  });
});
