# 0092 — Client side in the new design

Date: 2026-12-05 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · NFR-06

- **Feature card:** one `Panel tone="feature"` on the main widget of each client page: Home (next meeting), Mesocycle (next workout), Personal training (your program), Billing (balance), Meetings (next meeting), Nutrition (today's entry, a green fill once done).
- **Widgets:** `StatCard`, `Panel` and the Home cards share one surface (`bg-surface`). Boxes nested inside a panel or dialog use `bg-surface-raised`. Widget and panel titles are one size (16px, semibold).
- **Outlines:** day tiles, exercise boxes, totals, meeting boxes and badges are tinted fills. "Done" is green, "selected" a stronger fill. Week by week uses fills only: solid, half, pale, striped, grey.
- **Breadcrumbs:** every client page starts with "Home" (`Breadcrumb root="Home"`); coach Help, Profile settings and the client log have trails too.
- **Progress page:** tabs by service (`?service=`), small widgets and one large widget per service (Week by week and muscle sets; Sessions per week; the nutrition chart).
- **Nav:** the top bar keeps its words with one gold line that slides under the current one (owner preference); the Services menu items are filled rows like the coach sidebar. The phone tab bar is a solid surface with no rule. Order: Home, services, Meetings, Progress, Billing.
- **Services page (phone):** archived programs sit in a dropdown under each service.

## Manual review

- [ ] Light mode: gold fills, feature cards (plain white), tabs and badges.
- [ ] Phone: Progress tabs, Services dropdowns, tab bar, feature cards.
- [ ] Client nav: the gold line slides between words, lands under Services for a service page, and survives a window resize.
