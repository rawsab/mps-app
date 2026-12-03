import type { DraftCommand } from './commands';
import type { ProgramDraft, Section } from './contract';
import type { GridRow } from './grid';

/** A row's place in a superset: A1, A2, B1… counted per section, as the client sees them. */
export type SupersetMark = { label: string; first: boolean; last: boolean };

const together = (a: GridRow | undefined, b: GridRow | undefined) =>
  !!a && !!b && a.sectionId === b.sectionId && a.exercise.groupId !== null && a.exercise.groupId === b.exercise.groupId;

/** Consecutive exercises in one section sharing a group id are a superset; a lone group id is not. */
export function supersetMarks(rows: GridRow[]): (SupersetMark | null)[] {
  const marks: (SupersetMark | null)[] = rows.map(() => null);
  let letter = 0;
  let start = 0;
  while (start < rows.length) {
    if (start > 0 && rows[start]!.sectionId !== rows[start - 1]!.sectionId) letter = 0;
    let end = start + 1;
    while (end < rows.length && together(rows[end - 1], rows[end])) end++;
    if (end - start > 1) {
      const name = letter < 26 ? String.fromCharCode(65 + letter) : `Group ${letter + 1} · `;
      for (let i = start; i < end; i++) marks[i] = { label: `${name}${i - start + 1}`, first: i === start, last: i === end - 1 };
      letter++;
    }
    start = end;
  }
  return marks;
}

function locate(draft: ProgramDraft, exerciseId: string): { section: Section; index: number } | null {
  const sections = [...draft.sharedSections, ...draft.weeks.flatMap((week) => week.days.flatMap((day) => day.sections))];
  for (const section of sections) {
    const index = section.exercises.findIndex((exercise) => exercise.id === exerciseId);
    if (index >= 0) return { section, index };
  }
  return null;
}

/** The run of consecutive exercises sharing the group id at `index`. */
function run(section: Section, index: number) {
  const groupId = section.exercises[index]!.groupId;
  let start = index;
  let end = index + 1;
  if (groupId === null) return { start, end };
  while (start > 0 && section.exercises[start - 1]!.groupId === groupId) start--;
  while (end < section.exercises.length && section.exercises[end]!.groupId === groupId) end++;
  return { start, end };
}

const setGroup = (id: string, groupId: string | null): DraftCommand => ({ type: 'updateExercise', id, patch: { groupId } });

/**
 * Join an exercise (with any superset it starts) to the exercise above it, or take it out of its
 * superset. Leaving splits the superset; a part left with one exercise stops being a superset.
 */
export function planSuperset(draft: ProgramDraft, exerciseId: string, join: boolean,
  newId: () => string = () => crypto.randomUUID()): { commands: DraftCommand[]; error: string | null } {
  const found = locate(draft, exerciseId);
  if (!found) return { commands: [], error: 'This exercise no longer exists' };
  const { section, index } = found;
  const exercise = section.exercises[index]!;
  const previous = section.exercises[index - 1];
  const commands: DraftCommand[] = [];
  if (join) {
    if (!previous) return { commands, error: 'The first exercise in a section has nothing above it to superset with' };
    if (exercise.groupId !== null && previous.groupId === exercise.groupId) return { commands, error: null };
    const groupId = previous.groupId ?? newId();
    if (previous.groupId === null) commands.push(setGroup(previous.id, groupId));
    const { end } = run(section, index);
    for (let i = index; i < end; i++) commands.push(setGroup(section.exercises[i]!.id, groupId));
    return { commands, error: null };
  }
  if (exercise.groupId === null) return { commands, error: null };
  const { start, end } = run(section, index);
  commands.push(setGroup(exercise.id, null));
  if (index - start === 1) commands.push(setGroup(section.exercises[start]!.id, null));
  if (end - index - 1 === 1) commands.push(setGroup(section.exercises[index + 1]!.id, null));
  else if (end - index - 1 > 1) {
    const groupId = newId();
    for (let i = index + 1; i < end; i++) commands.push(setGroup(section.exercises[i]!.id, groupId));
  }
  return { commands, error: null };
}
