import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { EditableText } from '@/components/EditableText';
import { IconButton } from '@/components/controls';
import { ArrowDownIcon, ChevronLeftIcon, ChevronRightIcon, LinkIcon, PencilIcon, TrashIcon, UnlinkIcon } from '@/components/icons';
import { PopupMenu } from '@/components/PopupMenu';
import { Button, Panel } from '@/components/ui';
import { newExercise, newSection, type DraftCommand } from '@/domain/programs/commands';
import type { Section } from '@/domain/programs/contract';
import { cellText, gridRows, planEdits, type CellEdit, type GridColumnKey, type GridRow } from '@/domain/programs/grid';
import {
  compactEffortEdits, compactEffortText, compactLoadEdits, compactLoadText, sessionColumnLabel, sessionDays, sessionEffortColumns,
} from '@/domain/programs/session';
import { planSuperset, supersetMarks, type SupersetMark } from '@/domain/programs/supersets';
import { cellKey } from './fields';
import { SupersetMarker } from './SupersetMarker';
import { useEditor } from './useDraftEditor';

/**
 * Session view (decision 0072): one day, top to bottom, sized for a window beside a video call.
 * Columns are #, Exercise, Sets, Reps / time, Load and the RPE or RIR the day uses. Load mode,
 * value and unit share one cell; notes sit under the exercise. Edits go through the Spreadsheet's
 * cell model, so checks, undo and saving are shared with the other views.
 */
export function SessionView({ readOnly = false, header }: { readOnly?: boolean; header?: ReactNode }) {
  const editor = useEditor();
  const [params, setParams] = useSearchParams();
  const days = sessionDays(editor.draft);
  const index = Math.max(0, days.findIndex((day) => day.dayId === params.get('day')));
  const day = days[index];
  const goTo = (next: number) => {
    const target = days[next];
    if (!target) return;
    setParams((previous) => { const p = new URLSearchParams(previous); p.set('day', target.dayId); return p; }, { replace: true });
  };

  if (!day) return <p className="text-sm text-muted">Add a week and a day to see them here.</p>;
  const week = editor.draft.weeks.find((w) => w.id === day.weekId)!;
  const workout = week.days.find((d) => d.id === day.dayId)!;
  const rows = gridRows(editor.draft);
  const dayRows = rows.filter((row) => row.dayId === day.dayId);
  const sharedRows = rows.filter((row) => row.weekId === null);
  const effortColumns = sessionEffortColumns(editor.draft.service, [...sharedRows, ...dayRows]);

  return (
    <div className="grid min-w-0 gap-4" onKeyDown={(event) => {
      // [ and ] step through days, unless the key is being typed into a field.
      if ((event.target as HTMLElement).closest('input, textarea, select')) return;
      if (event.key === '[') { event.preventDefault(); goTo(index - 1); }
      if (event.key === ']') { event.preventDefault(); goTo(index + 1); }
    }}>
      <Panel padding="sm" className="flex items-center gap-1">
        <div className="relative top-1 min-w-0 flex-1">
          <label className="sr-only" htmlFor="session-day">Day</label>
          <select id="session-day" value={day.dayId} onChange={(event) => goTo(days.findIndex((d) => d.dayId === event.target.value))}
            className="min-h-9 max-w-full cursor-pointer truncate rounded-full bg-text/[0.06] pl-3 text-base font-semibold text-text transition-colors hover:bg-text/10 focus:outline-2 focus:outline-gold">
            {days.map((d) => <option key={d.dayId} value={d.dayId} className="bg-surface text-base font-normal">{d.label}{d.focus ? ` · ${d.focus}` : ''}</option>)}
          </select>
          <div className="pl-2.5 text-sm text-muted">
            <EditableText value={day.focus || 'Add focus'} initial={day.focus} label="day focus" disabled={readOnly}
              onSave={(label) => editor.dispatch([{ type: 'updateDay', id: day.dayId, patch: { label: label.trim() } }])} />
          </div>
        </div>
        <IconButton label="Previous day" title="Previous day ([)" disabled={index === 0} onClick={() => goTo(index - 1)}><ChevronLeftIcon /></IconButton>
        <IconButton label="Next day" title="Next day (])" disabled={index === days.length - 1} onClick={() => goTo(index + 1)}><ChevronRightIcon /></IconButton>
        {header}
      </Panel>

      {editor.draft.sharedSections.some((section) => section.exercises.length) ? (
        <SessionBlock title="Every workout" sections={editor.draft.sharedSections} rows={sharedRows} showSections effortColumns={effortColumns} readOnly={readOnly} />
      ) : null}
      {workout.sections.length ? (
        <SessionBlock sections={workout.sections} rows={dayRows} showSections={!!workout.useSections} effortColumns={effortColumns} readOnly={readOnly} />
      ) : (
        <div className="rounded-card border border-dashed border-line px-3 py-4 text-sm text-muted">
          No exercises on this day yet.{' '}
          {!readOnly ? <button type="button" className="link font-medium text-gold-fg" onClick={() => {
            const section = newSection('main', '');
            const exercise = newExercise('');
            if (section.kind !== 'section' || exercise.kind !== 'exercise') return;
            exercise.value.logicalKey = exercise.value.id;
            section.value.exercises = [exercise.value];
            editor.dispatch([{ type: 'insert', parentId: day.dayId, node: section }]);
          }}>Add an exercise</button> : null}
        </div>
      )}
    </div>
  );
}

type MenuState = { row: GridRow; mark: SupersetMark | null; first: boolean; x: number; y: number };

function SessionBlock({ title, sections, rows, showSections, effortColumns, readOnly }: {
  title?: string; sections: Section[]; rows: GridRow[]; showSections: boolean; effortColumns: GridColumnKey[]; readOnly: boolean;
}) {
  const editor = useEditor();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const table = useRef<HTMLDivElement>(null);
  const service = editor.draft.service;
  const marks = supersetMarks(rows);
  const columns = ['#', 'Exercise', 'Sets', 'Reps / time', 'Load', ...effortColumns.map((key) => sessionColumnLabel(service, key))];

  const commit = (edits: CellEdit[]): string | null => {
    const plan = planEdits(editor.draft, edits);
    if (plan.errors.length) return plan.errors[0]!.message;
    return editor.dispatch(plan.commands)?.message ?? null;
  };
  const addTo = (section: Section) => {
    const node = newExercise('');
    if (node.kind !== 'exercise') return;
    node.value.logicalKey = node.value.id;
    editor.dispatch([{ type: 'insert', parentId: section.id, node }]);
    requestAnimationFrame(() => table.current?.querySelector<HTMLElement>(`[data-session-row="${node.value.id}"] [data-session-cell="name"]`)?.click());
  };
  const runMenu = (action: 'insert' | 'note' | 'join' | 'leave' | 'delete') => {
    if (!menu) return;
    const { row } = menu;
    setMenu(null);
    if (action === 'note') { setNoteFor(row.exerciseId); return; }
    let commands: DraftCommand[] = [];
    if (action === 'delete') commands = [{ type: 'remove', id: row.exerciseId }];
    if (action === 'join' || action === 'leave') commands = planSuperset(editor.draft, row.exerciseId, action === 'join').commands;
    if (action === 'insert') {
      const node = newExercise('');
      if (node.kind !== 'exercise') return;
      node.value.logicalKey = node.value.id;
      commands = [{ type: 'insert', parentId: row.sectionId, index: row.position, node }];
    }
    editor.dispatch(commands);
  };

  // Sections are shown when the week uses them; otherwise every exercise is in one list.
  const groups = showSections ? sections.map((section) => ({ section, rows: rows.filter((row) => row.sectionId === section.id) }))
    : [{ section: sections.at(-1)!, rows }];

  return (
    <Panel padding="sm"><section ref={table} className="grid min-w-0 gap-3" aria-label={title}>
      {title ? <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3> : null}
      {groups.map(({ section, rows: sectionRows }) => (
        <div key={section.id} className="min-w-0">
          {showSections ? <h4 className="mb-1 text-sm font-semibold">{section.title || 'Unnamed section'}</h4> : null}
          <table className="w-full table-fixed border-separate border-spacing-0 text-[0.9375rem]">
            <colgroup>
              <col className="w-12" /><col /><col className="w-12" /><col className="w-24" /><col className="w-24" />
              {effortColumns.map((key) => <col key={key} className="w-12" />)}
            </colgroup>
            <thead><tr>{columns.map((label) => <th key={label} scope="col" className="border-b border-line px-1.5 py-1 text-left text-xs font-medium text-muted">{label}</th>)}</tr></thead>
            <tbody>
              {sectionRows.map((row) => {
                const mark = marks[rows.indexOf(row)] ?? null;
                const showNote = row.exercise.notes !== '' || noteFor === row.exerciseId;
                const cell = (column: string, props: Omit<CellProps, 'column' | 'readOnly'>) => <SessionCell column={column} readOnly={readOnly} {...props} />;
                return (
                  <tr key={row.exerciseId} data-session-row={row.exerciseId} className="align-top"
                    onContextMenu={(event) => {
                      if (readOnly) return;
                      event.preventDefault();
                      setMenu({ row, mark, first: row.position === 1, x: event.clientX, y: event.clientY });
                    }}
                    onKeyDown={(event) => {
                      if (readOnly || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
                      event.preventDefault();
                      const rect = (event.target as HTMLElement).getBoundingClientRect();
                      setMenu({ row, mark, first: row.position === 1, x: rect.left, y: rect.bottom });
                    }}>
                    <td className="relative whitespace-nowrap border-b border-line px-1.5 py-1.5 tabular-nums text-muted">
                      {row.position}{mark ? <SupersetMarker mark={mark} /> : null}
                    </td>
                    <td className="border-b border-line py-0.5">
                      {cell('name', { label: `Exercise ${row.position} name`, value: row.exercise.name, placeholder: 'Exercise name', strong: true,
                        rejectKey: cellKey(row.exerciseId, 'name'), onCommit: (text) => commit([{ exerciseId: row.exerciseId, column: 'name', text }]) })}
                      {showNote ? cell('notes', { label: `Notes for ${row.exercise.name || 'exercise'}`, value: row.exercise.notes, placeholder: 'Note', muted: true, multiline: true,
                        autoEdit: noteFor === row.exerciseId, onDone: () => setNoteFor(null),
                        rejectKey: cellKey(row.exerciseId, 'notes'), onCommit: (text) => commit([{ exerciseId: row.exerciseId, column: 'notes', text }]) }) : null}
                    </td>
                    <td className="border-b border-line py-0.5">
                      {cell('sets', { label: `Sets for ${row.exercise.name}`, value: cellText(row, 'sets'),
                        rejectKey: cellKey(row.exerciseId, 'sets'), onCommit: (text) => commit([{ exerciseId: row.exerciseId, column: 'sets', text }]) })}
                    </td>
                    <td className="border-b border-line py-0.5">
                      {cell('effort', { label: `Reps or time for ${row.exercise.name}`, value: compactEffortText(row),
                        rejectKey: `${row.exerciseId}:session-effort`, onCommit: (text) => commit(compactEffortEdits(row, text)) })}
                    </td>
                    <td className="border-b border-line py-0.5">
                      {cell('load', { label: `Load for ${row.exercise.name}`, value: compactLoadText(row),
                        rejectKey: `${row.exerciseId}:session-load`, onCommit: (text) => commit(compactLoadEdits(row, text)) })}
                    </td>
                    {effortColumns.map((key) => (
                      <td key={key} className="border-b border-line py-0.5">
                        {cell(key, { label: `${sessionColumnLabel(service, key)} for ${row.exercise.name}`, value: cellText(row, key),
                          rejectKey: cellKey(row.exerciseId, key), onCommit: (text) => commit([{ exerciseId: row.exerciseId, column: key, text }]) })}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!readOnly ? <Button variant="ghost" className="mt-1 -ml-2" onClick={() => addTo(section)}>+ Add exercise</Button> : null}
        </div>
      ))}
      {menu ? <PopupMenu x={menu.x} y={menu.y} label={menu.row.exercise.name || 'Exercise'} onAction={runMenu} onClose={() => setMenu(null)} items={[
        { action: 'insert', label: 'Insert exercise below', icon: <ArrowDownIcon /> },
        { action: 'note', label: menu.row.exercise.notes ? 'Edit note' : 'Add note', icon: <PencilIcon /> },
        { action: 'join', label: 'Superset with row above', icon: <LinkIcon />, disabled: menu.first || (!!menu.mark && !menu.mark.first), separator: true },
        { action: 'leave', label: 'Remove from superset', icon: <UnlinkIcon />, disabled: !menu.mark },
        { action: 'delete', label: 'Delete exercise', icon: <TrashIcon />, danger: true, separator: true },
      ]} /> : null}
    </section></Panel>
  );
}

type CellProps = {
  column: string; label: string; value: string; rejectKey: string; readOnly: boolean;
  onCommit: (text: string) => string | null;
  placeholder?: string; strong?: boolean; muted?: boolean; multiline?: boolean;
  /** Open for typing straight away (a note just added from the menu). */
  autoEdit?: boolean; onDone?: () => void;
};

/**
 * One editable value: select it and type, or press Enter. Enter saves and moves down the column;
 * Escape cancels. Refused text stays in red with its message, as in the Spreadsheet.
 */
function SessionCell({ column, label, value, rejectKey, readOnly, onCommit, placeholder, strong, muted, multiline, autoEdit, onDone }: CellProps) {
  const editor = useEditor();
  const rejected = editor.state.rejected[rejectKey];
  const [text, setText] = useState<string | null>(autoEdit ? value : null);
  const button = useRef<HTMLButtonElement>(null);
  const editing = text !== null;
  const shown = rejected?.text ?? value;

  const begin = (initial = rejected?.text ?? value) => { if (!readOnly) setText(initial); };
  const finish = (save: boolean, moveDown = false) => {
    if (text === null) return;
    const typed = text;
    setText(null);
    onDone?.();
    if (save && (typed !== value || rejected)) {
      const message = typed === value ? null : onCommit(typed);
      editor.setRejected(rejectKey, message ? { text: typed, message } : null);
    }
    requestAnimationFrame(() => {
      if (!moveDown) { button.current?.focus(); return; }
      const cells = [...document.querySelectorAll<HTMLElement>(`[data-session-cell="${column}"]`)];
      (cells[cells.indexOf(button.current!) + 1] ?? button.current)?.focus();
    });
  };
  const keys = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
    if (event.key === 'Enter' && !(multiline && event.shiftKey)) { event.preventDefault(); finish(true, true); }
  };
  const field = 'w-full rounded-[4px] bg-ink px-1.5 py-1 text-text outline-2 outline-gold';

  if (editing) {
    return multiline
      ? <textarea autoFocus aria-label={label} value={text} rows={2} onChange={(event) => setText(event.target.value)} onKeyDown={keys} onBlur={() => finish(true)} className={`${field} text-sm`} />
      : <input autoFocus aria-label={label} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={keys} onBlur={() => finish(true)}
          onFocus={(event) => event.currentTarget.select()} className={field} />;
  }
  return (
    <button ref={button} type="button" data-session-cell={column} disabled={readOnly && !shown} aria-label={`${label}: ${shown || 'empty'}`}
      aria-invalid={rejected ? true : undefined} title={rejected?.message}
      onClick={() => begin()}
      onKeyDown={(event) => {
        if (event.key === 'F2') { event.preventDefault(); begin(); }
        else if (event.key === 'Escape' && rejected) editor.setRejected(rejectKey, null);
        else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && event.key !== '[' && event.key !== ']') { event.preventDefault(); begin(event.key); }
      }}
      className={`block min-h-8 w-full whitespace-pre-wrap break-words rounded-[4px] px-1.5 py-1 text-left hover:bg-surface-raised focus:outline-2 focus:outline-gold
        ${strong ? 'font-medium' : ''} ${muted ? 'text-sm text-muted' : ''} ${rejected ? 'bg-danger/10 text-danger ring-1 ring-inset ring-danger/50' : ''} ${readOnly ? 'cursor-default hover:bg-transparent' : ''}`}>
      {shown || (placeholder && !readOnly ? <span className="text-muted/60">{placeholder}</span> : ' ')}
    </button>
  );
}
