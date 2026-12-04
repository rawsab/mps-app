import { shiftDate, type NutritionData } from './nutrition';
import type { NutritionProgramSummary, NutritionWeek } from './nutritionProgram';
import type { ProgramDraft } from './programs/contract';
import { dayHeading, weekTitle } from './programs/labels';
import { isExerciseLogged, type TrainingSession } from './training/volume';

// Client Home to-dos and progress (FR-03, decision 0042). Pure, so Home and tests share one rule.

/** The non-archived nutrition program whose dates cover `today`. */
export function activeNutritionProgram<T extends Pick<NutritionProgramSummary, 'archived_at' | 'start_date' | 'week_count'>>(programs: T[], today: string): T | undefined {
  return programs.find((p) => !p.archived_at && p.start_date <= today && shiftDate(p.start_date, p.week_count * 7 - 1) >= today);
}

/**
 * Today's daily entry: today's weigh-in and yesterday's calories (consumed and output), so the
 * weigh-in date and the activity date stay distinct. Null values are unanswered, never zero.
 */
export function dailyNutritionStatus(data: Pick<NutritionData, 'today' | 'weights' | 'entries'>) {
  const weighed = data.weights.some((w) => w.measured_on === data.today && w.weight !== null);
  const logged = data.entries.some((n) => n.activity_on === shiftDate(data.today, -1) && n.intake !== null && n.output !== null);
  return { weighed, logged, done: weighed && logged };
}

type Located = { weekId: string; dayId: string; weekIndex: number; label: string; exercises: number; logged: number };

/**
 * The workout to do next. Without a calendar, "next" follows the program order:
 * - a started workout first;
 * - else one finished today (shown as done, so the to-do doesn't jump ahead the moment it's done);
 * - else the first day not yet completed or skipped.
 * Exercises count the day's own exercises (not shared warm-ups), from the logged snapshot when there is
 * one, and use the day view's rule for a logged exercise.
 */
export type NextWorkout =
  | (Located & { state: 'in_progress' | 'not_started' | 'done_today' })
  | { state: 'complete' }
  | null;

export function nextWorkout(program: ProgramDraft, sessions: readonly TrainingSession[], today: string): NextWorkout {
  const byDay = new Map(sessions.map((s) => [s.dayId, s]));
  const days = program.weeks.flatMap((week, w) => week.days.map((day, d) => {
    const session = byDay.get(day.id) ?? null;
    const prescribed = session?.day ?? day;
    const exercises = prescribed.sections.flatMap((s) => s.exercises);
    const logged = exercises.filter((e) => isExerciseLogged(e, session?.sets ?? [])).length;
    return {
      session,
      located: { weekId: week.id, dayId: day.id, weekIndex: w, label: `${weekTitle(program, week, w)} · ${dayHeading(day, d)}`, exercises: exercises.length, logged },
    };
  }));
  if (days.length === 0) return null;
  const started = days.find((d) => d.session?.status === 'in_progress');
  if (started) return { ...started.located, state: 'in_progress' };
  const finishedToday = days.filter((d) => d.session?.status === 'completed' && d.session.performedOn === today).at(-1);
  if (finishedToday) return { ...finishedToday.located, state: 'done_today' };
  const next = days.find((d) => !d.session);
  return next ? { ...next.located, state: 'not_started' } : { state: 'complete' };
}

/** "Week 3 of 6 · 11 of 24 workouts": completed days only; skipped days count as passed, not done. */
export function trainingProgress(program: ProgramDraft, sessions: readonly TrainingSession[], today: string) {
  const total = program.weeks.reduce((n, week) => n + week.days.length, 0);
  const completed = sessions.filter((s) => s.status === 'completed').length;
  const next = nextWorkout(program, sessions, today);
  const week = next && next.state !== 'complete' ? next.weekIndex + 1 : program.weeks.length;
  return { week, weekCount: program.weeks.length, completed, total };
}

// ---------------------------------------------------------------------------------------------
// This week on Home (decision 0074). Weeks start on Monday in the client's time zone.

export type Tally = { done: number; planned: number };
export type WeekDay = {
  date: string;
  /** Workouts completed, the daily nutrition entry and meetings attended on this date. */
  done: number;
  /** Meetings still scheduled on this date, shown as upcoming. */
  scheduled: number;
};
export type WeekPlan = {
  days: WeekDay[];
  /** Null when the client has no such plan this week. */
  workouts: Tally | null; checkIns: Tally | null; meetings: Tally | null;
  /** Everything done this week over everything planned for the whole week, 0 to 100; null when nothing is planned. */
  percent: number | null;
};
export type WeekMeeting = { date: string; status: 'scheduled' | 'completed' | 'cancelled' | 'late_cancelled' | 'no_show' };

/**
 * The share of this week's plan that's done.
 * - Workouts: the program week the client is on is the plan; completions dated this week count, up to that many.
 * - Check-ins: one daily nutrition entry per date a nutrition program covers. A date's entry is done with
 *   that date's weigh-in and the previous date's calories (consumed and output), as on the to-do.
 * - Meetings: every meeting this week except cancelled ones. Only attended ones are done; no-shows and
 *   late cancellations stay missed.
 */
export function weekPlan(input: {
  weekStart: string;
  mesocycle?: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string } | undefined;
  nutrition?: { programs: Pick<NutritionProgramSummary, 'archived_at' | 'start_date' | 'week_count'>[]; weights: Pick<NutritionData['weights'][number], 'measured_on' | 'weight'>[]; entries: Pick<NutritionData['entries'][number], 'activity_on' | 'intake' | 'output'>[] } | undefined;
  meetings?: readonly WeekMeeting[] | undefined;
}): WeekPlan {
  const dates = Array.from({ length: 7 }, (_, i) => shiftDate(input.weekStart, i));
  const days: WeekDay[] = dates.map((date) => ({ date, done: 0, scheduled: 0 }));
  const at = (date: string) => days.find((d) => d.date === date);

  let workouts: Tally | null = null;
  if (input.mesocycle) {
    const { program, sessions, today } = input.mesocycle;
    const completed = sessions.filter((s) => s.status === 'completed' && s.performedOn && dates.includes(s.performedOn));
    for (const s of completed) at(s.performedOn!)!.done += 1;
    const next = nextWorkout(program, sessions, today);
    const planned = next && next.state !== 'complete' ? program.weeks[next.weekIndex]!.days.length : completed.length;
    if (planned > 0) workouts = { done: Math.min(completed.length, planned), planned };
  }

  let checkIns: Tally | null = null;
  if (input.nutrition) {
    const { programs, weights, entries } = input.nutrition;
    const covered = dates.filter((date) => activeNutritionProgram(programs, date));
    const done = covered.filter((date) => weights.some((w) => w.measured_on === date && w.weight !== null)
      && entries.some((n) => n.activity_on === shiftDate(date, -1) && n.intake !== null && n.output !== null));
    for (const date of done) at(date)!.done += 1;
    if (covered.length) checkIns = { done: done.length, planned: covered.length };
  }

  let meetings: Tally | null = null;
  const thisWeek = (input.meetings ?? []).filter((m) => dates.includes(m.date) && m.status !== 'cancelled');
  for (const m of thisWeek) {
    if (m.status === 'completed') at(m.date)!.done += 1;
    if (m.status === 'scheduled') at(m.date)!.scheduled += 1;
  }
  if (thisWeek.length) meetings = { done: thisWeek.filter((m) => m.status === 'completed').length, planned: thisWeek.length };

  const tallies = [workouts, checkIns, meetings].filter((t): t is Tally => t !== null);
  const planned = tallies.reduce((n, t) => n + t.planned, 0);
  const done = tallies.reduce((n, t) => n + t.done, 0);
  return { days, workouts, checkIns, meetings, percent: planned ? Math.round((done / planned) * 100) : null };
}

/** Average daily calories consumed on this week's dates up to today. Unlogged days are left out, never counted as zero. */
export function weekCalories(entries: readonly Pick<NutritionData['entries'][number], 'activity_on' | 'intake'>[], weekStart: string, today: string) {
  const through = shiftDate(weekStart, 6) < today ? shiftDate(weekStart, 6) : today;
  const logged = entries.filter((n) => n.activity_on >= weekStart && n.activity_on <= through && n.intake !== null);
  return { days: logged.length, average: logged.length ? Math.round(logged.reduce((sum, n) => sum + n.intake!, 0) / logged.length) : null };
}

/**
 * Weekly average weights so far (a week needs 3 weigh-ins, as in the spreadsheet), the latest last.
 * `change` is the latest against the first shown; null with fewer than two.
 */
export function weightTrend(weeks: readonly Pick<NutritionWeek, 'from' | 'average'>[], today: string, limit = 8) {
  const points = weeks.filter((w) => w.from <= today && w.average.average !== null).slice(-limit).map((w) => ({ from: w.from, value: w.average.average! }));
  const latest = points.at(-1) ?? null;
  return { points, latest, change: latest && points.length > 1 ? latest.value - points[0]!.value : null };
}

/** "Good morning" before noon, "Good afternoon" until 6 PM, else "Good evening", at `time` ("HH:MM"). */
export function greeting(time: string) {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
