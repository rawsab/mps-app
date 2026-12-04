/**
 * Turns a reference sheet (such as the template's "Additional Resources") into resource text the
 * client's Resources section draws as headings, text and tables (`parseResourceBody`), keeping the
 * sheet's layout instead of listing cells one per line (decision 0084 follow-up). Pure layout
 * rules, nothing about a sheet's content:
 *
 * - Areas side by side (a wide gap between used columns) are read one after the other.
 * - Within an area, rows with several cells form a table; single cells are text.
 * - A short title-case line on its own is a heading.
 * - A label sitting over a table's value columns names its column axis, so the table becomes a
 *   matrix ("Rows \ Columns").
 */
export type LayoutCell = { row: number; col: number; text: string };

/** Columns further apart than this start a new area. */
const AREA_GAP = 3;
/** Table rows may have one blank row between them. */
const ROW_GAP = 2;

const clean = (text: string) => text.trim().replace(/^(\d+)\.0$/, '$1').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');

function isHeading(text: string): boolean {
  if (text.length > 60 || /[?:.!]$/.test(text) || /^\d/.test(text)) return false;
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (words.length < 2) return false;
  return words.filter((w) => /^[A-Z]/.test(w)).length / words.length >= 0.6;
}

type Row = { row: number; cells: LayoutCell[] };

function table(rows: Row[], axis: string | null): string[] {
  // Neighbouring columns that are never both filled in one row share a table column.
  const columns = [...new Set(rows.flatMap((r) => r.cells.map((c) => c.col)))].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const col of columns) {
    const last = groups.at(-1);
    const clash = last && rows.some((r) => r.cells.some((c) => c.col === col) && r.cells.some((c) => last.includes(c.col)));
    if (last && !clash && col - last.at(-1)! <= 2) last.push(col);
    else groups.push([col]);
  }
  const grid = rows.map((r) => groups.map((g) => r.cells.filter((c) => g.includes(c.col)).map((c) => c.text).join(' ')));
  const [header, ...body] = grid;
  if (axis && header![0]) header![0] = `${header![0]} \\ ${axis}`;
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [line(header!), line(header!.map(() => '---')), ...body.map(line)];
}

function area(cells: LayoutCell[]): string[] {
  const rows: Row[] = [];
  for (const cell of [...cells].sort((a, b) => a.row - b.row || a.col - b.col)) {
    const last = rows.at(-1);
    if (last && last.row === cell.row) last.cells.push(cell);
    else rows.push({ row: cell.row, cells: [cell] });
  }
  const out: string[] = [];
  const block = (lines: string[]) => { if (out.length && out.at(-1) !== '') out.push(''); out.push(...lines); };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.cells.length > 1) {
      const run = [row];
      while (i + 1 < rows.length && rows[i + 1]!.cells.length > 1 && rows[i + 1]!.row - run.at(-1)!.row <= ROW_GAP) run.push(rows[++i]!);
      // A single label just above, over the value columns, names the column axis.
      const firstCol = Math.min(...run.flatMap((r) => r.cells.map((c) => c.col)));
      const before = rows[i - run.length];
      const axis = before && before.cells.length === 1 && run[0]!.row - before.row <= ROW_GAP && before.cells[0]!.col > firstCol ? before.cells[0]!.text : null;
      if (axis && out.at(-1) === `## ${axis}`) out.pop();
      else if (axis && out.at(-1) === axis) out.pop();
      block(table(run, axis));
      out.push('');
      continue;
    }
    const text = row.cells[0]!.text;
    if (isHeading(text)) block([`## ${text}`]);
    else out.push(text);
  }
  return out;
}

export function sheetToResourceText(cells: LayoutCell[]): string {
  const used = cells.map((c) => ({ ...c, text: clean(c.text) })).filter((c) => c.text);
  if (!used.length) return '';
  const columns = [...new Set(used.map((c) => c.col))].sort((a, b) => a - b);
  const areas: number[][] = [];
  for (const col of columns) {
    const last = areas.at(-1);
    if (last && col - last.at(-1)! <= AREA_GAP) last.push(col);
    else areas.push([col]);
  }
  return areas.map((cols) => area(used.filter((c) => cols.includes(c.col))).join('\n').trim())
    .filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n');
}
