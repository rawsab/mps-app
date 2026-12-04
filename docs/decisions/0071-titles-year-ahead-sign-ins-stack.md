# 0071 — Meeting titles, a year of repeating meetings, last sign-in, and the Stack load mode

Date: 2026-12-03 · Status: accepted (owner request, Matt's 2026-12-03 list; plan approved by the owner) · Built · Builds on 0037, 0050, 0053, 0021 · PRD FR-07, FR-10

## Meeting titles

- An optional **Title** (up to 80 characters) on one-off meetings and repeating patterns, with a general placeholder ("Name this meeting") and Matt's usual names offered as suggestions: Virtual Personal Training, Nutrition Check-In, Mesocycle Follow-Up, Initial Assessment. Any other title can be typed.
- **Clients see it** (owner decision). Without a title, a meeting shows its services as before. That label is already "Personal training", never "PT" (the owner asked for that); the app's labels use sentence case.
- `meetings.title` and `meeting_schedules.title`. Generated meetings take their pattern's title, and a "this and following" change keeps it (insert triggers, like the pattern's format in 0053). Changing a pattern's title updates its future scheduled meetings, except any given a title of their own.
- Saved by `set_meeting_title` and `set_meeting_schedule_title` after the meeting or pattern, as the format is. If that call fails, the meeting stays saved and the message says the title wasn't, so retrying never makes a duplicate meeting.
- Shown on calendar blocks, meeting lists, the coach's next-meeting cards, the client's Home and Meetings page (as the large heading of each meeting, or the services when there's no title; with a title, the services stay under Topic), conflicts and attendance. The pending-request and needs-attendance lists still show the services.

## A year of repeating meetings

- Patterns were generated 84 days ahead, so a pattern with no end looked as if it stopped after 12 weeks. `pt_horizon_days` is now 365; the hourly top-up and every pattern save use it.
- Checked first: billing charges only completed, no-show and late-cancelled meetings, and every upcoming list reads a bounded window (the client's next 60 days, the coach's calendar range, `list_meetings` up to 100 days). Nothing else depended on 84.
- The pattern dialog's **Ends on** says "Leave blank to repeat until you stop it."

## Last sign-in

- `list_client_sign_ins()`: staff only, for the clients they can access, reading `auth.users.last_sign_in_at` and nothing else from it.
- A **Last sign-in** column in the Clients table ("3d ago", "Never"), sortable, with never signed in as the oldest. The client page shows "Signed in 3d ago" under the email.
- It is the last sign-in, not the last visit: a session can stay open for weeks. Help says so.

## Stack load mode

- `Load` gains `{ mode: 'stack', value: range }`: a machine's pin number, such as 7 or 7-8. It never has a unit and is never a weight (PRD §10). Spreadsheet: **Stack** in Load mode (also typed as "stack", "pin" or "machine"), the pin in Load, Unit must be blank. Client view: "Stack: pin 7-8".
- Database: enum value `stack` (its own migration, because a new enum value can't be used in the transaction that adds it), the `prescribed_sets_load` and `logged_sets_load` checks, `insert_draft_target`, `set_target_document` and `save_logged_set`.
- Mesocycle clients log the pin they used by choosing **Pin** in a set's unit list. Set totals count sets, not weight, so they are unchanged.
- The importer reads "stack 7", "pin #7-8" and "9 stack" as a stack, never as a weight. The backup spreadsheet writes "Stack" through the shared cell text.

## Tests

pgTAP 044 (titles), 045 (sign-ins), 046 (stack); unit tests for sign-in sorting and labels, stack cells and notation. `023_pt_scheduling` now follows `pt_horizon_days()`, bounds its list counts to the 100-day list window, and uses a start date two days back (one day back is still today in Toronto during the evening). Not fixed: `038_coach_availability` test 28 also depends on the time of day (tomorrow's working hours fall inside a 1-day look-ahead in the evening).

## Manual checks

1. Add a one-off meeting with the title "Initial Assessment" (start typing to see the suggestions). It shows on the calendar, the client's Meetings card and, as the client, on Home and the Meetings page.
2. A meeting with no title still shows "Personal training".
3. Set up a repeating pattern with a title and no end date. In the calendar's Month view, its meetings continue well past March 2027. Change the pattern's title: future meetings follow, except one you gave its own title.
4. Clients page: the **Last sign-in** column sorts both ways, with Never at the end when sorting newest first. Sign in as a seed client, then check the column and the client page say "just now".
5. In a mesocycle program's spreadsheet, set Load mode to **Stack** and Load to `7-8`; Unit stays blank, and typing lb in Unit is refused. The client sees "Stack: pin 7-8".
6. As a mesocycle client, log a set on that exercise with **Pin** chosen: it saves without a unit.
