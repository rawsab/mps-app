# 0085 — Workspace redesign

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, FR-03, FR-05, FR-06, NFR-06

The owner shared two dark workspace references. Their compact navigation, short overview and readable tables inform the MPS layout. The app keeps its logo, gold palette, Hanken Grotesk and 7px card corners. The light theme uses the same layout and darker gold for progress marks. Gold continues to identify primary actions, focus, selection and progress. Client account status uses labeled pills with semantic colors.

- **Workspace.** The coach sidebar and drawer use flat surfaces. The current section gets a raised fill and a small gold marker. Shared headers align the title and primary action. Coach and client navigation keep their existing destinations and controls.
- **Clients (FR-02).** Put compact Status, Services and invitation summaries above the roster. Service requests still appear above it when present. Move the review and meeting previews below the roster, with jump links beside the roster heading. The visible roster count follows search and filters. The page count includes disabled clients. The table keeps its existing sort, column widths and row menu. Identity markers show initials without fetching photos.
- **Client detail and Home (FR-02, FR-03).** The detail page only splits into two columns when the content area is wide enough. Home keeps to-dos first. At desktop widths, the featured This week summary sits beside them. On narrow screens, the two panels stack in reading order. The weekly totals and all task destinations are unchanged.
- **Other workspaces.** Meetings and Billing emphasize the next meeting and outstanding balance. Activity groups its filters above the feed. The calendar and program editor share a compact toolbar, and New meeting and Publish carry the gold emphasis. The program editor tabs wrap at narrow widths.

## Owner checks

- [ ] Open Clients as an admin and as a coach. Find a client by name, apply both filters, resize a column, and open a row menu. Check the count and the disabled section.
- [ ] Follow **To review** and **Upcoming today** from a filtered roster. Confirm each opens at the correct preview and the filters stay selected.
- [ ] Check both themes. On a phone, open client Home, find the next action, and check the weekly chart and bottom navigation. At 320px, confirm wide tables scroll inside their frames.
- [ ] Open Meetings, Activity, Billing and a program. Check the primary actions, dropdowns, focus indicators and editor tabs with a keyboard.
