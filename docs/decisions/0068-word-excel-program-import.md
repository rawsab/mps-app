# 0068 — Importing Word and Excel programs (plan)

Date: 2026-11-27 · Status: **plan; phases A to C built 2026-12-04 (decisions 0083, 0084)**, phase D not built (owner answers 2026-11-27) · Roadmap M7; PRD FR-12 to FR-17 · Builds on 0003, 0039, 0060, 0061, 0062

## Purpose

Move clients who currently run on .xlsx/.docx programs into the app. Every file uses the MPS templates; only the number of rows, exercises, days and weeks varies. File names are not consistent, so nothing depends on them.

## Discrepancies with the PRD, recorded rather than resolved silently

- **Past programs publish at commit.** FR-16 says a commit never publishes. The owner wants imported past programs visible to the client under Archived programs (decision 0060), which needs a published revision. The **Past program** option publishes and archives in the commit transaction, behind an explicit confirmation and publish rights. The other options still save a draft only.
- **Source files are not kept.** FR-12/FR-17 assume private, backed-up source files. The owner said no: Matt keeps the originals on his device. The file is parsed in the browser and never uploaded. The app keeps only the checksum, file details, reviewed result and Matt's decisions.

## Owner answers (2026-11-27)

1. Clients see imported past programs under Archived programs.
2. Past logged weights and reps are imported. Every import creates a **new** program. It never updates or merges into an existing one.
3. Load unit: a choice in Review, with lb preselected.
4. File names aren't consistent. The main use is transferring current clients.
5. All files follow the same templates, with varying row counts.
6. Source files aren't kept.
7. A dialog, then a full-page review.

## Flow

**Step 1: Choose file (dialog).**
- Entry: **Import…** beside New program on the client's Programs card, dropping a file on the client page, or ⌘K "Import program for {client}".
- The dialog shows the client and the destination service prominently. The service is chosen from the detected template and must be a live service of the client. Otherwise the file is refused with a plain message.
- Parsing runs in a Web Worker (`importFile`) with progress, Cancel and a 30-second stop.
- Plain errors for every `ImportError` code (old .xls/.doc, password-protected, too large, not an MPS template).
- A file with the same checksum already imported for this client shows a warning: Open that one, Import again as a separate program, or Cancel.
- Several files queue and are reviewed one at a time (low priority; phase D).

**Steps 2 to 4: full page**, `/coach/clients/:id/imports/:batchId`. The batch is saved, so a reload or the back button doesn't lose work.

**Step 2: Review program.** Counts; detected weeks, days and exercises in a read-only `ProgramView`; recognised columns and skipped spacing. **What to import**: Program only, or Program and past results, each listing the fields it brings in. Program and past results is preselected when the file holds logged values (owner answer 2).

**Step 3: Resolve fields.** Issues grouped by type, with fix-all actions (for example one load unit for the file, lb preselected). Each issue shows sheet and cell (or table and paragraph), raw value, displayed text and formula beside the app field. Accept the suggestion, edit, map to notes, or exclude with a reason. Editing a resolved value unresolves it. Next is disabled while anything blocks.

**Step 4: Save.** Title (from the file's labels, then its properties, then the file name), program dates, and where it goes:

| Option | Result |
|---|---|
| **Current program** (default when the service has no current program) | Draft. When first published it becomes current and the old current program is archived. The client is never left without a program. |
| **Another program** | Draft. The existing current program is pinned as current. |
| **Past program** | Published and archived in one step, with past results. Visible under Archived programs. |

The summary lists corrections, exclusions, past results with their dates, and who will see what. Saving opens the editor (or the archived program) with an "Imported from {file}" banner. The program's ⋯ menu gets **Import details**, a read-only page of the decisions.

## Document details

| Source | Used for |
|---|---|
| File properties (`docProps/core.xml`, `app.xml`): title, author, last modified by, created, modified, application | Title fallback, suggested program dates, "last edited in … by … on …" in Review, spotting Google exports |
| Labels in the file: Name, Date received, Program Style, Program Theme, week labels, the Word header's Name and Date | Title and theme. A name that differs from the client is a **warning only**; the file never picks the client. |
| File name | Last-resort title |
| Checksum, size, reader versions | Duplicate detection and audit |

- A received date or a file date is never an activity date (FR-15). At most it suggests "Week 1 started on ___", which Matt confirms.
- Author names are staff-only and never go to logs or telemetry.
- **Program dates.** Programs need a start and end date, so imported past programs sort by when they ran, not when they were imported. Suggested from the file, confirmed in step 4.

## Past results

- **Mesocycle.** Week labels have no year or per-day dates. Matt sets "Week 1 started on [date]"; each day's date is derived and editable. One load unit per file, lb preselected. `training_sessions` must point at a published revision, so results wait in `import_pending_history` and become sessions and logged sets when the program is first published (or in the commit, for Past program).
- **Nutrition.** Builds a nutrition program (style, start date from the first weigh-in, week count, maintenance and goal) plus weigh-ins and calorie logs. "Calories day before" stays on the previous date. `bodyweight_logs` and `nutrition_logs` are client-visible with one row per date, so they also wait until release. Dates that already have entries are skipped (default) or the import is cancelled; replacing is out of scope (FR-16). Released rows are staff-attributed, linked to the batch, and get a correction-history row.
- **Personal training.** The documents hold no results. One document per session usually becomes one past program.

## Server

- **No storage bucket.** Only data the app needs is saved.
- `import_batches`: client, enrollment, service, file name, checksum, size, kind, file details, reader and profile versions, status (`reviewing`, `committed`, `cancelled`), idempotency key, reviewed result and decisions (bounded jsonb), resulting program, release status, created by and at. After commit, the bulky source-item list is reduced to the decisions and excerpts Import details shows. Batches left in `reviewing` are deleted after 7 days by pg_cron.
- `import_pending_history`: waiting sessions, weigh-ins and calorie logs, staff-only, released by `publish_revision` / `publish_nutrition_program`.
- `programs.replaces_program_id` (or equivalent): archive the replaced program and switch current on first publish. This also finishes decision 0061's follow-up.
- `commit_import(batch, idempotency_key, …)`: SQL, built like `duplicate_program`. Reuses `save_draft` validation; re-checks client and service access, bounds, that every item is accounted for and nothing blocks; applies the placement; one transaction; a retry with the same key returns the first result. An Edge Function only if the checks outgrow SQL.
- Permissions: staff with access to the client can import. Past program and any release of history need publish rights (`staff_can_publish_for_client`).
- RLS, grants and pgTAP tests in the same migration for every new table and function.

## Reader updates

- Fix drift since M1: Program Theme goes to `programTheme`, not coach notes; fill in `muscles`, `useSections` and PT week names.
- Read `docProps/core.xml` and `app.xml` as metadata items (excluded as metadata, shown in Review).
- Variable row counts: fixtures with more and fewer exercises per day, more days, and several week sheets, built by `tests/imports/fixtures/build.ts`.
- Phase D: recognise the app's own backup .xlsx (decision 0062), and restore from the .json program file through the same flow.

## Phases

- **A.** Dialog, worker, review, resolve, save as draft (mesocycle and PT, program only), batches, duplicate warning, load unit choice.
- **B.** Placement options (Current / Another / Past), program dates, replaced-program link.
- **C.** Past results: mesocycle sessions and logged sets, release at publish, Past program release in the commit.
- **D.** Nutrition import with weigh-ins and calorie logs and existing-date handling; backup .xlsx and .json restore; multi-file queue.

Each phase updates Help: a new "Importing programs" page with `<Example>` and fictional data, plus the Mesocycle, Personal training and Nutrition pages. Tests: unit (worker timeout and cancel, placement, resolution and revalidation), pgTAP (isolation, idempotency, rollback, hostile payloads, pending history hidden from the client until release, current-program pinning), API isolation tests.

**Exit (M7):** Matt imports one real file per service, resolves issues, publishes, and checks what the client sees, including archived past programs and their history.
