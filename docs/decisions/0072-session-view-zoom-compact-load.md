# 0072 — Session view, zoom and Compact load

Date: 2026-12-03 · Status: accepted (owner request, Matt's 2026-12-03 list; proposal approved by the owner) · Built · PRD FR-05, FR-06 · Builds on 0007, 0010, 0069

## Why

During a session Matt runs Google Meet on about 70% of his screen and his program on the rest, about 430px. The Spreadsheet scrolls sideways there, and List View shows one tall card per exercise. He asked for a vertical, Word-like layout showing the section, exercise, reps, weight and RPE or RIR, plus zoom, and for less important columns to fold away.

## Owner decisions

1. Session is editable. 2. Load is one cell. 3. Zoom and Compact load are remembered per browser. 4. Hiding columns from a client is a separate later step (it is saved with the program and needs a database change).

## Session view

- A third editor tab, **Session** (`?view=session&day=…`). One day at a time: the week's shared "Every workout" sections first, then the day, with section headings when the week uses sections.
- Columns: #, Exercise (notes underneath), Sets, Reps / time, Load, and the RPE or RIR the day uses (whichever it uses, else RIR for a mesocycle and RPE for personal training).
- **Load is one cell**: "135 lb", "BW +10 lb", "Band: red", "Pin 7", "Assisted 40 lb", "—". Typing it back is parsed by `compactLoadEdits` into ordinary Load mode / Load / Unit cell edits, so the Spreadsheet's parsing, checks and messages apply. A unit is used only when typed; a bare number keeps the exercise's current unit, or none (PRD §10). A number on an assisted exercise keeps it assisted. **Per side** rides on Reps / time ("12 per side").
- Cells edit like the Spreadsheet: type or Enter to start, Enter saves and moves down, Escape cancels, refused text stays in red. Right-click (or the Menu key / Shift+F10) on a row: insert below, add or edit note, superset with row above, remove from superset, delete. **+ Add exercise** per section. Day navigation: arrows, a day list, and the [ and ] keys. The day's focus can be renamed in place.
- **Open in its own window**: `/coach/clients/:clientId/programs/:programId/session`, outside the coach layout (no sidebar), still behind `RequireStaff`. It has undo/redo, the save state, zoom and the editor's banners (conflict, recovery, errors). Two windows on one draft are two editors: the main editor shows a note to edit in one window at a time, and the existing conflict handling covers a clash.

## Zoom

75%, 90% or 100% for the Spreadsheet and Session, with CSS `zoom` so pointer positions used by dragging and selection stay consistent. Stored in `localStorage` (`mps.programZoom`), read inside try/catch.

## Compact load

A **Compact load** toggle in the Spreadsheet hides Per side, Load mode and Unit and shows them in Reps / time and Load, written as in Session. Typing, copying and pasting use the compact text (`planPaste` gained an `expand` step); clearing is unchanged. Stored in `localStorage` (`mps.compactLoad`).

## Not done here

- Hiding columns from a client (decision 4), as its own step.
- Live updates between the main editor and the separate window.

## Manual checks

1. Open a PT program and choose **Session**. Step through days with the arrows, the day list and [ ]. Rename a day's focus.
2. In Load, type `135 lb`, `bw +10 lb`, `red band`, `pin 7`, `none`, and a bare `140` on an exercise with kg. Each shows as typed (the bare number keeps kg). `pin 7 lb` is refused in red.
3. Type `12 per side` in Reps / time. The Spreadsheet shows 12 and Per side Yes.
4. Right-click a row: insert below, add a note, superset with the row above (the gold bar shows), remove it, delete. Undo restores each.
5. Narrow the browser to about 430px: Session fits without sideways scrolling, at 100% and 75%.
6. **Open in its own window**: it opens without the sidebar, edits save, and the main editor shows the one-window note. After closing it, reload the main editor to see the changes.
7. Zoom 75% and 90% in the Spreadsheet and Session; reload: it's remembered. Dragging rows and selecting cells still land where you point at 75%.
8. **Compact load** in the Spreadsheet: three columns fold away, values show as in Session; copy a Load cell and paste it onto another exercise; turn it off and check the full columns.
9. Light and dark themes for all of the above.
