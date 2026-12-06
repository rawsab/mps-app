import { z } from 'zod';
import { Effort, Load } from '../measurements/load';
import { NumericRange, RirRange, RpeRange } from '../measurements/range';

/**
 * Canonical program document (roadmap §7). Both the Program and Grid editors and import
 * normalization target this contract. It holds prescriptions only — results live elsewhere.
 *
 * Drafts may be incomplete (e.g. an imported structure with no set count yet);
 * `validateForPublish` applies the stricter publish rules.
 */
export const PROGRAM_DRAFT_SCHEMA_VERSION = 1 as const;

export const ServiceKind = z.enum(['personal_training', 'mesocycle', 'nutrition']);
export type ServiceKind = z.infer<typeof ServiceKind>;

const Id = z.string().min(1);

/** Up to 8 muscle group names per exercise ("Quads", "Glutes"). */
export const MuscleList = z.array(z.string().trim().min(1).max(60)).max(8);

export const SetTarget = z.object({
  effort: Effort.nullable(),
  load: Load.nullable(),
  rir: RirRange.nullable(),
  rpe: RpeRange.nullable(),
  /** Free-text annotations kept verbatim, e.g. "drop set". */
  annotations: z.array(z.string()),
});
export type SetTarget = z.infer<typeof SetTarget>;

export const ExercisePrescription = z
  .object({
    /** Number of working sets. "2-3" is a range; null means not yet prescribed. */
    setCount: NumericRange.nullable(),
    /** One entry applies to every set; otherwise one entry per set up to setCount.max. */
    targets: z.array(SetTarget),
  })
  .superRefine((p, ctx) => {
    if (p.targets.length > 1 && p.setCount && p.targets.length !== p.setCount.max) {
      ctx.addIssue({ code: 'custom', message: 'Per-set targets must match the maximum set count' });
    }
  });
export type ExercisePrescription = z.infer<typeof ExercisePrescription>;

export const Exercise = z.object({
  id: Id,
  /** Stable across revisions so history and progress can follow the same movement. */
  logicalKey: Id,
  name: z.string(),
  /** Explicit alternatives; "A or B" is one slot, not two required exercises (FR-05). */
  alternatives: z.array(z.object({ id: Id, name: z.string().min(1) })),
  groupId: z.string().nullable(),
  demoUrl: z.url().nullable(),
  /**
   * Muscle groups this exercise trains. Each logged set counts once for every listed muscle in
   * mesocycle set totals (decision 0021). Optional for documents saved before muscles existed.
   */
  muscles: MuscleList.optional().default([]),
  prescription: ExercisePrescription,
  notes: z.string(),
});
export type Exercise = z.infer<typeof Exercise>;

export const SectionKind = z.enum(['preparation', 'main', 'cooldown', 'other']);

export const Section = z.object({
  id: Id,
  kind: SectionKind,
  title: z.string(),
  instructions: z.string(),
  exercises: z.array(Exercise),
});
export type Section = z.infer<typeof Section>;

export const WorkoutDay = z.object({
  id: Id,
  /** Legacy storage key for optional Focus. Day numbering is derived from position. */
  label: z.string(),
  /** Optional scheduled date (ISO yyyy-mm-dd). Without it, days are sequence-only (FR-03). */
  scheduledDate: z.iso.date().nullable(),
  /** Show this day's exercises in named sections (FR-05, decision 0078). Missing means off. */
  useSections: z.boolean().optional(),
  /** A note for the client about this day; it shows in their view and in the client copy (decision 0103). Missing means none. */
  notes: z.string().max(5000).optional(),
  sections: z.array(Section),
});
export type WorkoutDay = z.infer<typeof WorkoutDay>;

export const ProgramWeek = z.object({
  id: Id,
  index: z.number().int().positive(),
  label: z.string(),
  startDate: z.iso.date().nullable(),
  days: z.array(WorkoutDay),
});
export type ProgramWeek = z.infer<typeof ProgramWeek>;

/**
 * Documents saved before decision 0078 kept "Use sections" on the week. Each day without its own
 * setting takes the week's; the week key is then dropped by the object schema.
 */
function inheritWeekSections(week: unknown) {
  if (!week || typeof week !== 'object' || !('useSections' in week) || !Array.isArray((week as { days?: unknown }).days)) return week;
  const { useSections, days, ...rest } = week as { useSections: unknown; days: unknown[] };
  return { ...rest, days: days.map((day) => day && typeof day === 'object' && !('useSections' in day) ? { ...day, useSections } : day) };
}

export const Resource = z.object({
  id: Id,
  title: z.string().min(1),
  body: z.string(),
  url: z.url().nullable(),
});

export const ProgramDraft = z.object({
  schemaVersion: z.literal(PROGRAM_DRAFT_SCHEMA_VERSION),
  service: ServiceKind,
  /** Mesocycle Program Style uses title; theme is optional for older documents. */
  title: z.string(),
  programTheme: z.string().max(240).optional(),
  /** Show the client Per side, Load mode and Unit folded into Reps / time and Load (decision 0079). */
  compactLoad: z.boolean().optional(),
  /** The weeks repeat until the coach stops the program; the client starts a new cycle each time (decision 0100). */
  repeats: z.boolean().optional(),
  /** Sections that apply across days, such as a warm-up or mobility circuit. */
  sharedSections: z.array(Section),
  weeks: z.array(z.preprocess(inheritWeekSections, ProgramWeek)),
  resources: z.array(Resource),
  coachNotes: z.string(),
});
export type ProgramDraft = z.infer<typeof ProgramDraft>;

export type PublishProblem = { path: string; message: string };

/** Publish requires a complete, client-usable program; drafts do not. */
export function validateForPublish(draft: ProgramDraft): PublishProblem[] {
  const problems: PublishProblem[] = [];
  if (draft.title.trim() === '') problems.push({ path: 'title', message: draft.service === 'mesocycle' ? 'Program needs a style' : 'Program needs a title' });
  if (draft.service === 'nutrition') {
    problems.push({ path: 'service', message: 'Nutrition uses nutrition targets, not a workout program' });
  }
  if (draft.weeks.length === 0) problems.push({ path: 'weeks', message: 'Program needs at least one week' });
  const sections = (items: Section[], parent: string) => items.forEach((section, s) => {
    const path = `${parent}.${s}`;
    if (!section.title.trim()) problems.push({ path: `${path}.title`, message: 'Section needs a name' });
    section.exercises.forEach((exercise, e) => {
      const exercisePath = `${path}.exercises.${e}`;
      if (!exercise.name.trim()) problems.push({ path: `${exercisePath}.name`, message: 'Exercise needs a name' });
      const name = exercise.name.trim() || 'Unnamed exercise';
      if (!exercise.prescription.setCount) problems.push({ path: exercisePath, message: `${name}: set count is missing` });
      if (!exercise.prescription.targets.length) problems.push({ path: exercisePath, message: `${name}: no target` });
    });
  });
  sections(draft.sharedSections, 'sharedSections');
  draft.weeks.forEach((week, w) => week.days.forEach((day, d) => {
    const path = `weeks.${w}.days.${d}`;
    sections(day.sections, `${path}.sections`);
  }));
  return problems;
}
