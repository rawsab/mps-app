# 0074 — Client Home widgets

Date: 2026-12-04 · Status: implemented on branch `client-home-widgets` (owner request), manual UI checks pending · Builds on 0042 and 0073

The owner shared two AI-made mockups of a client dashboard and liked their widgets: a weekly summary, stat cards and small charts. Home now follows that shape using data the app already has. No migration.

## Layout (FR-03)

1. Greeting by time of day in the client's zone ("Good morning, Maya"), with the date.
2. **Your to-dos**, its own section, first as in 0042 (owner, 2026-12-04).
3. **This week** (Panel).
4. Next meeting, full width and led by a date tile (moved above billing, owner, 2026-12-04).
5. Billing balance, as before.
6. Stat cards: **Training** (mesocycle), **Calories** and **Body weight** (nutrition). Three columns from `lg` when both services, two from `sm`.
7. **From your coach**, only when a past meeting has shared notes.
8. Your services, full width.

The Progress section (mesocycle bar and the full nutrition chart) is gone from Home; the chart stays on the Progress page. `ProgressGlance.tsx` is removed.

## This week as a percentage (owner chose a percentage, 2026-12-04)

`weekPlan` in `src/domain/clientHome.ts`. Weeks run Monday to Sunday in the client's zone. Percentage = everything done this week ÷ everything planned for the whole week, so it climbs through the week.

- **Workouts.** Mesocycle days have no dates (0042), so the plan is the number of days in the program week the client is on (the next workout's week). Completions with `performedOn` this week count, up to that number.
- **Daily nutrition entries.** One per date a nutrition program covers. A date's entry is done with that date's weigh-in and the previous date's calories consumed and output, the same rule as the to-do. Weigh-in and activity dates stay distinct.
- **Meetings.** Every meeting this week except cancelled ones. Only attended (`completed`) ones are done; no-shows and late cancellations stay missed, as in the PT attendance rate (0052).
- With nothing planned the panel says so instead of showing 0%.
- Columns: what was done each day, scaled to at least 3. Days ahead show an empty dashed outline and a dot when a meeting is booked. Hover shows the day's count; a hidden table carries the same for screen readers.

## Stat cards

- **This week** (redesign, 2026-12-04): the percentage, then a bar for each part of the plan (workouts, check-ins, meetings), then the day columns, side by side from `lg`.
- **Training** shows the current program week's days as one bar (0075) instead of a plain progress bar. The ring is smaller.
- With a link, the whole card is the link (owner, 2026-12-04), named by its title, with a chevron by the heading and a hover fill.
- **Training:** "2 / 4 workouts this week" with a thin bar, then the program title and "Week 3 of 6". Links to the current mesocycle.
- **Calories:** the average daily calories consumed on this week's dates up to today, over logged days only (missing days are never zero). The ring compares it with the program's **starting** calorie goal, the only goal stored. A per-week goal is an open to-do. Links to Nutrition.
- **Body weight:** the latest weekly average (3 weigh-ins per week, as in the spreadsheet), the change since the first week shown and a sparkline of up to 8 weeks. The change is in text colour, not green or red, because gaining can be the goal. Links to Progress.

## From your coach (instead of messages)

The mockups showed chat, which the PRD puts out of scope (chat, line 114 and 262). The card shows the newest shared notes (decision 0047) among the client's 25 most recent past meetings, with the coach's name and picture and the meeting's name and date. Long notes clamp to 4 lines with Show more. Private notes never show.

## Not built from the mockups

- Protein, carbs and fat: not stored (the open Nutrition measures to-do).
- Notifications bell: clients have no notifications.
- Week navigation on This week: Home shows the current week only.

## Components

New in `src/components/`: `StatCard`, `Meter`, `Ring`, `DateTile` (`widgets.tsx`) and `Sparkline`. Charts use `--color-chart-bar`, already validated for both themes. `UpcomingMeeting` gains `dateTile` (Home only; the PT dashboard keeps the coach's picture).

## Verification

- `pnpm verify` passes; 8 new tests in `tests/domain/clientHome.test.ts`.
- No browser checks.
