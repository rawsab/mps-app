# 0080 — Copy a program for another client

Date: 2026-12-04 · Status: implemented, manual UI checks pending · PRD FR-04, FR-06; Matt's list, "Copy a program for another client" · Extends decision 0061

- The Duplicate dialog (editor and the program's ⋯ menu) gains **Copy for**, a searchable list: this client first, then other clients the coach works with who have the same service, not ended. Picking another client swaps the buttons for **Copy for {name}**; the replace choice is only for this client.
- The copy is made as for Duplicate (`copyProgramDraft`: fresh ids, dates cleared, notes and Compact load kept), saved as a draft on the other client's enrollment, then opened on their page. Nothing is published; the source is untouched.
- **Database (migration 00066).** `copy_program_to_client(program, enrollment, draft)`, security definer, in one transaction: the caller must reach both clients (`staff_can_access_client`), the services must match (22023), and an archived or ended enrollment is refused (55000, also via `create_program`). `save_draft` checks the document. Execute is granted to `authenticated` only.
- Not here: Templates (a program kept apart from any client). The Templates page is still a placeholder.
- **Verification.** `pnpm verify` passes. pgTAP `049_copy_program_to_client` (8) and `pnpm test:api` (27) pass. No browser checks.

## Manual checks

- [ ] From a mesocycle program, open Duplicate. **Copy for** lists this client first, then other clients with a live mesocycle service only.
- [ ] Pick another client: the buttons become Cancel and **Copy for {name}**; the replace text goes away. Copying opens the draft on their page; the original is unchanged.
- [ ] Pick this client again: Keep both and Archive this one, use the copy come back.
- [ ] A client with no other matching clients sees the dialog as before, without Copy for.
