import { useMemo } from 'react';
import { SpreadsheetViewport } from '@/components/SpreadsheetViewport';
import { cellText, gridColumns, gridSheets, type GridColumnKey, type GridRow } from '@/domain/programs/grid';
import { compactEffortText, compactLoadText } from '@/domain/programs/session';
import type { ProgramDraft, ServiceKind } from '@/domain/programs/contract';
import { GRID_COLUMN_WIDTHS, gridRowSpans } from '@/features/programs/gridTableLayout';
import { supersetMarks } from '@/domain/programs/supersets';
import { SupersetMarker } from '@/features/programs/SupersetMarker';

/**
 * Read-only spreadsheet of the published program for clients who want to inspect a whole week at once.
 * It reuses the coach grid's columns and cell text, so both read the same targets (FR-06), but has no editing.
 */
export function ProgramSpreadsheet({ program, service, weekId }: { program: ProgramDraft; service: ServiceKind; weekId: string }) {
  const sheets = gridSheets(program).filter((sheet) => sheet.weekId === null || sheet.weekId === weekId);
  // The Section column shows when any day of the week uses sections (decision 0078).
  const useSections = program.weeks.find((week) => week.id === weekId)?.days.some((day) => day.useSections) ?? true;
  return (
    <div className="grid min-w-0 gap-8">
      {sheets.map((sheet) => (
        <section key={sheet.weekId ?? 'shared'} aria-labelledby={`sheet-${sheet.weekId ?? 'shared'}`} className="grid min-w-0 gap-3">
          <h2 id={`sheet-${sheet.weekId ?? 'shared'}`} className="text-base font-semibold">{sheet.label}</h2>
          {sheet.rows.length
            ? <SheetTable rows={sheet.rows} label={sheet.label} service={service} useSections={sheet.weekId === null || useSections} compact={!!program.compactLoad} />
            : <p className="text-sm text-muted">No exercises this week.</p>}
        </section>
      ))}
    </div>
  );
}

function SheetTable({ rows, label, service, useSections, compact }: { rows: GridRow[]; label: string; service: ServiceKind; useSections: boolean; compact: boolean }) {
  // The coach can publish the program with Compact load for the client (decision 0079).
  const columns = gridColumns(service).filter((column) => (useSections || column.key !== 'section')
    && !(compact && (column.key === 'perSide' || column.key === 'loadMode' || column.key === 'unit')));
  const text = (row: GridRow, key: GridColumnKey) => key === 'section' && !row.useSections ? ''
    : compact && key === 'load' ? compactLoadText(row) : compact && key === 'effort' ? compactEffortText(row) : cellText(row, key);
  const spans = useMemo(() => gridRowSpans(rows), [rows]);
  const marks = useMemo(() => supersetMarks(rows), [rows]);
  return (
    <div className="min-w-0 overflow-hidden rounded-card border border-line bg-surface">
      <SpreadsheetViewport>
        <table className="w-full border-separate border-spacing-0 text-base">
          <caption className="sr-only">{label} targets</caption>
          <thead className="sticky top-0 z-10 bg-surface-raised"><tr>
            {columns.map((column) => <th key={column.key} scope="col" className={`${GRID_COLUMN_WIDTHS[column.key]} border-b border-r border-line px-3 py-2 text-left text-sm font-medium text-muted last:border-r-0`}>{column.label}</th>)}
          </tr></thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={row.exerciseId}>
                {columns.map((column) => {
                  // Day and Section cells merge down their rows, as in the coach grid.
                  const span = column.key === 'day' ? spans[r]!.day : column.key === 'section' ? spans[r]!.section : { start: r, length: 1 };
                  if (span.start !== r) return null;
                  const Cell = column.key === 'day' || column.key === 'name' ? 'th' : 'td';
                  return (
                    <Cell key={column.key} scope={Cell === 'th' ? (column.key === 'day' ? 'rowgroup' : 'row') : undefined} rowSpan={span.length}
                      className={`${GRID_COLUMN_WIDTHS[column.key]} ${column.key === 'order' ? 'whitespace-nowrap' : 'whitespace-pre-wrap break-words'} border-b border-r border-line px-3 py-3 text-left align-top font-normal last:border-r-0 ${column.key === 'name' ? 'font-medium' : ''} ${column.key === 'order' ? 'relative text-muted tabular-nums' : ''}`}>
                      {column.key === 'day' && row.dayId
                        ? <><span className="block font-medium">{row.dayLabel}</span>{row.focus ? <span className="block text-muted">{row.focus}</span> : null}</>
                        : text(row, column.key)}
                      {column.key === 'order' && marks[r] ? <SupersetMarker mark={marks[r]} /> : null}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </SpreadsheetViewport>
    </div>
  );
}
