# 0078 — Sections per day

Date: 2026-12-04 · Status: implemented, manual UI checks pending · PRD FR-05 (sections), FR-06 (spreadsheet); Matt's list, "Sections per day"

- **Use sections** moves from the week to each day (`WorkoutDay.useSections`, optional, missing means off). One day can use sections while the next is a plain list.
- **Older documents.** A week that still carries `useSections` (drafts from older editors, `.json` backups) passes it to each day without its own value when the document is parsed; the week key is then dropped.
- **Database (migration 00064).** `workout_days.use_sections` is nullable. Null means "follow the week", which covers every row written before this migration, so published revisions keep their look without touching immutable rows. `revision_document` and `get_training_log` return `coalesce(day, week)` on each day. The session-level `useSections` in the training log is gone; the session's day carries it. New drafts write a value on every day.
- **Spreadsheet.** The Section column shows when any day of the week uses sections. A day without sections has one blank, merged, read-only Section cell (no rename, no drag, not cleared). Backups and copies still hold the hidden section's name, so nothing is lost when sections are turned back on.
  - Right-click a cell: **Turn on/off sections for this day**.
  - The week's **⋯** menu: **Turn on/off sections for all days**. Off when any day has them on, otherwise on for every day.
  - Adding a section to a day (New section, Insert row in the Section column) turns sections on for that day in the same undoable batch.
- **List View.** The day's **Use sections** checkbox is per day. The week's checkbox is now **Use sections on every day**; it shows a mixed state when only some days use them.
- **Client and Session views** read the day's own setting.
- New days start with sections off, as new weeks did.
- **Verification.** `pnpm verify` passes. pgTAP `047_day_sections` (7) and `pnpm test:api` (27) pass. `038_coach_availability` test 28 ("nothing past the booking horizon") fails on the unchanged code too; it depends on the time of day. No browser checks.

## Manual checks

- [ ] In a mesocycle draft, turn on sections for Day 1 only (right-click a cell). The Section column appears; Day 2's Section cell is blank and can't be edited.
- [ ] The week's ⋯ menu turns sections on and off for every day; undo reverts it in one step.
- [ ] In List View, the week checkbox shows a mixed state when only some days use sections.
- [ ] Add a section to a day without sections: sections turn on for that day.
- [ ] Publish, then check the client's Workout and Spreadsheet tabs, and the Session view: Day 1 shows section headings, Day 2 one list.
- [ ] An existing program published before this change looks the same as before.
