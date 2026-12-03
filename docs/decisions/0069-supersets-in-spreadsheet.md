# 0069 — Supersets in the spreadsheet

Date: 2026-12-03 · Status: accepted (owner request, 2026-12-03 list) · Built · PRD FR-05, FR-06

- **Bug.** Supersets set up in the list view didn't show in the Spreadsheet, for the coach or the client, and the Spreadsheet had no way to make one. Matt also asked for a way to tell supersets from straight sets there.
- **Showing.** In the # column, a gold bar runs down the rows of a superset and each row has an A1, A2, B1… pill beside its number, on the same line (the # column widens to fit). Labels count per section. The coach grid and the client's read-only spreadsheet share `SupersetMarker`. Screen readers hear "superset A1".
- **What counts.** Consecutive exercises in one section with the same `groupId`, the same rule the client's day view uses (`clientView.ts`). A lone group id is not a superset and gets no label. The list view now uses the same labels (`supersetMarks`), so a superset has the same name in both views.
- **Editing.** The cell menu has **Superset with row above** and **Remove from superset**. Joining brings along a superset the row starts, so two supersets merge. Removing splits the superset; a part left with one exercise stops being a superset. Both are one undoable batch (`planSuperset`). The first exercise of a section can't join upward.
- **Not changed.** The list view's **Superset with** tick box works as before.

## Manual checks

1. In a PT program's list view, tick **Superset with** on two exercises. Open the Spreadsheet: the # cells show a gold bar and A1, A2.
2. Right-click a third exercise below them: **Superset with row above** makes it A3. Undo removes it.
3. Right-click A2: **Remove from superset**. A1 and A3 are no longer labelled.
4. Check the gold bar in light and dark themes.
5. Publish, then open the client's spreadsheet: the same bar and labels show.
