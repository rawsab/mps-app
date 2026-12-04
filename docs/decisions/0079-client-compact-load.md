# 0079 — Compact load for the client

Date: 2026-12-04 · Status: implemented, manual UI checks pending · PRD FR-05, FR-06 · Follows decision 0072 ("hiding columns from a client is its own step")

- A program setting, **Show the client Compact load**, in the program details (List View's details panel and the Spreadsheet's details dialog). Off by default.
- With it on, the client's **Spreadsheet** tab hides Per side, Load mode and Unit and shows them in Reps / time and Load, written as in the coach's Compact load and Session ("12 per side", "135 lb", "Pin 7"). Their workout cards don't change; they already read as one line.
- It is part of the program document (`ProgramDraft.compactLoad`, optional, missing means off), so like the title it reaches the client only when published, shows in the Client preview tab, counts as a change for Publish, and is kept by duplicates and `.json` backups.
- The coach's own Compact load toggle (per browser, 0072) is separate and unchanged.
- **Database (migration 00065).** `program_revisions.compact_load boolean not null default false`. `save_draft` refuses anything but true or false; `revision_document` returns it. Published revisions stay immutable through the existing guard.
- **Verification.** `pnpm verify` passes. pgTAP `048_client_compact_load` (6) and `pnpm test:api` (27) pass. No browser checks.

## Manual checks

- [ ] Tick **Show the client Compact load** in a program's details. The Client preview's Spreadsheet tab folds the three columns; its Workout tab is unchanged.
- [ ] Publish becomes available after the change and after undoing it, as for other changes; undo restores the box.
- [ ] As the client, the published program's Spreadsheet tab shows the folded columns.
