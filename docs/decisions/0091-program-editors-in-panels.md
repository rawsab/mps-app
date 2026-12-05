# 0091 — Program editors in panels

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · NFR-06

- The training editor's toolbar (undo, redo, save state, Duplicate, Download, Publish) is one `Panel`. The tab row stays on the page.
- Spreadsheet view: Program details sits in a `Panel` above the grid. The grid keeps its own border and cell lines.
- List View: the local heading-and-rules `Panel` in `ProgramView.tsx` now draws inside the shared `Panel`. The day editor is a `Panel` too. The program outline is a tinted box on wide screens instead of a left rule.
- Session view: the day header and each exercise block are panels.
- Nutrition program page: the save-state row, the Program details form, the read-only details and Correction history are panels.
- Kept: table and grid borders, row dividers, form control borders, popover borders.

## Manual review

- [ ] Open a Mesocycle and a PT program in each editor tab. Check the toolbar wraps at phone width and the outline stays sticky.
- [ ] Open a Nutrition program as coach, draft and published.
