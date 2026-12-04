import type { SourceItem } from './contract';

/**
 * A small window of the file around an issue's items, so Review can show them as they sit in the
 * sheet or table, with their neighbours (decision 0083). Pure, so it can be tested.
 */
export type ExcerptCell = { text: string; highlighted: boolean; formula: boolean };
export type Excerpt =
  | { kind: 'sheet'; sheet: string; columns: number[]; rows: { row: number; cells: ExcerptCell[] }[]; more: number; moreRight: boolean }
  | { kind: 'table'; table: number; columns: number; rows: { row: number; cells: ExcerptCell[] }[]; more: number }
  | { kind: 'text'; label: string; text: string; highlighted: true };

const MAX_ROWS = 8;
const MAX_COLUMNS = 7;

/** 1 → A, 27 → AA. */
export function columnLetter(col: number): string {
  let s = '';
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const textOf = (item: SourceItem | undefined) => (item ? item.displayText ?? item.raw.value ?? '' : '');

export function buildExcerpts(all: SourceItem[], ids: string[]): Excerpt[] {
  const wanted = new Set(ids);
  const chosen = all.filter((i) => wanted.has(i.id));
  const excerpts: Excerpt[] = [];

  // Spreadsheet cells, one excerpt per sheet.
  const sheets = new Map<string, { row: number; col: number }[]>();
  for (const item of chosen) if (item.location.kind === 'cell') sheets.set(item.location.sheet, [...(sheets.get(item.location.sheet) ?? []), item.location]);
  for (const [sheet, points] of sheets) {
    const cells = new Map<string, SourceItem>();
    for (const i of all) if (i.location.kind === 'cell' && i.location.sheet === sheet) cells.set(`${i.location.row}:${i.location.col}`, i);
    const rows = points.map((p) => p.row);
    const cols = points.map((p) => p.col);
    const firstRow = Math.max(1, Math.min(...rows) - 1);
    const lastRow = Math.max(...rows) + 1;
    const firstCol = Math.max(1, Math.min(...cols) - 1);
    const lastCol = Math.min(Math.max(...cols) + 4, firstCol + MAX_COLUMNS - 1);
    const shownLast = Math.min(lastRow, firstRow + MAX_ROWS - 1);
    const columns = Array.from({ length: lastCol - firstCol + 1 }, (_, k) => firstCol + k);
    // The sheet carries on to the right when any cell lies past the window.
    const moreRight = [...cells.values()].some((i) => i.location.kind === 'cell' && i.location.col > lastCol);
    excerpts.push({
      kind: 'sheet', sheet, columns, more: lastRow - shownLast, moreRight,
      rows: Array.from({ length: shownLast - firstRow + 1 }, (_, k) => firstRow + k).map((row) => ({
        row,
        cells: columns.map((col) => {
          const item = cells.get(`${row}:${col}`);
          return { text: textOf(item), highlighted: !!item && wanted.has(item.id), formula: !!item?.raw.formula };
        }),
      })),
    });
  }

  // Word table cells, one excerpt per table.
  const tables = new Map<number, { row: number; cell: number }[]>();
  for (const item of chosen) if (item.location.kind === 'docx_table_cell') tables.set(item.location.table, [...(tables.get(item.location.table) ?? []), item.location]);
  for (const [table, points] of tables) {
    const cells = new Map<string, SourceItem>();
    let width = 0;
    for (const i of all) {
      if (i.location.kind !== 'docx_table_cell' || i.location.table !== table) continue;
      cells.set(`${i.location.row}:${i.location.cell}`, i);
      width = Math.max(width, i.location.cell + 1);
    }
    const rows = points.map((p) => p.row);
    const firstRow = Math.max(0, Math.min(...rows) - 1);
    const lastRow = Math.max(...rows) + 1;
    const shownLast = Math.min(lastRow, firstRow + MAX_ROWS - 1);
    const realLast = Math.min(shownLast, Math.max(...[...cells.keys()].map((k) => Number(k.split(':')[0]))));
    excerpts.push({
      kind: 'table', table, columns: Math.min(width, MAX_COLUMNS), more: Math.max(0, Math.max(...rows) - shownLast),
      rows: Array.from({ length: realLast - firstRow + 1 }, (_, k) => firstRow + k).map((row) => ({
        row,
        cells: Array.from({ length: Math.min(width, MAX_COLUMNS) }, (_, cell) => {
          const item = cells.get(`${row}:${cell}`);
          return { text: textOf(item), highlighted: !!item && wanted.has(item.id), formula: false };
        }),
      })),
    });
  }

  // Paragraphs, headers and file properties read as text.
  for (const item of chosen) {
    const loc = item.location;
    if (loc.kind === 'docx_paragraph') excerpts.push({ kind: 'text', label: `Paragraph ${loc.paragraph + 1}`, text: textOf(item), highlighted: true });
    if (loc.kind === 'docx_header_footer') excerpts.push({ kind: 'text', label: 'Header or footer', text: textOf(item), highlighted: true });
    if (loc.kind === 'file_property') excerpts.push({ kind: 'text', label: 'File property', text: textOf(item), highlighted: true });
  }
  return excerpts;
}
