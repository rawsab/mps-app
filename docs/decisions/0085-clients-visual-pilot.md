# 0085 — Clients visual pilot

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, NFR-06

- Shared page titles are 34px on phones and 42px from the small breakpoint up. Client management has a short subtitle and more space before its overview.
- The Clients overview uses a warm, light card for invitation follow-ups and charcoal cards for Services and New this month. The total beside the Overview heading and the monthly count both include all client records visible to the viewer. The monthly count uses the viewer's time zone and the creation timestamp. Services count each client's live enrollment once per service.
- The roster uses raised surfaces and faint row dividers. Compact filled status and service labels replace the outlined labels there. All, Active, and Invited are shortcuts for the existing URL-backed status filter. The Status menu still supports combinations. Shared search destinations and Help use the Invitations label.
- The Clients header has a **Coach workspace / Clients** breadcrumb pill. The roster toolbar uses 34px desktop controls with larger touch targets.
- The owner kept review and meeting previews above the roster and kept Name and Email in separate columns. The account-status spotlight was replaced with invitation work. The overview and review cards share a 12px gap. The app uses Geist, 12px card corners, and pill-shaped text buttons. New client uses a circled plus.

## Manual review

- [ ] Open Clients as an admin in dark mode. Check the invitation card, the spacing between widgets, and the roster search.
- [ ] Try the quick status filters, a combined status filter, search, and column resizing. Open each invitation list with a nonzero count.
- [ ] At phone width, check that the cards stack, the filters open within the page, and the roster scrolls inside its frame. Check a long page title and the light theme.
