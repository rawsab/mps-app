# 0081 — Dated nutrition notes

Date: 2026-12-04 · Status: implemented, manual UI checks pending · Matt's list, "Nutrition: dated notes that accumulate" · PRD FR-07 (nutrition)

- A **Dated notes** section on the nutrition program page, under the program details. The coach adds a note for any date; notes build up newest first instead of replacing one Program notes box. Each note can be edited (date and text) or deleted after a confirmation.
- **Assumption (not confirmed with Matt):** the notes are shared with the client, as Program notes are. The client sees them as **Notes from your coach** once the program has been published. Staff-only notes already exist on the client's page. If Matt wants some notes private, a "shared" flag per note is the follow-up.
- Notes belong to the program, not to a revision: they save at once, don't wait for Publish, and carry across publishes. An archived program's notes are read-only. Deleting a program deletes its notes.
- The per-week calorie goal from the same request is still waiting on Matt's answer.
- **Database (migration 00067).** `nutrition_notes` (program, client, note date, body up to 5,000 characters, who and when). RLS: staff who can access the client read; the client reads notes on their own published programs (as for the program itself). Writes only through `save_nutrition_note` and `delete_nutrition_note` (security definer), which check staff access and refuse archived programs. Select granted to `authenticated` only.
- **Tests.** API test files now run one at a time (`fileParallelism: false`): they share one seeded database and `apiIsolation` briefly disables client A, which raced with other files' reads as that client.
- **Verification.** `pnpm verify` passes. pgTAP `050_nutrition_notes` (14) and `pnpm test:api` (27) pass. No browser checks.

## Manual checks

- [ ] On a nutrition program (coach), add two notes with different dates. They list newest date first.
- [ ] Edit a note's date and text; Cancel leaves it as it was. Delete asks first.
- [ ] As the client, a draft-only program shows no notes. After publishing, **Notes from your coach** lists them; there are no edit buttons.
- [ ] An archived program shows its notes without the form or buttons.
- [ ] At phone width the date and note fields stack and nothing scrolls sideways.
