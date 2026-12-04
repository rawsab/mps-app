# 0070 — Quick fixes from Matt's list

Date: 2026-12-03 · Status: accepted (owner request, 2026-12-03 list; suggestions approved by the owner) · Built · PRD FR-05, FR-06

- **Programs first.** On the coach's client page, the Programs card now comes first, above Recent updates and Meetings.
- **Column order.** Personal training spreadsheets: Day / Focus, Section (only when sections are on), #, Exercise, Sets, Reps / time, Load, Per side, Load mode, Unit, RPE, RIR, Notes. Mesocycles follow the same order but keep RIR goal and Muscles right after Exercise, as before (they drive the mesocycle's set totals). The order is shared by the coach grid, the client's spreadsheet, paste and the backup .xlsx (decision 0062). Restoring from a backup isn't built, so older backups are unaffected for now; the restore must read columns by header.
- **Commas.** "10, 8, 6" is one value per set, like "10 / 8 / 6", in Reps / time, Load, RPE and RIR. A comma list counts only when every part has a digit, so a band label such as "red, light" stays one label. Display stays "10 / 8 / 6".
- **Gold border and larger text.** The coach's spreadsheet border turns gold only while focus is inside it (editing or selecting cells) and returns to the normal line colour when focus leaves, so the gold marks where the keyboard is. A permanent 2px gold border was tried and rejected by the owner. The client's read-only spreadsheet keeps the normal border. Cell text goes from 14px to 16px and headers from 12px to 14px on both.
- **5-minute times.** Working hours and time off now take 5-minute steps; the meeting and pattern dialogs already did. **Changed from the approved plan:** clicking or dragging on the calendar still snaps to 15 minutes. At 48px an hour, a 5-minute step is 4px, so clicks would land on 10:05 when 10:00 was meant. Any 5-minute time can be set in the dialog. Changing `SNAP_MINUTES` to 5 is a one-line change if Matt prefers. Client open times are still offered every 15 minutes (decision 0050).
- **Week average weight.** In the nutrition spreadsheet, the Average Weight cell on the last day of each week has a solid gold fill with dark, bold text (`bg-gold text-on-gold`) in both themes, and screen readers hear "Week average weight". A gold outline was tried and rejected.
- **One New button.** The Programs card's separate New Mesocycle / Nutritional / Personal Training Program buttons are one secondary **+ New** button that opens a menu of the client's live services (following the type filter). `ActionsMenu` gained a `button` trigger for this. Help pages updated.
- **Help.** The shared editor page has a Supersets section with an example, and its column table follows the new order.

## Manual checks

1. Open a client: Programs is the first card.
2. Open a PT program's Spreadsheet: columns run Sets, Reps / time, Load, Per side, Load mode, Unit, RPE, RIR, Notes. A mesocycle keeps RIR goal and Muscles after Exercise.
3. Type `10, 8, 6` in Reps / time on a 3-set exercise: it shows `10 / 8 / 6`. With Load mode Band, type `red, light` in Load: it stays as typed.
4. The coach spreadsheet's border turns gold when you click into it and back when you click elsewhere; the client spreadsheet has no gold border. Text is larger. Check light and dark themes, and that long notes still wrap.
5. Profile settings → Availability: working hours accept 10:05. Time off too.
6. A nutrition week with at least three weigh-ins: the last Average Weight cell is gold with dark text in both themes.
7. Programs card: **+ New** opens a menu with one item per live service; choosing one creates the program. Escape closes the menu.
8. Help → Personal training → Supersets: the example shows the bar and pills.

## Programs card and the client's Programs page (owner request, 2026-12-03)

- The client page's Programs card lists only programs that aren't archived. Under the list, **Show archived (N) →** appears when there are archived programs (counting the type filter) and opens `/coach/clients/:clientId/programs`, keeping the type filter.
- That page lists every program: not archived first (most recently edited first), then archived (most recently archived first), under "Current and drafts" and "Archived". Search matches title or theme; chips filter by type; All / Not archived / Archived filters by status. Filters live in the URL. Rows and their ⋯ actions are the card's own (`ProgramList`), so make current, duplicate, download, archive, restore and delete behave the same.
- Archived rows also show their archive date.

Manual checks: the card hides archived programs and shows the link only when some exist; the link keeps the type filter; on the page, search, type and status filters combine, the order is as above, Restore from the page moves a program back to the card, and the back link returns to the client.
