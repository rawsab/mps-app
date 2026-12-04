# 0083 — Word/Excel import, Phase A

Date: 2026-12-04 · Status: implemented, manual UI checks pending · Roadmap M7; PRD FR-12 to FR-14 (FR-15 to FR-17 later phases) · Builds Phase A of decision 0068

## What's built

- **Entry.** Programs card → **+ New → Import from Excel or Word…** (when the client has a live training service). Not yet: dropping a file on the client page and the ⌘K command (0068 step 1).
- **Dialog.** Choose or drop a .xlsx/.docx. It is read in a Web Worker (`src/features/imports/import.worker.ts`, `runImport`) with Cancel and a 30-second stop; both terminate the worker. The worker's result is parsed again on the main thread. Plain messages for refused files, files that aren't an MPS template, nutrition files (later phase), and a client without a live service of the detected type. The service always comes from the detected template; the client is always the page's client.
- **Duplicate warning.** An earlier, not cancelled import of the same file (SHA-256) for this client offers Open that one, Import again or Cancel.
- **Review page** `/coach/clients/:clientId/imports/:batchId`, three tabs:
  1. **Review**: counts, a "Name" label that differs from the client (warning only), What to import (Program only; past results counted and left out), file details from `docProps` (staff-only), and a read-only preview using the client Spreadsheet.
  2. **Resolve**: one unit for loads written without one (lb preselected), then items grouped as Needs a choice, Decided, For your information, Set aside. Actions per item: Use the suggestion, Type the value (read by the Spreadsheet's own `planEdits`), Keep as separate exercises, Put in exercise notes, Keep as read, Leave out (with a reason), Undo choice.
  3. **Save**: title (the file's name without its extension, owner request 2026-12-04; renamable in place from the page title), summary, **Save as draft**. Opens the editor with an "Imported from …" note.
  - Choices autosave with a version (PT409 on a clash); Cancel import discards them.
- **Review model** `src/domain/imports/review.ts` (DOM-free): `reviewImport(result, review)` replays the choices over the parsed file, so a reload gives the same program. Phase A sets aside issues whose items are all past results, and `LOAD_UNIT_UNKNOWN` is settled by the unit choice. An exercise merged in as an alternative sets its own issues aside. `reviewForCommit` records a reason for each set-aside blocking issue for the server check. `draftForSave` gives fresh uuids and keeps dates.
- **Reader fixes.** Program Theme goes to `programTheme` (over 240 characters it stays in the notes with a warning). File properties (`docProps/core.xml`, `app.xml`) are read into `NormalizedImport.document` and registered as excluded metadata (new `file_property` location). Exercise issues carry a `target` (exercise and field). Unresolved items keep their mapped targets. Fixtures cover different week, day and exercise counts. PT week names needed no change: "Week N" labels display by position. `useSections` needs nothing (off by default per day, 0078). Muscles can't be read per exercise from the templates, so they stay empty for Matt to fill.
- **Database (migration 00069).** `import_batches` (staff-only RLS, select grant only), `create_import_batch`, `save_import_review`, `commit_import` (idempotency key; re-checks that every blocking issue not about past results has a recorded choice and that leaving out has a reason; then `create_program_with_draft`; drops the bulky source items after commit), `cancel_import`, and a daily pg_cron job deleting unfinished batches after 7 days. The file itself is never stored.

## Choices made here

- **RIR stored as a date is read back as a range** (owner request, 2026-12-04). Under an RIR heading, a date such as 2 January is a range a spreadsheet converted ("1-2"), so it's read as month-day and listed under For your information. A date that can't be a sensible range (month after day, or past the RIR ceiling, such as 12-25) still needs a choice. This replaces the earlier "never fix silently" proposal for this one case; it's visible in Review, not silent.
- **Issues show the file around them.** Each item shows a small window of the sheet (column letters, row numbers, neighbouring cells) or Word table, with the cells in question outlined in gold and a fade on the right when the sheet carries on.

- **The server doesn't replay the file.** It checks the recorded choices against the stored issues and validates the saved document through `save_draft`. Replaying the profiles in SQL isn't practical; an Edge Function could do it if this proves too loose.
- **Set counts for mesocycles stay empty.** The template's logged sets are history, not targets (FR-15), so Matt fills set counts in the editor before publishing. The Save step says so.
- **Program only.** Past results, placement (Current / Another / Past) and nutrition are phases B to D of 0068.

## Verification

`pnpm verify` passes (542 unit tests, including review, worker and layout tests). pgTAP `052_import_batches` (19) passes. `pnpm test:api` passes (30, including an end-to-end import over HTTP). No browser checks.

## Manual checks

- [ ] On a mesocycle client, + New → Import from Excel or Word…, choose the sample mesocycle spreadsheet. The review opens; counts and preview match the file.
- [ ] Resolve: use a suggestion, type a value, put Tempo in notes, leave something out with a reason; Undo choice reverts. Reload the page: choices are kept.
- [ ] Switch lb/kg and see loads without a unit change in the preview (personal training document).
- [ ] Save as draft: the editor opens with "Imported from …"; the client doesn't see it until published.
- [ ] Import the same file again: the duplicate warning appears.
- [ ] Choose a .xls, a nutrition file and a random .docx: each gives a plain message and saves nothing.
- [ ] Cancel while reading a large file; Cancel import on the review page.
- [ ] Phone width: the review tabs, issue cards and buttons wrap without sideways scrolling.
