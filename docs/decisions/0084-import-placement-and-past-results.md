# 0084 — Import phases B and C: placement and past results

Date: 2026-12-04 · Status: implemented, manual UI checks pending · Roadmap M7; PRD FR-14 to FR-16 · Builds phases B and C of decision 0068 on decision 0083

## What's built

- **What to import** (Review): **Program only**, or **Program and past results** (preselected when the file has logged sets). Past results become completed workouts with their logged sets. Muscle feedback scores are not imported (they need exercise muscles, which the template doesn't give per exercise).
- **Resolve with past results:** issues about logged sets need a choice instead of being set aside. A logged load with a note ("90 ds") offers **Keep as read** (load kept, the note goes in that workout's notes, since logged sets have no notes) or **Leave out** (the set is skipped). Unreadable logged values offer **Leave out** only.
- **Set counts from the logs:** "Fill in missing set counts from the logged sets", on by default when the file has logs: an exercise without a set count gets the most sets logged for it in one workout. Shown with a count; untick to leave them empty.
- **Save step:**
  - **Where it goes**: Current program (default when the service has no current program), Another program (default otherwise), Past program.
  - **Week 1 started on**: sets every week's start date. Needed for past results and for a past program.
  - **Past workouts**: one row per day with logged sets, dated Week 1's start + 7 × week + day (one day apart), each date editable (`dayDates`, only differences saved). A "Date received" header is never used (FR-15).
- **Placement on commit** (`commit_import`):
  - *Current*: the draft gets `replaces_program_id` = today's current program, so the first publish archives it and switches current (0061 mechanism).
  - *Another*: today's current program is pinned (`current_program_id`), so a second live program doesn't leave the service without one.
  - *Past*: needs publishing rights (checked first). The draft is published at once (normal publish checks), then archived with `archived_at` at the program's last day (Week 1 start + 7 × weeks − 1, 18:00 client time), so archived programs sort by when they ran. Today's current program is pinned.
- **Past workouts on the server:** the browser sends them against the new draft's ids. `commit_import` checks each day and exercise belongs to the new draft and that values are in range, then stores them in `import_pending_history` (staff-only). `publish_revision` releases them on the program's first publish (`private.release_import_history`): completed `training_sessions` (date, start and end at the client's time zone, 12:00 when the file has no time) and `logged_sets`, attributed to the importer. A day or exercise removed before publishing is skipped and counted, never an error, so publishing can't fail on imported data. The batch records `history_released_at` and a summary.
- Merged alternatives: an exercise turned into an alternative passes its logged sets to the exercise that keeps the slot, numbered after its own.
- Imported sections are named "Main" (blank names blocked publishing).

- **Reference sheets keep their layout** (follow-up, 2026-12-04). A sheet without training blocks, such as "Additional Resources", becomes resource text the client's Resources section draws (`resourceLayout.ts`): side-by-side areas are read one after the other, rows with several cells become tables, short title-case lines become headings, and a label over a table's value columns becomes its column axis, so a soreness/performance grid shows as the coloured matrix. Before, every cell was one line, in row order across both areas.
- **Logged weights and reps stay history** (owner, 2026-12-04). A brief option to copy them into Load and Reps targets was removed the same day: the owner wants them to show what the client did, as logged sets in past workouts, not as targets (FR-15 stands).
- **Set counts ignore merged alternatives' sets.** An exercise that took another row as its alternative counted both rows' sets (3 + 3 = 6); it now counts its own.
- **The feedback guide isn't imported twice.** A reference sheet with both assessment tools (stimulus estimation and set progression) and soreness and performance scoring is the template's session feedback guide. Clients already see the app's own in Stimulus & Fatigue, so it isn't added as a resource; its cells are left out with that reason, and Review lists it under For your information as "Already in the app" (owner request, 2026-12-04). Other reference sheets are still added.
- **Past workouts can be checked and corrected before saving** (owner, 2026-12-04). Each past workout in Save opens "Check weights and reps": type over a load or reps (read like a Spreadsheet cell, bare numbers in the file's unit), remove a set, restore it, or undo a correction. Corrections are saved with the review (`setEdits`, keyed by day, the row the set was logged on and its place), so a reload keeps them; a correction that doesn't read blocks saving until fixed or undone. Set counts follow the sets kept. After saving, the editor's "Past workouts waiting" note opens a read-only list; once published, sets are corrected in the log as usual. No editing of waiting workouts on the server, so there's one place to change them before they're logged.

## Choices made here

- **Workouts release on first publish, not on save**, because sessions must point at a published revision (decision 0016) and drafts stay staff-only. A past program publishes in the commit, so its workouts are in the log at once.
- **Default dates are one day apart** within a week. The template has no per-day dates; Matt corrects any that differ.
- **Staff Activity isn't flooded:** Reviews only list sessions a client has touched (decision 0024), and released workouts are staff entries.

## Not done

Nutrition import (phase D), restoring app backups through this flow, several files in a queue, the drop-on-page and ⌘K entries.

## Verification

`pnpm verify` passes (555 unit tests; new `pastResults.test.ts`). pgTAP `053_import_placement_results` (16) passes; `052` still passes. `pnpm test:api` passes (31), including a past-results import released into the client's log on publish. No browser checks.

## Manual checks

- [ ] Import the sample mesocycle with Program and past results. Resolve the logged-set items (Keep as read on "ds", Leave out on unreadable ones).
- [ ] Set counts fill from the logs; untick and they clear in the preview.
- [ ] Save: enter Week 1's start, change one workout's date, choose Another program, Save as draft. The editor opens; the client's log is empty until you publish; after publishing, the workouts show with the right dates and sets.
- [ ] Import again as Current program: after publishing, the old current program is archived and the new one is current.
- [ ] Import as Past program (as an admin): it appears under Archived programs at once, with its workouts; the current program is unchanged. As a coach without publishing rights, it's refused with a plain message.
