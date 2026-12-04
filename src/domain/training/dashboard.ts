import { shiftDate } from '../nutrition';
import type { ProgramDraft } from '../programs/contract';
import { dayHeading, weekTitle } from '../programs/labels';
import { nextWorkout } from '../clientHome';
import { dayVolume, isExerciseLogged, isPerformed, type MuscleVolume, type TrainingSession } from './volume';

// The client's Mesocycle dashboard (decision 0075). Pure, so the page and tests share one rule.

export type MapDayState = 'completed' | 'skipped' | 'in_progress' | 'next' | 'open';
export type MapWeek = {
  id: string; title: string;
  /** The week the next workout is in. */
  current: boolean;
  days: { id: string; label: string; state: MapDayState }[];
};

/** Every program week with each day's state. "Next" is the to-do's next workout, so the map and Home agree. */
export function programMap(program: ProgramDraft, sessions: readonly TrainingSession[], today: string): MapWeek[] {
  const byDay = new Map(sessions.map((s) => [s.dayId, s]));
  const next = nextWorkout(program, sessions, today);
  const nextDay = next && next.state === 'not_started' ? next.dayId : null;
  const currentWeek = next && next.state !== 'complete' ? next.weekIndex : -1;
  return program.weeks.map((week, w) => ({
    id: week.id, title: weekTitle(program, week, w), current: w === currentWeek,
    days: week.days.map((day, d) => {
      const status = byDay.get(day.id)?.status;
      return { id: day.id, label: dayHeading(day, d), state: status ?? (day.id === nextDay ? 'next' : 'open') };
    }),
  }));
}

/**
 * Planned and logged sets per muscle across one program week, most worked first (sets logged, then
 * planned). A logged day uses its session's snapshot, as the day view does.
 */
export function weekMuscleVolume(program: ProgramDraft, sessions: readonly TrainingSession[], weekIndex: number): MuscleVolume[] {
  const week = program.weeks[weekIndex];
  if (!week) return [];
  const byDay = new Map(sessions.map((s) => [s.dayId, s]));
  const totals = new Map<string, MuscleVolume>();
  for (const day of week.days) {
    const session = byDay.get(day.id);
    for (const muscle of dayVolume(session?.day ?? day, session?.sets ?? []).muscles) {
      const total = totals.get(muscle.key) ?? { ...muscle, planned: 0, logged: 0 };
      total.planned += muscle.planned;
      total.logged += muscle.logged;
      totals.set(muscle.key, total);
    }
  }
  return [...totals.values()].sort((a, b) => b.logged - a.logged || b.planned - a.planned || a.name.localeCompare(b.name));
}

/** Sets done (with reps) in workouts dated in each of `count` weeks, oldest first, ending with the week starting `weekStart`. */
export function weeklySets(sessions: readonly TrainingSession[], weekStart: string, count = 6): { weekStart: string; sets: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const from = shiftDate(weekStart, (i - count + 1) * 7);
    const sets = sessions
      .filter((s) => s.performedOn && s.performedOn >= from && s.performedOn <= shiftDate(from, 6))
      .reduce((n, s) => n + s.sets.filter(isPerformed).length, 0);
    return { weekStart: from, sets };
  });
}

/** Where "You are here" points on the timeline: the workout in progress, else the next one; null when the program is done. */
export function timelineMarker(weeks: readonly MapWeek[]): { weekIndex: number; dayIndex: number; label: string } | null {
  for (const state of ['in_progress', 'next'] as const) {
    for (const [weekIndex, week] of weeks.entries()) {
      const dayIndex = week.days.findIndex((d) => d.state === state);
      if (dayIndex >= 0) return { weekIndex, dayIndex, label: week.days[dayIndex]!.label };
    }
  }
  return null;
}

/** A workout's own exercises (not shared warm-ups) with their set counts, from the logged snapshot once started. */
export function workoutExercises(program: ProgramDraft, sessions: readonly TrainingSession[], dayId: string) {
  const session = sessions.find((s) => s.dayId === dayId);
  const day = session?.day ?? program.weeks.flatMap((w) => w.days).find((d) => d.id === dayId);
  if (!day) return [];
  return day.sections.flatMap((section) => section.exercises).map((exercise) => ({
    id: exercise.id, name: exercise.name.trim() || 'Unnamed exercise',
    sets: exercise.prescription.setCount?.max ?? null,
    logged: isExerciseLogged(exercise, session?.sets ?? []),
  }));
}

export type RecentWorkout = { sessionId: string; weekId: string; dayId: string; label: string; performedOn: string | null; sets: number };

/** Completed workouts, latest first (by date, then by when they were finished). */
export function recentWorkouts(program: ProgramDraft, sessions: readonly TrainingSession[], limit = 5): RecentWorkout[] {
  const where = new Map(program.weeks.flatMap((week, w) => week.days.map((day, d) => [day.id, { weekId: week.id, label: `${weekTitle(program, week, w)} · ${dayHeading(day, d)}` }] as const)));
  return sessions
    .filter((s) => s.status === 'completed' && where.has(s.dayId))
    .sort((a, b) => (b.performedOn ?? '').localeCompare(a.performedOn ?? '') || (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
    .slice(0, limit)
    .map((s) => ({ sessionId: s.id, dayId: s.dayId, ...where.get(s.dayId)!, performedOn: s.performedOn, sets: s.sets.filter(isPerformed).length }));
}
