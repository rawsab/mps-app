import type { ProgramDraft } from './contract';
import { cellText, gridColumns, gridRows, type GridColumnKey, type GridRow } from './grid';
import { dayFocus, dayName, weekTitle } from './labels';
import { compactEffortText, compactLoadText } from './session';

/**
 * A program laid out as a finished document for the client (decision 0093), apart from the backup
 * (decision 0062), which stays plain so it can be read back. Prescriptions only. The styled writers
 * (`src/lib/styledXlsx.ts`, `src/lib/docx.ts`) turn this into a file and stay free of program rules.
 */
export type ClientCopyTable = {
  /** "Week 1", or "Every workout" for the shared sections. */
  heading: string;
  columns: string[];
  /** One entry per exercise row; a day with no exercises is a single cell with the day's name. */
  rows: string[][];
  /** Row indexes where a new day starts, so the writers can draw a rule between days. */
  dayStarts: number[];
  /** Row indexes of a day's note: one cell across the table, just below that day's exercises. */
  noteRows: number[];
};

export type ClientCopy = {
  service: 'personal_training' | 'mesocycle';
  title: string;
  /** Program theme for a mesocycle; empty for personal training. */
  description: string;
  /** "Maya Chen · Mesocycle · Size and base strength": the band's line under the title, on every page. */
  subtitle: string;
  details: { label: string; value: string }[];
  coachNotes: string;
  tables: ClientCopyTable[];
  resources: { title: string; url: string; body: string }[];
  notice: string;
};

/** Placeholder wording until the owner or Matt confirms it (decision 0093). */
export const CLIENT_COPY_NOTICE =
  'This program was written for you by Modern Physique Systems. It is for your own use and is not to be copied, shared or resold. '
  + 'It is general guidance, not medical advice. Stop and speak to your coach if something hurts or feels wrong.';

export function clientCopy(draft: ProgramDraft, clientName: string): ClientCopy {
  if (draft.service === 'nutrition') throw new Error('Nutritional programs have no client copy yet.');
  const compact = !!draft.compactLoad;
  const rows = gridRows(draft);
  const sections = rows.some((row) => row.useSections);
  const hidden: GridColumnKey[] = [...(sections ? [] : ['section' as const]), ...(compact ? ['perSide' as const, 'loadMode' as const, 'unit' as const] : [])];
  const columns = gridColumns(draft.service).filter((column) => !hidden.includes(column.key));
  const text = (row: GridRow, key: GridColumnKey) => key === 'section' && !row.useSections ? ''
    : compact && key === 'load' ? compactLoadText(row) : compact && key === 'effort' ? compactEffortText(row) : cellText(row, key);
  const exerciseRow = (row: GridRow, day: string) => columns.map((column) => column.key === 'day' ? day : text(row, column.key));
  const headers = columns.map((column) => column.key === 'day' ? 'Day' : column.key === 'order' ? '#' : column.label);

  const tables: ClientCopyTable[] = [];
  if (draft.sharedSections.length) {
    const shared = rows.filter((row) => row.weekId === null);
    tables.push({ heading: 'Every workout', columns: headers, rows: shared.map((row) => exerciseRow(row, row.dayLabel)), dayStarts: shared.length ? [0] : [], noteRows: [] });
  }
  draft.weeks.forEach((week, w) => {
    const body: string[][] = [];
    const dayStarts: number[] = [];
    const noteRows: number[] = [];
    week.days.forEach((day, d) => {
      const focus = dayFocus(day);
      const label = `${dayName(d)}${focus ? ` · ${focus}` : ''}`;
      const dayRows = rows.filter((row) => row.dayId === day.id);
      dayStarts.push(body.length);
      if (dayRows.length) body.push(...dayRows.map((row) => exerciseRow(row, label)));
      else body.push([label]);
      const note = (day.notes ?? '').trim();
      if (note) {
        noteRows.push(body.length);
        body.push([`Notes: ${note}`]);
      }
    });
    tables.push({ heading: weekTitle(draft, week, w), columns: headers, rows: body, dayStarts, noteRows });
  });

  const mesocycle = draft.service === 'mesocycle';
  const title = draft.title.trim() || (mesocycle ? 'Training program' : 'Personal training program');
  const theme = mesocycle ? (draft.programTheme ?? '').trim() : '';
  const type = mesocycle ? 'Mesocycle' : 'Personal training';
  return {
    service: draft.service,
    title,
    description: theme,
    subtitle: [clientName.trim(), type, theme].filter(Boolean).join(' · '),
    details: [
      ...(clientName.trim() ? [{ label: 'Prepared for', value: clientName.trim() }] : []),
      { label: mesocycle ? 'Program style' : 'Program title', value: title },
      { label: 'Service', value: type },
      ...(theme ? [{ label: 'Program theme', value: theme }] : []),
      { label: 'Length', value: `${draft.weeks.length} ${draft.weeks.length === 1 ? 'week' : 'weeks'}` },
    ],
    coachNotes: draft.coachNotes.trim(),
    tables,
    resources: draft.resources.map((r) => ({ title: r.title, url: r.url ?? '', body: r.body })),
    notice: CLIENT_COPY_NOTICE,
  };
}

/** "Maya Chen - Strength block (client copy).xlsx" */
export function clientCopyFileName(clientName: string, draft: Pick<ProgramDraft, 'title' | 'service'>, extension: 'xlsx' | 'docx'): string {
  const title = draft.title.trim() || (draft.service === 'mesocycle' ? 'Untitled program style' : 'Untitled program');
  const name = [clientName.trim(), title].filter(Boolean).join(' - ');
  return `${name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)} (client copy).${extension}`;
}
