# 0077 — Client preview in the program editor

Date: 2026-12-04 · Status: implemented, manual UI checks pending · PRD FR-05 ("preview the client experience before publishing"); Matt's list, "Preview as client"

- A fourth editor tab, **Client preview** (`?view=preview`), beside Spreadsheet, List View and Session.
- It renders the editor's in-memory draft, unsaved and unpublished changes included, through the client's own program components (`ClientProgramPreview` in `TrainingPages.tsx`): program notes, the Workout and Spreadsheet tabs, the week and day pickers, the exercise cards and resources.
- Read-only: no logging, no set entry, nothing saved. A note at the top names the client and says the changes show once published.
- Week, day and tab are local state, so the editor's own `view`, `day` and `focus` URL parameters are untouched. Zoom isn't offered there.
- Scope: one program as the client sees it. A whole-app "view as this client" (Home, Meetings and the rest with their data) would need staff versions of client-only RPCs and is not part of this.
- Help: the shared program editor page has a Client preview section.
- **Verification.** `pnpm verify` passes. No browser checks.
