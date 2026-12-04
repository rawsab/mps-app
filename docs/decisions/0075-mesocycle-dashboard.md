# 0075 — Client Mesocycle dashboard

Date: 2026-12-04 · Status: implemented on branch `client-home-widgets` (owner request), manual UI checks pending · Builds on 0042, 0051 and 0074

`/mesocycle` was a program list. With a current mesocycle it's now a dashboard built from the widgets in 0074, like the PT dashboard (0052). Without one it's the list, as before. No migration.

## Layout

1. Header: Mesocycle, with the program title and theme.
2. One box (owner redesign, 2026-12-04: the first version's separate cards left too much empty space):
   - **Next workout**: the to-do's rule (`nextWorkout`, 0042). Start, Continue or View workout (gold except View), a Spreadsheet link, and a bar of exercises logged while in progress. A finished program says so.
   - Beside it from `lg` (below it on phones), three numbers: **Program week** (with workouts completed out of all), **This week** (workouts this calendar week against the program week the client is on, as on Home's Training card, 0074) and **Sets this week** (sets with reps in workouts dated this week, and last week's count).
3. **Week by week** (renamed from "Your program", too close to "Your programs"): each week one bar split into its days (owner's choice over day pills): completed (gold), in progress (faded gold), next (gold outline), skipped (dashed), not started (grey), with "3/6" done at the end and the current week's name in gold. Each segment links to its day with a 40px tall target; its name says the week, day and state. A key follows. `DaySegments.tsx` holds the marks; Home's Training card shows the current week the same way.
4. **Sets per muscle** for the week the client is on: logged out of planned, as bars, most worked first (sets logged, then planned). The top 6 show (owner); **Show all N muscles** opens a dialog with the rest. Logged days use their session's snapshot, as the day view's Set totals do.
6. **Recent workouts**: the last 5 completed, newest first by date, each opening its day.
7. **Your programs**: the existing list (now `ProgramsPanel`, shared with the list page).

## Rules

Pure functions in `src/domain/training/dashboard.ts` (`tests/domain/mesocycleDashboard.test.ts`): `programMap`, `weekMuscleVolume`, `setsByWeek`, `recentWorkouts`. A set counts once it has reps (`isPerformed`), as everywhere else.

## Verification

- `pnpm verify` passes (503 tests, 5 new). One round of screenshots at 1280px and 390px (owner approved) led to the redesign; the fixes after it weren't rechecked in a browser.
