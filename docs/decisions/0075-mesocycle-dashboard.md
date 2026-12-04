# 0075 — Client Mesocycle dashboard

Date: 2026-12-04 · Status: implemented on branch `client-home-widgets` (owner request), manual UI checks pending · Builds on 0042, 0051 and 0074

`/mesocycle` was a program list. With a current mesocycle it's now a dashboard built from the widgets in 0074, like the PT dashboard (0052). Without one it's the list, as before. No migration.

## Layout

1. Header: Mesocycle, with the program title and theme.
2. **Next workout**: the to-do's rule (`nextWorkout`, 0042). Start, Continue or View workout (gold except View), a Spreadsheet link, and a bar of exercises logged while in progress. A finished program says so.
3. Stat cards (no links; they're on their page):
   - **Program**: "Week 3 of 6", a ring of workouts completed out of all.
   - **This week**: workouts this calendar week against the program week the client is on, the same count as Home's Training card (0074).
   - **Sets this week**: sets with reps in workouts dated this week, with last week's count and the change in text colour.
4. **Your program at a glance**: each week a row of day pills (D1, D2 …): completed (gold fill and ✓), in progress (gold outline and dot), next (gold tint), skipped (dashed, –), not started. The current week's row is tinted. Each pill opens that day; its name says the week, day and state. A legend follows, since colour isn't the only mark.
5. **Sets per muscle** for the week the client is on: logged out of planned, as bars, most planned first. Logged days use their session's snapshot, as the day view's Set totals do.
6. **Recent workouts**: the last 5 completed, newest first by date, each opening its day.
7. **Your programs**: the existing list (now `ProgramsPanel`, shared with the list page).

## Rules

Pure functions in `src/domain/training/dashboard.ts` (`tests/domain/mesocycleDashboard.test.ts`): `programMap`, `weekMuscleVolume`, `setsByWeek`, `recentWorkouts`. A set counts once it has reps (`isPerformed`), as everywhere else.

## Verification

- `pnpm verify` passes (503 tests, 5 new). No browser checks.
