import { describe, expect, it } from 'vitest';
import { programMap, recentWorkouts, timelineMarker, weeklySets, weekMuscleVolume, workoutExercises } from '@/domain/training/dashboard';
import { ProgramDraft, type Exercise } from '@/domain/programs/contract';
import type { LoggedSet, SessionStatus, TrainingSession } from '@/domain/training/volume';

const exercise = (id: string, sets: number, muscles: string[]): Exercise => ({
  id, logicalKey: id, name: id, alternatives: [], groupId: null, demoUrl: null, muscles, notes: '',
  prescription: { setCount: { min: sets, max: sets }, targets: [{ effort: null, load: null, rir: null, rpe: null, annotations: [] }] },
});
const day = (id: string, label: string, exercises: Exercise[]) => ({ id, label, scheduledDate: null, sections: [{ id: `${id}-s`, kind: 'main' as const, title: 'Main', instructions: '', exercises }] });

const program = ProgramDraft.parse({
  schemaVersion: 1, service: 'mesocycle', title: 'Block', coachNotes: '', resources: [], sharedSections: [],
  weeks: [
    { id: 'w1', index: 1, label: '', startDate: null, days: [day('d1', 'Push', [exercise('press', 3, ['Chest', 'Triceps'])]), day('d2', 'Pull', [exercise('row', 4, ['Back'])])] },
    { id: 'w2', index: 2, label: '', startDate: null, days: [day('d3', 'Push', [exercise('press2', 3, ['Chest'])]), day('d4', 'Pull', [exercise('row2', 2, ['Back'])])] },
  ],
});

const set = (exerciseId: string, setNumber: number, muscles: string[], reps: number | null = 8): LoggedSet => ({
  id: `${exerciseId}-${setNumber}`, exerciseId, setNumber, loadMode: 'external', loadValue: 100, loadUnit: 'lb', reps, muscles, updatedAt: '', updatedByStaff: false,
});
const session = (dayId: string, status: SessionStatus, performedOn: string | null, sets: LoggedSet[] = [], completedAt: string | null = null): TrainingSession => ({
  id: `s-${dayId}`, cycle: 1, dayId, revisionId: 'r1', status, performedOn, startedAt: '', completedAt, notes: '', updatedAt: '', updatedByStaff: false,
  day: program.weeks.flatMap((w) => w.days).find((d) => d.id === dayId)!, sets, feedback: [], swaps: [],
});
const today = '2026-11-18';

describe('program map', () => {
  it('marks each day and the week of the next workout', () => {
    const map = programMap(program, [session('d1', 'completed', '2026-11-16'), session('d2', 'skipped', null)], today);
    expect(map.map((w) => w.current)).toEqual([false, true]);
    expect(map[0]!.days.map((d) => d.state)).toEqual(['completed', 'skipped']);
    expect(map[1]!.days).toEqual([{ id: 'd3', label: 'Day 1 · Push', state: 'next' }, { id: 'd4', label: 'Day 2 · Pull', state: 'open' }]);
  });

  it('shows a started workout as in progress and nothing as next', () => {
    const map = programMap(program, [session('d2', 'in_progress', today)], today);
    expect(map[0]!.days.map((d) => d.state)).toEqual(['open', 'in_progress']);
    expect(map[0]!.current).toBe(true);
  });
});

describe('sets per muscle in a week', () => {
  it('adds planned and logged sets across the week’s days, most worked first', () => {
    const volume = weekMuscleVolume(program, [session('d1', 'completed', '2026-11-16', [set('press', 1, ['Chest', 'Triceps']), set('press', 2, ['Chest', 'Triceps']), set('press', 3, ['Chest', 'Triceps'], null)])], 0);
    expect(volume.map((m) => [m.name, m.planned, m.logged])).toEqual([['Chest', 3, 2], ['Triceps', 3, 2], ['Back', 4, 0]]);
    expect(weekMuscleVolume(program, [], 5)).toEqual([]);
  });
});

describe('weekly sets', () => {
  it('counts sets with reps in workouts dated in each week, oldest first', () => {
    const sessions = [
      session('d1', 'completed', '2026-11-16', [set('press', 1, []), set('press', 2, [], null)]),
      session('d2', 'completed', '2026-11-12', [set('row', 1, []), set('row', 2, [])]),
      session('d3', 'in_progress', null, [set('press2', 1, [])]),
    ];
    expect(weeklySets(sessions, '2026-11-16', 3)).toEqual([
      { weekStart: '2026-11-02', sets: 0 }, { weekStart: '2026-11-09', sets: 2 }, { weekStart: '2026-11-16', sets: 1 },
    ]);
  });
});

describe('timeline marker', () => {
  it('points at the workout in progress before the next one', () => {
    expect(timelineMarker(programMap(program, [session('d1', 'completed', '2026-11-16'), session('d3', 'in_progress', today)], today)))
      .toEqual({ weekIndex: 1, dayIndex: 0, label: 'Day 1 · Push' });
    expect(timelineMarker(programMap(program, [session('d1', 'completed', '2026-11-16')], today))).toEqual({ weekIndex: 0, dayIndex: 1, label: 'Day 2 · Pull' });
  });

  it('is null once every workout is done', () => {
    const all = ['d1', 'd2', 'd3', 'd4'].map((id) => session(id, 'completed', '2026-11-16'));
    expect(timelineMarker(programMap(program, all, today))).toBeNull();
  });
});

describe('workout exercises', () => {
  it('lists the day’s exercises with set counts and whether each is logged', () => {
    const logged = session('d1', 'in_progress', today, [set('press', 1, []), set('press', 2, []), set('press', 3, [])]);
    expect(workoutExercises(program, [logged], 'd1')).toEqual([{ id: 'press', name: 'press', sets: 3, logged: true }]);
    expect(workoutExercises(program, [], 'd2')).toEqual([{ id: 'row', name: 'row', sets: 4, logged: false }]);
    expect(workoutExercises(program, [], 'missing')).toEqual([]);
  });
});

describe('recent workouts', () => {
  it('lists completed workouts, latest first', () => {
    const recent = recentWorkouts(program, [
      session('d1', 'completed', '2026-11-16', [set('press', 1, [])], '2026-11-16T10:00:00Z'),
      session('d2', 'completed', '2026-11-16', [], '2026-11-16T18:00:00Z'),
      session('d3', 'in_progress', today),
    ]);
    expect(recent).toEqual([
      { sessionId: 's-d2', weekId: 'w1', dayId: 'd2', label: 'Week 1 · Day 2 · Pull', performedOn: '2026-11-16', sets: 0 },
      { sessionId: 's-d1', weekId: 'w1', dayId: 'd1', label: 'Week 1 · Day 1 · Push', performedOn: '2026-11-16', sets: 1 },
    ]);
  });
});
