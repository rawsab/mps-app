# 0082 — Restore a program from its file

Date: 2026-12-04 · Status: **menu item hidden** (owner, 2026-12-04: Matt doesn't use .json files). `restoreProgramFile` and `create_program_with_draft` stay; the import uses the latter · Decision 0062 follow-up · PRD FR-04, FR-06

- On the client's page, **+ New** has **From a program file (.json)…** when the client has a live mesocycle or personal training service. The chosen file becomes a new draft program on that client's service of the same type, then opens in the editor. Nothing is published; the program the file came from is untouched.
- `restoreProgramFile` (`src/domain/programs/backup.ts`, DOM-free): JSON, then `ProgramDraft.parse`, so older files load as the editor loads older drafts (for example sections moving to days, 0078). Fresh ids throughout, so a file can be restored next to its original or on another client's page. Unlike Duplicate, week and day dates are kept. Files over 5 MB, other JSON, newer schema versions and nutritional programs are refused with a plain message.
- **Database (migration 00068).** `create_program_with_draft(enrollment, draft)`: `create_program` and `save_draft` in one transaction, so a refused document leaves no empty program. Same checks as those two (staff access, live service, document and matching service). The Word/Excel import (0068) can use it for "save as draft".
- A spreadsheet (.xlsx) download can't be restored; Help says to keep the .json.
- **Verification.** `pnpm verify` passes (6 new unit tests). pgTAP `051_create_program_with_draft` (7) and `pnpm test:api` (27) pass. No browser checks.

## Manual checks

- [ ] Download a program file from the editor, then on the client's page choose + New, From a program file. The new draft opens with the same weeks, days, exercises, notes and dates; the original is unchanged.
- [ ] Restore a personal training file on a client with only a mesocycle service: a plain message says they have no live service of that type.
- [ ] Choose a .xlsx or another file: a plain message, and no program is created.
