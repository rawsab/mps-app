import { z } from 'zod';
import { applyCommands, copyProgramDraft } from '../programs/commands';
import { ProgramDraft, validateForPublish, type Exercise, type Section } from '../programs/contract';
import { planEdits } from '../programs/grid';
import type { Load, WeightUnit } from '../measurements/load';
import type { ImportIssue, NormalizedImport, SourceItem } from './contract';

/**
 * Review and resolve for an import (decisions 0083, 0084; FR-13 to FR-15). Matt's choices are data
 * (`ImportReview`); `reviewImport` replays them over the parsed result, so a reload gives the same
 * program and past results from the same file and choices. With "Program only", issues about past
 * results are set aside. With past results, each logged workout needs a date Matt confirms (FR-15)
 * and their issues need a choice too.
 */

export const ImportAction = z.enum(['accept', 'separate', 'edit', 'notes', 'keep', 'exclude']);
export type ImportAction = z.infer<typeof ImportAction>;

export const ImportDecision = z.object({
  issueId: z.string().min(1).max(100),
  action: ImportAction,
  /** The typed value for `edit`, read like a Spreadsheet cell. */
  text: z.string().max(1000).optional(),
  /** Why something is left out, for `exclude`. */
  reason: z.string().max(500).optional(),
});
export type ImportDecision = z.infer<typeof ImportDecision>;

/** Where the program goes (decision 0068 step 4). */
export const ImportPlacement = z.enum(['current', 'another', 'past']);
export type ImportPlacement = z.infer<typeof ImportPlacement>;

export const ImportReview = z.object({
  /** The program alone, or with the logged weights and reps as past workouts (decision 0084). */
  scope: z.enum(['program', 'program_and_results']).default('program'),
  placement: ImportPlacement.default('current'),
  /** For loads written without a unit. lb is preselected (owner answer, 2026-11-27). */
  loadUnit: z.enum(['lb', 'kg']),
  title: z.string().max(160),
  /** When Week 1 started: week start dates, and each past workout's date unless set below. */
  startDate: z.iso.date().nullable().default(null),
  /** A past workout's date by its day (`weeks.0.days.1`), when it differs from the one worked out. */
  dayDates: z.record(z.string().max(40), z.iso.date()).default({}),
  /** Missing set counts take the number of sets logged for that exercise. */
  setCountsFromLogs: z.boolean().default(true),
  /**
   * Empty Load and Reps targets take the weights and reps logged for that exercise (owner request,
   * 2026-12-04; departs from FR-15's "logged values are never targets", recorded in decision 0084).
   */
  targetsFromLogs: z.boolean().default(true),
  decisions: z.array(ImportDecision).max(2000),
});
export type ImportReview = z.infer<typeof ImportReview>;

/** One past workout, ready to save: ids are the reviewed program's. */
export type ReviewedSession = {
  dayPath: string;
  dayId: string;
  /** Day N of Week W, for the list. */
  label: string;
  date: string | null;
  /** The date worked out from Week 1's start, before any change. */
  suggestedDate: string | null;
  startTime: string | null;
  endTime: string | null;
  notes: string;
  /** `fromExerciseId` is the row the set was logged on; it differs when that row became an alternative. */
  sets: { exerciseId: string; fromExerciseId: string; setNumber: number; load: Load | null; reps: number | null }[];
};

export type IssueState = 'open' | 'resolved' | 'not_needed' | 'note';
export type ReviewedIssue = {
  issue: ImportIssue;
  state: IssueState;
  /** Actions this issue offers, first one suggested. */
  actions: ImportAction[];
  decision: ImportDecision | null;
  /** Why the chosen action couldn't be applied, for example a typed value that doesn't read. */
  error: string | null;
  /** How it was settled, in plain words. */
  outcome: string | null;
};

export type ReviewResult = {
  issues: ReviewedIssue[];
  /** Blocking issues still waiting for a choice. */
  open: number;
  /** The reviewed program, with the choices applied. Null when the file holds no program. */
  program: ProgramDraft | null;
  /** Logged results in the file, whether or not they're imported. */
  logged: { sessions: number; sets: number; feedback: number };
  /** Past workouts to save, when importing past results. */
  history: ReviewedSession[];
  /** Exercises whose set count came from the logged sets. */
  setCountsFilled: number;
  /** Exercises whose Load or Reps targets came from the logged sets. */
  targetsFilled: number;
  /** What still stops saving, other than open issues, in plain words. */
  saveProblems: string[];
};

const PAST_RESULTS = 'Past results aren’t imported with “Program only”.';

/** The default review: the file's name, lb, past results when the file has them, no choices yet. */
export function defaultReview(result: NormalizedImport, options: { hasCurrentProgram?: boolean } = {}): ImportReview {
  const hasResults = result.history.sessions.some((s) => s.exercises.some((e) => e.sets.some((set) => set.status === 'performed')));
  return {
    scope: hasResults ? 'program_and_results' : 'program',
    // A new current program when the service has none; otherwise beside it (decision 0068).
    placement: options.hasCurrentProgram ? 'another' : 'current',
    loadUnit: 'lb', title: suggestedTitle(result), startDate: null, dayDates: {}, setCountsFromLogs: true, targetsFromLogs: true, decisions: [],
  };
}

/** yyyy-mm-dd plus whole days, in UTC so time zones never shift the date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The program's starting name: the file's name, without .xlsx or .docx (owner request, 2026-12-04). */
export function suggestedTitle(result: NormalizedImport): string {
  return result.source.fileName.replace(/\.(xlsx|docx)$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 160);
}

/** True when every item behind the issue is a past result, which Phase A leaves out. */
function aboutPastResults(issue: ImportIssue, items: Map<string, SourceItem>): boolean {
  if (issue.code === 'HISTORY_DATE_REQUIRED') return true;
  return issue.sourceItemIds.length > 0 && issue.sourceItemIds.every((id) => items.get(id)?.role === 'result');
}

function isAlternativeChain(issue: ImportIssue): boolean {
  return issue.code === 'EXERCISE_ALTERNATIVE' && issue.severity === 'blocking';
}

/** A column the template doesn't have, such as Tempo; its values can go into exercise notes. */
function isExtraColumn(issue: ImportIssue): boolean {
  return issue.code === 'UNRECOGNIZED_CONTENT' && issue.proposal === 'Map to exercise notes';
}

export function issueActions(issue: ImportIssue, pastResult = false): ImportAction[] {
  if (isAlternativeChain(issue)) return ['accept', 'separate'];
  if (issue.code === 'LOAD_UNIT_UNKNOWN' || issue.code === 'HISTORY_DATE_REQUIRED') return [];
  // A logged set: keep what was read, or leave the set out.
  if (pastResult) return issue.code === 'LOAD_ANNOTATION' ? ['keep', 'exclude'] : ['exclude'];
  const actions: ImportAction[] = [];
  if (issue.proposal && ['PER_SET_TARGETS_AMBIGUOUS', 'EXERCISE_ALTERNATIVE'].includes(issue.code)) actions.push('accept');
  if (issue.target?.column === 'notes' || isExtraColumn(issue)) actions.push('notes');
  if (issue.code === 'LOAD_ANNOTATION') actions.push('keep');
  if (issue.target && issue.target.column !== 'notes') actions.push('edit');
  actions.push('exclude');
  return actions;
}

type Located = { exercise: Exercise; section: Section };

function locate(program: ProgramDraft, exerciseId: string): Located | null {
  const sections = [...program.sharedSections, ...program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))];
  for (const section of sections) {
    const exercise = section.exercises.find((e) => e.id === exerciseId);
    if (exercise) return { exercise, section };
  }
  return null;
}

/** "weeks.0.days.1.sections.0.exercises.3" in the parsed program, to an exercise id. */
function exerciseAtPath(program: ProgramDraft, path: string): string | null {
  const m = /^weeks\.(\d+)\.days\.(\d+)\.sections\.(\d+)\.exercises\.(\d+)/.exec(path);
  if (!m) return null;
  return program.weeks[+m[1]!]?.days[+m[2]!]?.sections[+m[3]!]?.exercises[+m[4]!]?.id ?? null;
}

const appendNote = (exercise: Exercise, text: string) => {
  exercise.notes = [exercise.notes.trim(), text.trim()].filter(Boolean).join('\n');
};

/** Gives a unit to every load written without one (decision 0068: one unit per file). */
function withUnit(load: Load | null, unit: WeightUnit): Load | null {
  if (!load) return load;
  if ((load.mode === 'external' || load.mode === 'assisted') && load.unit === null) return { ...load, unit };
  if (load.mode === 'bodyweight' && load.added && load.added.unit === null) return { ...load, added: { ...load.added, unit } };
  return load;
}

/**
 * Applies one decision to the working program. Returns how it went, or an error that leaves the
 * issue open. The program is changed in place.
 */
type Merged = Map<string, { name: string; into: string }>;

function apply(program: ProgramDraft, parsed: ProgramDraft, result: NormalizedImport, items: Map<string, SourceItem>, issue: ImportIssue, decision: ImportDecision,
  merged: Merged): { program: ProgramDraft; outcome: string } | { error: string } {
  const target = issue.target ? locate(program, issue.target.exerciseId) : null;
  switch (decision.action) {
    case 'exclude':
      return { program, outcome: `Left out${decision.reason?.trim() ? `: ${decision.reason.trim()}` : ''}` };
    case 'keep':
      return { program, outcome: issue.code === 'LOAD_ANNOTATION' && aboutPastResults(issue, items)
        ? 'Load kept; the note goes in the workout’s notes' : 'Kept as read' };
    case 'separate': {
      if (!target) return { error: 'This exercise is no longer in the program.' };
      const group = target.exercise.groupId;
      target.section.exercises.forEach((e) => { if (group && e.groupId === group) e.groupId = null; });
      return { program, outcome: 'Kept as separate exercises' };
    }
    case 'accept': {
      if (issue.code === 'PER_SET_TARGETS_AMBIGUOUS') {
        const values = [...(issue.proposal ?? '').matchAll(/= (\d+(?:\.\d+)?)/g)].map((m) => m[1]!);
        if (!values.length || !issue.target) return { error: 'There’s no suggestion to use.' };
        return edit(program, issue.target.exerciseId, 'sets', String(values.length)) ?? edit(program, issue.target.exerciseId, 'effort', values.join(' / '))
          ?? { program: program, outcome: `Per-set targets ${values.join(' / ')}` };
      }
      if (issue.code === 'EXERCISE_ALTERNATIVE' && target) {
        if (isAlternativeChain(issue)) {
          const group = target.exercise.groupId;
          const partner = target.section.exercises.find((e) => e !== target.exercise && group && e.groupId === group);
          if (!partner) return { error: 'The next exercise is no longer in the program.' };
          target.exercise.alternatives.push({ id: `${partner.id}-alt`, name: partner.name }, ...partner.alternatives);
          target.exercise.groupId = null;
          target.section.exercises.splice(target.section.exercises.indexOf(partner), 1);
          merged.set(partner.id, { name: target.exercise.name, into: target.exercise.id });
          return { program, outcome: `One exercise, ${target.exercise.name}, with ${partner.name} as an alternative` };
        }
        const names = (issue.proposal ?? '').replace(/^Alternatives:\s*/, '').split(' | ').map((n) => n.trim()).filter(Boolean);
        if (names.length < 2) return { error: 'There’s no suggestion to use.' };
        target.exercise.name = names[0]!;
        target.exercise.alternatives.push(...names.slice(1).map((name, i) => ({ id: `${target.exercise.id}-alt${i + 1}`, name })));
        return { program, outcome: `${names[0]}, with ${names.slice(1).join(', ')} as alternatives` };
      }
      return { error: 'There’s no suggestion to use.' };
    }
    case 'notes': {
      if (issue.target?.column === 'notes') {
        if (!target) return { error: 'This exercise is no longer in the program.' };
        const text = issue.sourceItemIds.map((id) => items.get(id)?.raw.value ?? '').filter((t) => t.trim()).join('\n');
        appendNote(target.exercise, text);
        return { program, outcome: 'Kept in the exercise notes' };
      }
      if (isExtraColumn(issue)) {
        // The column's heading is the first item; each value goes to the exercise on its row.
        const cells = issue.sourceItemIds.map((id) => items.get(id)).filter((i): i is SourceItem => !!i && i.location.kind === 'cell');
        const [heading, ...values] = cells;
        const label = heading?.raw.value?.trim() || 'Note';
        let added = 0;
        for (const value of values) {
          const loc = value.location;
          if (loc.kind !== 'cell' || !value.raw.value?.trim()) continue;
          const targetsOf = (i: SourceItem) => i.disposition.status === 'excluded' ? [] : i.disposition.targets ?? [];
          const nameItem = result.sourceItems.find((i) => i.location.kind === 'cell' && i.location.sheet === loc.sheet && i.location.row === loc.row
            && targetsOf(i).some((t) => t.endsWith('.name')));
          const path = nameItem ? targetsOf(nameItem).find((t) => t.endsWith('.name')) : undefined;
          const id = path ? exerciseAtPath(parsed, path) : null;
          const found = id ? locate(program, id) : null;
          if (!found) continue;
          appendNote(found.exercise, `${label}: ${value.displayText ?? value.raw.value.trim()}`);
          added += 1;
        }
        return { program, outcome: `${added} value${added === 1 ? '' : 's'} kept in exercise notes` };
      }
      return { error: 'This can’t go into notes.' };
    }
    case 'edit': {
      if (!issue.target || issue.target.column === 'notes') return { error: 'There’s no field to type into.' };
      const text = decision.text?.trim() ?? '';
      if (!text) return { error: 'Type a value, or choose another option.' };
      return edit(program, issue.target.exerciseId, issue.target.column, text) ?? { program, outcome: `Set to ${text}` };
    }
  }
}

/** One cell edit through the Spreadsheet's own reading, so typed values follow the same rules. */
function edit(program: ProgramDraft, exerciseId: string, column: 'name' | 'sets' | 'effort' | 'load' | 'rir' | 'rpe', text: string): { error: string } | null {
  const plan = planEdits(program, [{ exerciseId, column, text }]);
  if (plan.errors.length) return { error: plan.errors[0]!.message };
  const applied = applyCommands(program, plan.commands);
  if (!applied.ok) return { error: applied.error.message };
  Object.assign(program, applied.draft);
  return null;
}

export function reviewImport(result: NormalizedImport, review: ImportReview): ReviewResult {
  const items = new Map(result.sourceItems.map((i) => [i.id, i]));
  const decisions = new Map(review.decisions.map((d) => [d.issueId, d]));
  const parsed = result.program;
  const withResults = review.scope === 'program_and_results';
  let program: ProgramDraft | null = parsed ? structuredClone(parsed) : null;
  if (program) {
    program.title = review.title.trim();
    const all = [...program.sharedSections, ...program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))];
    all.forEach((s) => s.exercises.forEach((e) => e.prescription.targets.forEach((t) => { t.load = withUnit(t.load, review.loadUnit); })));
    if (review.startDate) program.weeks.forEach((w, i) => { w.startDate = addDays(review.startDate!, 7 * i); });
  }

  // Alternatives first: merging removes rows, which later edits must not depend on.
  const order = [...result.issues].sort((a, b) => Number(isAlternativeChain(b)) - Number(isAlternativeChain(a)));
  const reviewed = new Map<string, ReviewedIssue>();
  // Exercises folded into another as an alternative: their own issues no longer apply.
  const merged: Merged = new Map();
  // Logged sets Matt left out.
  const dropped = new Set<string>();
  for (const issue of order) {
    const past = aboutPastResults(issue, items);
    const actions = issueActions(issue, past);
    const decision = decisions.get(issue.id) ?? null;
    const base = { issue, actions, decision, error: null, outcome: null };
    if (issue.code === 'LOAD_UNIT_UNKNOWN') { reviewed.set(issue.id, { ...base, state: 'resolved', outcome: `Loads without a unit use ${review.loadUnit}` }); continue; }
    if (issue.code === 'HISTORY_DATE_REQUIRED') {
      reviewed.set(issue.id, withResults
        ? { ...base, state: review.startDate ? 'resolved' : 'note', outcome: review.startDate ? 'Each workout’s date comes from when Week 1 started; you can change any of them under Past workouts.' : null }
        : { ...base, state: 'not_needed', outcome: PAST_RESULTS });
      continue;
    }
    if (past && !withResults) { reviewed.set(issue.id, { ...base, state: 'not_needed', outcome: PAST_RESULTS }); continue; }
    const into = issue.target ? merged.get(issue.target.exerciseId) : undefined;
    if (into) { reviewed.set(issue.id, { ...base, state: 'not_needed', outcome: `Now an alternative to ${into.name}, which keeps its own targets.` }); continue; }
    const fallback: IssueState = issue.severity === 'blocking' ? 'open' : 'note';
    if (!decision || !actions.includes(decision.action) || !program || !parsed) {
      reviewed.set(issue.id, { ...base, decision: decision && actions.includes(decision.action) ? decision : null, state: fallback,
        error: decision && !actions.includes(decision.action) ? 'That choice isn’t available for this item.' : null });
      continue;
    }
    if (decision.action === 'exclude' && issue.severity === 'blocking' && !decision.reason?.trim()) {
      reviewed.set(issue.id, { ...base, state: 'open', error: 'Say why it’s left out.' });
      continue;
    }
    if (past && decision.action === 'exclude') issue.sourceItemIds.forEach((id) => dropped.add(id));
    const outcome = apply(program, parsed, result, items, issue, decision, merged);
    if ('error' in outcome) reviewed.set(issue.id, { ...base, state: fallback, error: outcome.error });
    else { program = outcome.program; reviewed.set(issue.id, { ...base, state: 'resolved', outcome: outcome.outcome }); }
  }

  const sessions = program && parsed ? pastWorkouts(result, review, parsed, program, merged, dropped) : [];
  let setCountsFilled = 0;
  let targetsFilled = 0;
  if (program) {
    // Each exercise's own logged sets, by the row they were logged on: an alternative's sets
    // don't add to the exercise that keeps the slot.
    const own = new Map<string, { setNumber: number; load: Load | null; reps: number | null }[]>();
    for (const s of sessions) for (const set of s.sets) {
      if (set.fromExerciseId !== set.exerciseId) continue;
      own.set(set.exerciseId, [...(own.get(set.exerciseId) ?? []), set]);
    }
    for (const section of [...program.sharedSections, ...program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))]) {
      for (const e of section.exercises) {
        const logged = (own.get(e.id) ?? []).sort((a, b) => a.setNumber - b.setNumber);
        if (!logged.length) continue;
        if (review.setCountsFromLogs && !e.prescription.setCount) { e.prescription.setCount = { min: logged.length, max: logged.length }; setCountsFilled += 1; }
        if (review.targetsFromLogs && fillTargets(e, logged)) targetsFilled += 1;
      }
    }
  }

  const issues = result.issues.map((issue) => reviewed.get(issue.id)!);
  const history = withResults ? sessions : [];
  const final = program ? ProgramDraft.parse(program) : null;
  const saveProblems: string[] = [];
  if (!review.title.trim()) saveProblems.push('Give the program a name.');
  if (history.some((s) => !s.date)) saveProblems.push('Choose when Week 1 started, so each past workout has a date.');
  if (review.placement === 'past') {
    if (!review.startDate) saveProblems.push('Choose when Week 1 started, so the past program sorts by when it ran.');
    const missing = final ? validateForPublish(final) : [];
    if (missing.length) saveProblems.push(`A past program is published when saved, so it needs to be complete: ${missing.slice(0, 3).map((p) => p.message).join('; ')}${missing.length > 3 ? `, and ${missing.length - 3} more` : ''}.`);
  }
  const all = result.history.sessions;
  return {
    issues,
    open: issues.filter((i) => i.state === 'open').length,
    program: final,
    logged: {
      sessions: all.length,
      sets: all.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.filter((set) => set.status === 'performed').length, 0), 0),
      feedback: all.reduce((n, s) => n + s.feedback.length, 0),
    },
    history,
    setCountsFilled,
    targetsFilled,
    saveProblems,
  };
}

/**
 * Fills an exercise's empty Load and Reps targets from its logged sets (decision 0084). The same
 * value on every set becomes one target; different values become one target per set, which needs
 * the set count to match. Targets the file already has are kept. Returns whether anything changed.
 */
function fillTargets(e: Exercise, logged: { load: Load | null; reps: number | null }[]): boolean {
  const base = e.prescription.targets[0] ?? { effort: null, load: null, rir: null, rpe: null, annotations: [] };
  const loads = logged.map((s) => s.load);
  const reps = logged.map((s) => s.reps);
  const fillLoad = !e.prescription.targets.some((t) => t.load) && loads.some(Boolean);
  const fillReps = !e.prescription.targets.some((t) => t.effort) && reps.some((r) => r !== null);
  if (!fillLoad && !fillReps) return false;
  const same = <T,>(values: T[]) => values.every((v) => JSON.stringify(v) === JSON.stringify(values[0]));
  const effort = (r: number | null) => (r === null ? null : { kind: 'reps' as const, reps: { min: r, max: r }, perSide: false });
  if ((!fillLoad || same(loads)) && (!fillReps || same(reps))) {
    e.prescription.targets = e.prescription.targets.map((t) => ({ ...t, load: fillLoad ? loads[0]! : t.load, effort: fillReps ? effort(reps[0]!) : t.effort }));
    return true;
  }
  // Per-set targets: one per logged set, so the set count follows the log.
  if (e.prescription.targets.length > 1 || (e.prescription.setCount && e.prescription.setCount.max !== logged.length)) return false;
  e.prescription.setCount = { min: logged.length, max: logged.length };
  e.prescription.targets = logged.map((_, k) => ({ ...base, annotations: [...base.annotations], load: fillLoad ? loads[k]! : base.load, effort: fillReps ? effort(reps[k]!) : base.effort }));
  return true;
}

/**
 * The file's logged workouts against the reviewed program: each day's sets, with its date from
 * Week 1's start (or Matt's own), the chosen unit for bare numbers, and notes for set annotations.
 * Sets Matt left out are skipped; a merged alternative's sets go to the exercise that keeps the slot.
 */
function pastWorkouts(result: NormalizedImport, review: ImportReview, parsed: ProgramDraft, program: ProgramDraft, merged: Merged, dropped: Set<string>): ReviewedSession[] {
  const out: ReviewedSession[] = [];
  for (const session of result.history.sessions) {
    const m = /^weeks\.(\d+)\.days\.(\d+)$/.exec(session.dayPath);
    if (!m) continue;
    const w = Number(m[1]); const d = Number(m[2]);
    const dayId = parsed.weeks[w]?.days[d]?.id;
    if (!dayId || !program.weeks.some((week) => week.days.some((day) => day.id === dayId))) continue;
    const taken = new Map<string, Set<number>>();
    const sets: ReviewedSession['sets'] = [];
    const notes: string[] = [];
    for (const exercise of session.exercises) {
      const parsedId = exerciseAtPath(parsed, exercise.exercisePath);
      const id = parsedId ? merged.get(parsedId)?.into ?? parsedId : null;
      if (!id || !locate(program, id)) continue;
      for (const set of exercise.sets) {
        if (set.status !== 'performed' || set.sourceItemIds.some((i) => dropped.has(i))) continue;
        const used = taken.get(id) ?? new Set<number>();
        // Two merged rows can both have a set 1; the alternative's continue the numbering.
        const setNumber = used.has(set.setIndex) ? Math.max(...used) + 1 : set.setIndex;
        used.add(setNumber); taken.set(id, used);
        const reps = set.effort?.kind === 'reps' ? set.effort.reps.min : null;
        sets.push({ exerciseId: id, fromExerciseId: parsedId!, setNumber, load: withUnit(set.load, review.loadUnit), reps });
        if (set.annotations.length) notes.push(`${exercise.exerciseName}, set ${setNumber}: ${set.annotations.join(', ')}`);
      }
    }
    if (!sets.length) continue;
    const suggestedDate = review.startDate ? addDays(review.startDate, 7 * w + d) : null;
    out.push({
      dayPath: session.dayPath, dayId, label: `Week ${w + 1} · Day ${d + 1}`,
      date: review.dayDates[session.dayPath] ?? suggestedDate, suggestedDate,
      startTime: session.startedAtLocalTime, endTime: session.endedAtLocalTime, notes: notes.join('\n'), sets,
    });
  }
  return out;
}

/** The reviewed program as a new draft: fresh ids (the database needs uuids), dates kept. */
export function draftForSave(reviewed: ReviewResult, newId?: () => string): ProgramDraft | null {
  if (!reviewed.program || reviewed.open > 0) return null;
  return copyProgramDraft(reviewed.program, newId, { keepDates: true });
}

/** A past workout as `commit_import` stores it (decision 0084). */
export type CommitSession = {
  dayId: string; performedOn: string; startTime: string | null; endTime: string | null; notes: string;
  sets: { exerciseId: string; setNumber: number; loadMode: 'external' | 'assisted' | 'bodyweight' | 'stack' | null; loadValue: number | null; loadUnit: WeightUnit | null; reps: number | null }[];
};

/** A logged load as the log stores it: one value, a unit for weights, nothing for bands. */
function loggedLoad(load: Load | null): Pick<CommitSession['sets'][number], 'loadMode' | 'loadValue' | 'loadUnit'> {
  if (!load) return { loadMode: null, loadValue: null, loadUnit: null };
  switch (load.mode) {
    case 'external': case 'assisted': return load.unit ? { loadMode: load.mode, loadValue: load.value.min, loadUnit: load.unit } : { loadMode: null, loadValue: null, loadUnit: null };
    case 'bodyweight': return load.added?.unit ? { loadMode: 'bodyweight', loadValue: load.added.value, loadUnit: load.added.unit } : { loadMode: 'bodyweight', loadValue: null, loadUnit: null };
    case 'stack': return { loadMode: 'stack', loadValue: load.value.min, loadUnit: null };
    default: return { loadMode: null, loadValue: null, loadUnit: null };
  }
}

/** What Save as draft sends: the new draft with fresh ids, and its past workouts pointing at them. */
export function commitPayload(review: ImportReview, reviewed: ReviewResult, newId?: () => string): { draft: ProgramDraft; history: CommitSession[] } | null {
  if (reviewed.saveProblems.length) return null;
  const draft = draftForSave(reviewed, newId);
  if (!draft || !reviewed.program) return null;
  const ids = new Map<string, string>();
  const pair = (a: ProgramDraft['sharedSections'], b: ProgramDraft['sharedSections']) => a.forEach((s, i) => s.exercises.forEach((e, k) => ids.set(e.id, b[i]!.exercises[k]!.id)));
  pair(reviewed.program.sharedSections, draft.sharedSections);
  reviewed.program.weeks.forEach((w, wi) => w.days.forEach((d, di) => {
    const copy = draft.weeks[wi]!.days[di]!;
    ids.set(d.id, copy.id);
    pair(d.sections, copy.sections);
  }));
  const history = review.scope === 'program_and_results' ? reviewed.history.map((s): CommitSession => ({
    dayId: ids.get(s.dayId)!, performedOn: s.date!, startTime: s.startTime, endTime: s.endTime, notes: s.notes.slice(0, 5000),
    sets: s.sets.map((set) => ({ exerciseId: ids.get(set.exerciseId)!, setNumber: set.setNumber, ...loggedLoad(set.load), reps: set.reps })),
  })) : [];
  return { draft, history };
}

/**
 * The choices to save with. Blocking issues set aside here (past results, or an exercise that
 * became an alternative) get their reason recorded as a choice, so the server's check, which
 * doesn't replay the file, sees a decision for each one (decision 0083).
 */
export function reviewForCommit(review: ImportReview, reviewed: ReviewResult): ImportReview {
  const set = new Set(review.decisions.map((d) => d.issueId));
  const asideReasons = reviewed.issues
    .filter((i) => i.state === 'not_needed' && i.issue.severity === 'blocking' && !set.has(i.issue.id))
    .map((i): ImportDecision => ({ issueId: i.issue.id, action: 'exclude', reason: i.outcome ?? PAST_RESULTS }));
  // Choices for issues that were set aside don't apply; their recorded reason replaces them.
  const kept = review.decisions.filter((d) => reviewed.issues.find((i) => i.issue.id === d.issueId)?.state !== 'not_needed');
  const replaced = reviewed.issues.filter((i) => i.state === 'not_needed' && i.issue.severity === 'blocking' && set.has(i.issue.id))
    .map((i): ImportDecision => ({ issueId: i.issue.id, action: 'exclude', reason: i.outcome ?? PAST_RESULTS }));
  return { ...review, decisions: [...kept, ...replaced, ...asideReasons] };
}
