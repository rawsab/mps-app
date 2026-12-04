# 0075 — Client Mesocycle dashboard

Date: 2026-12-04 · Status: implemented on branch `client-home-widgets` (owner request), manual UI checks pending · Builds on 0042, 0051 and 0074

`/mesocycle` was a program list. With a current mesocycle it's now a dashboard built from the widgets in 0074, like the PT dashboard (0052). Without one it's the list, as before. No migration.

## Layout

1. Header: Mesocycle, with the program title and theme.
2. **Next workout**: the to-do's rule (`nextWorkout`, 0042), with a bar of exercises logged while in progress. A finished program says so. From `lg`, the workout's first 5 exercises fill the right column (`workoutExercises`: its own exercises, from the logged snapshot once started), with a check on logged ones and "+N more". Start, Continue or View workout (gold except View) and Spreadsheet sit at the bottom of the box (owner): after the exercises on phones, level with the end of the list from `lg`.
3. Three compact tiles in their own row (owner, 2026-12-04, after trying one combined box), each with a different picture:
   - **Program week**: "3 / 5", "15 of 30 workouts done", a small ring of workouts done.
   - **This week**: workouts this calendar week against the program week the client is on (as Home's Training card, 0074), with a square per day of that program week in the Week by week colours.
   - **Sets this week**: sets with reps in workouts dated this week, and the change from last week as a red or green label with an arrow (`ChangeLabel`; owner asked for red/green here). Six small columns show the last 6 weeks (`weeklySets`), this week in gold.
4. **Week by week** (renamed from "Your program", too close to "Your programs"): the whole program as one timeline (owner's choice over a week-by-day grid and chunky week rows): every workout a 16px segment, small gaps within a week, and a wide gap with a thin divider between weeks (owner), each week as wide as its day count. Colours: completed (gold), in progress (faded gold), next (gold outline), skipped (dashed), not started (grey). Under each week its name and "4/6" (gold for the current week). A gold caret and "You are here · Day 5 · Pull" mark the workout in progress, else the next one (`timelineMarker`). Hovering a segment shows a tooltip; each opens its day. On phones, where a day is a few pixels wide, a tap opens the week's first unfinished day. Segments keep at least 6px and each week is wide enough for its full label (never cut off with …); a longer program scrolls sideways with the current week in view, and the side with more to see fades out (a CSS mask, so it suits either theme). No key (owner removed it): each segment's tooltip and accessible name give its state. `DaySegments.tsx` holds the marks and the timeline; Home's Training card shows the current week as segments.
5. **Sets per muscle** for the week the client is on: logged out of planned, as bars, most worked first (sets logged, then planned). The top 6 show (owner); **Show all N muscles** opens a dialog with the rest. Logged days use their session's snapshot, as the day view's Set totals do.
6. **Recent workouts**: the last 5 completed, newest first by date, each opening its day.
7. **Your programs**: the existing list (now `ProgramsPanel`, shared with the list page).

## Rules

Pure functions in `src/domain/training/dashboard.ts` (`tests/domain/mesocycleDashboard.test.ts`): `programMap`, `weekMuscleVolume`, `weeklySets`, `timelineMarker`, `workoutExercises`, `recentWorkouts`. A set counts once it has reps (`isPerformed`), as everywhere else.

## Verification

- `pnpm verify` passes (503 tests, 5 new). One round of screenshots at 1280px and 390px (owner approved) led to the redesign; the fixes after it, and the timeline and tiles, weren't checked in a browser.
