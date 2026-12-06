import type { ProgramDraft } from './contract';
import { cellText, gridColumns, type CellEdit, type GridColumnKey, type GridRow } from './grid';
import { dayFocus, dayName, weekTitle } from './labels';

/**
 * The Session view (decision 0072): one day at a time in a narrow window. Load mode, value and
 * unit share one cell, and Per side rides on Reps / time. Edits become ordinary grid cell edits,
 * so parsing, checks and undo are the Spreadsheet's own.
 */

export type SessionDay = { weekId: string; dayId: string; label: string; focus: string };

/** Every day in program order, labelled "Week 2 · Day 1". */
export function sessionDays(draft: ProgramDraft): SessionDay[] {
  return draft.weeks.flatMap((week, w) => week.days.map((day, d) => ({
    weekId: week.id, dayId: day.id, label: `${weekTitle(draft, week, w)} · ${dayName(d)}`, focus: dayFocus(day),
  })));
}

/** RPE and RIR columns the day needs: whichever it uses, or the service's usual one when it uses neither. */
export function sessionEffortColumns(service: ProgramDraft['service'], rows: GridRow[]): GridColumnKey[] {
  const uses = (key: 'rpe' | 'rir') => rows.some((row) => row.exercise.prescription.targets.some((t) => t[key] !== null));
  const columns = (['rpe', 'rir'] as const).filter((key) => uses(key));
  if (columns.length) return columns;
  return [service === 'mesocycle' ? 'rir' : 'rpe'];
}

export const sessionColumnLabel = (service: ProgramDraft['service'], key: GridColumnKey) =>
  gridColumns(service).find((column) => column.key === key)?.label ?? key;

/** "135 lb", "BW +10 lb", "Band: red", "Pin 7", "Assisted 40 lb"; mixed per-set modes show each part. */
export function compactLoadText(row: GridRow): string {
  const mode = cellText(row, 'loadMode');
  const load = cellText(row, 'load');
  const unit = cellText(row, 'unit');
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ');
  switch (mode) {
    case '': return load;
    case 'Weight': return join(load, unit);
    case 'Assisted': return join('Assisted', load, unit);
    case 'Bodyweight': return join('BW', load, unit);
    case 'Band': return `Band: ${load}`;
    case 'Stack': return `Pin ${load}`;
    case 'To find': return '?';
    case 'None': return '—';
    default: return [mode, join(load, unit)].filter(Boolean).join(' · ');
  }
}

/** "10 per side"; a mix of per-side and not shows the Per side list in brackets. */
export function compactEffortText(row: GridRow): string {
  const effort = cellText(row, 'effort');
  const perSide = cellText(row, 'perSide');
  if (perSide === '') return effort;
  if (perSide === 'Yes') return `${effort} per side`;
  return `${effort} (per side: ${perSide})`;
}

const UNIT_AT_END = /\s*\b(lb|lbs|pounds?|kg|kgs|kilos?)\.?$/i;
const BODYWEIGHT = /^(?:bw|body ?weight)(?:\s*(\+.*))?$/i;
const BAND = /^(?:band\s*:?\s*(.+)|(.+?)\s+band)$/i;
const STACK = /^(?:(?:stack|pin)\s*#?\s*(.+)|(.+?)\s*(?:stack|pin))$/i;
const ASSISTED = /^assist(?:ed|ance)?\s*:?\s*(.+)$/i;
const NONE = /^(?:none|n\/?a|[-–—]+)$/i;

/**
 * The one Load cell typed back into Load mode, Load and Unit. A unit is used only when typed: a bare
 * number keeps the exercise's current unit, or none (PRD §10). Typing a number on an assisted
 * exercise keeps it assisted.
 */
export function compactLoadEdits(row: GridRow, text: string): CellEdit[] {
  const exerciseId = row.exerciseId;
  const edit = (column: GridColumnKey, value: string): CellEdit => ({ exerciseId, column, text: value });
  const t = text.trim();
  if (t === '') return [edit('loadMode', ''), edit('load', ''), edit('unit', '')];
  if (t === '?') return [edit('loadMode', 'To find'), edit('load', ''), edit('unit', '')];
  if (NONE.test(t)) return [edit('loadMode', 'None'), edit('load', ''), edit('unit', '')];
  const withUnit = (value: string) => {
    const unit = UNIT_AT_END.exec(value);
    return unit ? { value: value.slice(0, unit.index).trim(), unit: unit[1]! } : { value: value.trim(), unit: null };
  };
  const bodyweight = BODYWEIGHT.exec(t);
  if (bodyweight) {
    const added = bodyweight[1] ? withUnit(bodyweight[1].replace(/^\+\s*/, '+')) : null;
    return [edit('loadMode', 'Bodyweight'), edit('load', added?.value ?? ''), ...(added?.unit ? [edit('unit', added.unit)] : [])];
  }
  const stack = STACK.exec(t);
  if (stack) return [edit('loadMode', 'Stack'), edit('load', (stack[1] ?? stack[2]!).trim()), edit('unit', '')];
  const band = BAND.exec(t);
  if (band) return [edit('loadMode', 'Band'), edit('load', (band[1] ?? band[2]!).trim()), edit('unit', '')];
  const assisted = ASSISTED.exec(t);
  if (assisted) {
    const { value, unit } = withUnit(assisted[1]!);
    return [edit('loadMode', 'Assisted'), edit('load', value), ...(unit ? [edit('unit', unit)] : [])];
  }
  const { value, unit } = withUnit(t);
  const mode = cellText(row, 'loadMode');
  return [
    ...(mode === 'Weight' || mode === 'Assisted' ? [] : [edit('loadMode', 'Weight')]),
    edit('load', value),
    ...(unit ? [edit('unit', unit)] : []),
  ];
}

const PER_SIDE_AT_END = /\s*(?:\/\s*side|(?:per|each)\s+(?:side|leg|arm))$/i;

/** "10 per side" typed back into Reps / time and Per side. */
export function compactEffortEdits(row: GridRow, text: string): CellEdit[] {
  const perSide = PER_SIDE_AT_END.exec(text.trim());
  const effort = perSide ? text.trim().slice(0, perSide.index) : text.trim();
  return [
    { exerciseId: row.exerciseId, column: 'effort', text: effort },
    { exerciseId: row.exerciseId, column: 'perSide', text: perSide && effort ? 'Yes' : '' },
  ];
}
