# 0104: Template library

Matt, 2026-12-05 (decision 0097, Q8). A library of templates to start new programs from. The other half of Q8, a copy for another client starting as a draft, was already true: `copy_program_to_client` (decision 0080) saves a draft on the other client's enrollment.

- **What a template is.** A client-free `ProgramDraft` for mesocycle or personal training: weeks, days, sections, exercises, prescriptions, notes, resources and the repeat setting. No logged sets, sessions, cycles, revisions or client. Week and day dates are cleared when it is saved.
- **Who.** Every staff member sees and edits every template (all coaches, per Matt). The existing read policy already said so.
- **Edited in place.** A template keeps one working version, which is never published. Editing updates it directly, guarded by `template_versions.lock_version` like program drafts. The immutability trigger from M3 only freezes published versions, so no rule was relaxed. Assigned programs are copies, so editing a template never changes them (FR-04).
- **Where.** Templates page (list, filter by service, archive and restore). **Save as template** in a program's editor. **Start from a template…** in the New menu on a client's Programs card, which copies it into a draft on the matching live service. The template editor reuses the Spreadsheet, List View and Session editors through a `DraftStore` option on `useDraftEditor`; there is no Client preview and no Publish.
- **Database (migration 80).** `create_template`, `save_template`, `archive_template`, all security definer, staff only, execute to `authenticated` only. The stored document is checked for schema version and service; the full check runs when a program is started from it (`save_draft`). pgTAP `061_template_library` (13).
- **Not here.** Nutrition templates. A nutrition program is not a `ProgramDraft`, and Matt's answer on per-client nutrition measures (Q11) will reshape it, so they wait for that. `templates.service` still excludes nutrition. Program source (`program_source = 'template'`) is not recorded on the new program. No permanent delete of a template, only archive.
- **Verification.** `pnpm verify` and `pnpm test:db` pass. No browser checks.

## Manual checks

- [ ] In a program's editor choose **Save as template**. A notice links to Templates. Open Templates: it is listed with its service.
- [ ] Open the template. Edit an exercise and rename it. The save indicator settles. Go back: the list shows the new name.
- [ ] On a client's Programs card choose **New → Start from a template…**. Only templates for that client's live services show. Pick one: a draft opens with the template's content and no dates. The template is unchanged.
- [ ] Archive a template: it leaves the list, appears under Archived, and no longer shows in Start from a template. Restore it.
- [ ] Sign in as another coach: the same templates show and can be edited.
