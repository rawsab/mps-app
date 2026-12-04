# 0085 — Clients visual pilot

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, NFR-06

- Shared page titles are 34px on phones and 42px from the small breakpoint up. Client management has a short subtitle and more space before its overview.
- The Clients overview uses a softly warm **To review** card (`#E7E4DD` in dark mode, `#E2DED2` in light mode) for unread activity and charcoal cards for Services and New this month. The count links to unread Activity, and the latest unread items remain available from the card. Invitations and Upcoming today sit in charcoal cards below the overview. The total beside the Overview heading and the monthly count both include all client records visible to the viewer. The monthly count uses the viewer's time zone and the creation timestamp. Services count each client's live enrollment once per service.
- The roster uses raised surfaces and faint row dividers. Compact filled status and service labels replace the outlined labels there. All, Active, and Invited are shortcuts for the existing URL-backed status filter. The Status menu still supports combinations. Shared search destinations and Help use the Invitations label.
- The Clients header has a padded **Coach workspace / Clients** breadcrumb pill. The roster toolbar uses 34px desktop controls with larger touch targets. The scroll area sits inside the rounded roster frame.
- The owner kept review and meeting previews above the roster and kept Name and Email in separate columns. The account-status spotlight moved from invitations to unread activity. The cards share a 12px gap. The app uses Geist, 12px card corners, and pill-shaped text buttons. New client uses a filled circle with a plus cutout. The coach sidebar and drawer use a solid surface slightly lighter than the page canvas.
- On wide screens, both overview rows share four equal columns. To review, Upcoming today, and Invitations each span two columns. Services and New this month share the two columns above Invitations. The loading layout uses the same grid.

## Proposed activity chart

Try **Client activity · Last 7 days** in the New this month slot. Use a total and one gold column per day, with the full Activity page available for detail. Reuse the existing Activity stats and column chart so counts agree with the feed and respect staff access. The existing daily totals include all feed events. A training and nutrition breakdown by day would require a separate data change.

## Manual review

- [ ] Open Clients as an admin in dark mode. Check the To review count, the sidebar, and the roster search. Scroll the table sideways and check the bottom corners.
- [ ] Try the quick status filters, a combined status filter, search, and column resizing. Open each invitation list with a nonzero count.
- [ ] At phone width, check that the cards stack, the filters open within the page, and the roster scrolls inside its frame. Check a long page title and the light theme.
