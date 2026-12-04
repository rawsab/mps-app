import { z } from 'zod';
import { applyCommands, copyProgramDraft } from '../programs/commands';
import { ProgramDraft, type Exercise, type Section } from '../programs/contract';
import { planEdits } from '../programs/grid';
import type { Load, WeightUnit } from '../measurements/load';
import type { ImportIssue, NormalizedImport, SourceItem } from './contract';

/**
 * Review and resolve for an import (decision 0083, FR-13, FR-14). Matt's choices are data
 * (`ImportReview`); `reviewImport` replays them over the parsed result, so a reload or the server
 * gets the same program from the same file and choices. Nothing is applied that he didn't choose,
 * except what Phase A leaves out on purpose: past results (logged sets, session times, feedback)
 * aren't imported yet, so issues about them are "not needed".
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

export const ImportReview = z.object({
  /** Phase A imports the program only; past results come in Phase C. */
  scope: z.literal('program'),
  /** For loads written without a unit. lb is preselected (owner answer, 2026-11-27). */
  loadUnit: z.enum(['lb', 'kg']),
  title: z.string().max(160),
  decisions: z.array(ImportDecision).max(2000),
});
export type ImportReview = z.infer<typeof ImportReview>;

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
  /** Past results this step leaves out, for the summary. */
  leftOut: { sessions: number; sets: number };
};

const PAST_RESULTS = 'Past results aren’t imported in this step.';

/** The default review: lb, the file's title, no choices yet. */
export function defaultReview(result: NormalizedImport): ImportReview {
  return { scope: 'program', loadUnit: 'lb', title: suggestedTitle(result), decisions: [] };
}

/** Title from the file's labels, then its properties, then its name (decision 0068). */
export function suggestedTitle(result: NormalizedImport): string {
  const fromFile = result.program?.title.trim();
  const fromProperties = result.document?.title?.trim();
  const fromName = result.source.fileName.replace(/\.(xlsx|docx)$/i, '').replace(/[_]+/g, ' ').trim();
  return (fromFile || fromProperties || fromName).slice(0, 160);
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

export function issueActions(issue: ImportIssue): ImportAction[] {
  if (isAlternativeChain(issue)) return ['accept', 'separate'];
  if (issue.code === 'LOAD_UNIT_UNKNOWN') return [];
  const actions: ImportAction[] = [];
  if (issue.proposal && ['RIR_DATE_CONVERTED', 'PER_SET_TARGETS_AMBIGUOUS', 'EXERCISE_ALTERNATIVE'].includes(issue.code)) actions.push('accept');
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
function apply(program: ProgramDraft, parsed: ProgramDraft, result: NormalizedImport, items: Map<string, SourceItem>, issue: ImportIssue, decision: ImportDecision,
  merged: Map<string, string>): { program: ProgramDraft; outcome: string } | { error: string } {
  const target = issue.target ? locate(program, issue.target.exerciseId) : null;
  switch (decision.action) {
    case 'exclude':
      return { program, outcome: `Left out${decision.reason?.trim() ? `: ${decision.reason.trim()}` : ''}` };
    case 'keep':
      return { program, outcome: 'Kept as read' };
    case 'separate': {
      if (!target) return { error: 'This exercise is no longer in the program.' };
      const group = target.exercise.groupId;
      target.section.exercises.forEach((e) => { if (group && e.groupId === group) e.groupId = null; });
      return { program, outcome: 'Kept as separate exercises' };
    }
    case 'accept': {
      if (issue.code === 'RIR_DATE_CONVERTED') {
        const m = /(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/.exec(issue.proposal ?? '');
        if (!m || !target) return { error: 'There’s no suggestion to use.' };
        target.exercise.prescription.targets.forEach((t) => { t.rir = { min: Number(m[1]), max: Number(m[2]) }; });
        return { program, outcome: `RIR ${m[1]}-${m[2]}` };
      }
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
          merged.set(partner.id, target.exercise.name);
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
  let program: ProgramDraft | null = parsed ? structuredClone(parsed) : null;
  if (program) {
    program.title = review.title.trim();
    const all = [...program.sharedSections, ...program.weeks.flatMap((w) => w.days.flatMap((d) => d.sections))];
    all.forEach((s) => s.exercises.forEach((e) => e.prescription.targets.forEach((t) => { t.load = withUnit(t.load, review.loadUnit); })));
  }

  // Alternatives first: merging removes rows, which later edits must not depend on.
  const order = [...result.issues].sort((a, b) => Number(isAlternativeChain(b)) - Number(isAlternativeChain(a)));
  const reviewed = new Map<string, ReviewedIssue>();
  // Exercises folded into another as an alternative: their own issues no longer apply.
  const merged = new Map<string, string>();
  for (const issue of order) {
    const actions = issueActions(issue);
    const decision = decisions.get(issue.id) ?? null;
    const base = { issue, actions, decision, error: null, outcome: null };
    if (aboutPastResults(issue, items)) { reviewed.set(issue.id, { ...base, state: 'not_needed', outcome: PAST_RESULTS }); continue; }
    if (issue.code === 'LOAD_UNIT_UNKNOWN') { reviewed.set(issue.id, { ...base, state: 'resolved', outcome: `Loads without a unit use ${review.loadUnit}` }); continue; }
    const into = issue.target ? merged.get(issue.target.exerciseId) : undefined;
    if (into) { reviewed.set(issue.id, { ...base, state: 'not_needed', outcome: `Now an alternative to ${into}, which keeps its own targets.` }); continue; }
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
    const outcome = apply(program, parsed, result, items, issue, decision, merged);
    if ('error' in outcome) reviewed.set(issue.id, { ...base, state: fallback, error: outcome.error });
    else { program = outcome.program; reviewed.set(issue.id, { ...base, state: 'resolved', outcome: outcome.outcome }); }
  }

  const issues = result.issues.map((issue) => reviewed.get(issue.id)!);
  const sessions = result.history.sessions;
  return {
    issues,
    open: issues.filter((i) => i.state === 'open').length,
    program: program ? ProgramDraft.parse(program) : null,
    leftOut: { sessions: sessions.length, sets: sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.length, 0), 0) },
  };
}

/** The reviewed program as a new draft: fresh ids (the database needs uuids), dates kept. */
export function draftForSave(reviewed: ReviewResult, newId?: () => string): ProgramDraft | null {
  if (!reviewed.program || reviewed.open > 0) return null;
  return copyProgramDraft(reviewed.program, newId, { keepDates: true });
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
