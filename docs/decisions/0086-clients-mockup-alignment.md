# 0086 — Clients pilot, mockup alignment

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, NFR-06

Follows 0085. The owner compared the Clients pilot with a reference dashboard and chose these changes.

- **To review card.** `Panel tone="feature"` replaces the light card: near-black rising into a faint, dark gold corner with the Help grain, and plain white in light mode, like the other panels (the pale gold blended into the light page). Theme text colours apply, and the glow is capped so muted text keeps 4.5:1. An off-white card was tried first and dropped. The unread count is plain text; **View all** is the card's only link. Preview rows leave out the unread dot, since every item there is unread.
- **Density, halfway.** Page titles are 30px on phones and 34px from the small breakpoint up (were 34 and 42). Body text stays 14px. Medium panels use 18px padding from the small breakpoint up (was 20). The review preview's activity line is 12px.
- **Lighter type.** Every weight is a step lighter, set once in the `@theme` tokens: body text and `font-normal` 380, `font-medium` 460, `font-semibold` 540, `font-bold` 640 (were 400, 500, 600 and 700). Geist is variable, so these render exactly.
- **Less gold.** `TextLink` is muted text with a → and no underline, everywhere, so the `arrow` prop is gone. Sidebar counts are grey pills. Gold stays for the main button, the current page, charts and unread dots.
- **Quieter card headers.** Overview card titles are muted labels, and the content under them uses the text colour, so the two never match. The large numbers use regular weight.
- **One switch style.** `SegmentedControl` always uses the rounded pill track (the `variant` prop is gone). Its track is a tint of the text colour, so it shows on the page, in panels and in dialogs. A thumb slides and resizes to the chosen option over 200ms (none with reduced motion). Single-choice chip filters became segmented controls: Activity (All / Focused / Unread), Programs by type, and Billing clients. Chips stay for pickers, such as days and weeks.
- **One toolbar row.** All / Active / Invited, search, Status and Services sit in one full-width row above **All clients**, which they filter. The search stretches to fill the row. A compact **New client** stays in the page header. The filter state stays in the URL.
- **Live subtitle.** "7 clients · 4 active · 2 invitations to follow up", leaving out zero parts. The Overview heading shows today's date instead of the record count.
- **Roster avatars.** Each name has the client's photo or the shared placeholder. Name and Email stay in separate columns (0085).

Not done: a notifications bell (owner declined; added later in 0088) and sidebar section labels (five items are too few). A Settings link was planned but left out, because the profile row at the bottom of the sidebar already opens the same page.

## Manual review

- [ ] Clients in dark and light themes: the To review gradient and grain, the muted card titles over white content, and View all → / View calendar → / View activity →.
- [ ] Segmented controls on Activity (filters and trend range), Meetings (calendar view), a client's Programs, Billing, and the meeting and pattern dialogs.
- [ ] The toolbar above All clients: quick filters, search, Status, Services and Clear filters update All clients. Reload keeps the filters. New client opens and closes the form.
- [ ] At phone width the toolbar wraps without sideways scrolling, and New client stays reachable.
- [ ] Other pages: links are grey with an arrow, titles are smaller, and sidebar counts are grey.
