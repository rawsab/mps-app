# 0076 — Client Meetings page: next and upcoming, calendar, schedule

Date: 2026-12-04 · Status: implemented on branch `client-home-widgets` (owner request), manual UI checks pending · Replaces the day-by-day list from 0050 phase C and 0073

## Layout

1. **Next meeting** beside **Upcoming**, laid out like the coach's Meetings page (owner): small muted labels; a large countdown ("In 2 days", or "Your meeting is on now") over the meeting's name, coach, time, programs and any request, with Details, Join call, Reschedule and Cancel meeting on one line (Reschedule and Cancel meeting fold into a ⋯ menu when the box is under 32rem wide, a container query, owner); then the next 4 meetings as rows (day and time, name, length and coach, request badge) and "+N more today".
2. **Calendar**: Month, Week or Day (Month from `sm` up, Day on phones by default), view and date in the URL. Read-only: no click-to-create. Past meetings show too (owner), with their outcome (Attended, Missed, Cancelled, Late cancellation) in the tooltip and the day view; upcoming ones say who they're with. **Hide cancelled** shares the coach's setting key.
3. **Your schedule** (owner first chose it above the calendar, then below): **Repeating** patterns that haven't ended, each kept brief (owner): its name, `briefPattern`'s time and frequency ("6:00 PM · 25 min · every other week"; empty cycle weeks unmentioned), seven weekday circles with its days in gold, and the next meeting's date, which opens its details. Services, coach, start and end dates and the per-week breakdown were dropped. **One-off** scheduled meetings in the next 60 days sit beside them only when there are some, as the same cards without the weekday circles (name, time and length, request badge, "On" date; owner); otherwise the section has no sub-headings and each pattern card takes the full width (owner).

Any meeting opens a dialog with the page's meeting details. Scheduled meetings that haven't ended keep Join, Reschedule and Cancel meeting; ended ones show Attended, Missed or Past instead, and the coach's shared notes.

The long list of every meeting by day is gone: the calendar covers browsing, and Upcoming the next few.

## Data

- No migration. Patterns come straight from `meeting_schedules` and `meeting_schedule_slots` (`useMySchedules`): RLS already limits clients to their own, and pattern notes live in the staff-only `meeting_schedule_notes`. Three pgTAP checks in `026_meetings.test.sql` pin that down.
- The coach's name comes from the pattern's next meeting, since patterns don't store one.
- The calendar uses `list_meetings` for the visible range (at most 42 days).

## Code

- The month and time grids move from the coach's `MeetingsPage.tsx` into `CalendarGrids.tsx` with `calendarTitle`. They take `label` and `detail` (the client's name and the meeting's name for coaches; the meeting's name and its outcome for clients), and `onCreate` is optional (read-only without it).
- Month chips sit in a `minmax(0, 1fr)` column so long names truncate inside their day instead of running into the next (owner bug report; the coach calendar had it too).

## Verification

- `pnpm verify` passes. `026_meetings.test.sql` passes (41). No browser checks.
