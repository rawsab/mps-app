# 0089 — Coach breadcrumbs

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · NFR-06

The "Coach workspace / Clients" breadcrumb from 0085 is now plain text with no pill, starting in line with the page title (owner preferred it to the pill). It is the shared `Breadcrumb` component.

- Sidebar pages show "Coach workspace / Page": Clients, Meetings, Billing, Templates and Activity.
- Pages under a client show the full trail, and earlier steps are links: "Coach workspace / Clients / Maya Chen" on the client's page, then "/ Programs", "/ Past meetings", "/ All statements", "/ Activity history", "/ Import file.xlsx", or the program's name. The program name follows a rename in the editor.
- The trail replaces the "← Client" back links on those pages, so there is one way back up.
- A nutritional program opened from somewhere else, such as an Activity item, keeps its back link to that place. The coach's training log views do too, since they are usually opened from Activity.
- While a page loads, the trail shows what is known and the last step appears once loaded.

## Manual review

- [ ] Clients → a client → a program: each step reads right, and the links go back up.
- [ ] Rename a program in the editor: the last step changes with it.
- [ ] A long client or program name at phone width wraps or shortens without sideways scrolling, and the bell doesn't cover it.
