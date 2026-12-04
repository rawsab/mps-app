# 0073 — Sections in panels

Date: 2026-12-03 · Status: implemented (owner request), manual UI verification pending

- **Goal:** most pages split their sections with thin divider lines (a top rule when stacked, a vertical rule between columns). Sections are hard to tell apart at a glance. Each top-level section now sits in its own box, so the page reads as separate areas.
- **Component:** `Panel` in `src/components/ui.tsx`. It wraps a whole section, heading included: `surface` fill, no border, `rounded-card` (2026-12-04: the owner asked to drop the border; the fill went from 50% to full so the box still stands apart from the page). Panels are spaced with a grid gap (`gap-5`), not divider lines. Padding `md` matches `Card`; `disclosure` suits a collapsible section such as Client settings.
- **Rules:**
  - Rows inside a panel keep their divider lines (`divide-y`), with no box of their own. This keeps 0009 ("repeated lists use dividers instead of nested cards") and 0048 (Record attendance rows have no surrounding box).
  - No new boxes inside a panel. Existing outlined blocks inside a section (repeating-meeting patterns, the billing summary and statements) are kept for now and reviewed with the owner.
  - Help pages, the program editor (Program, Spreadsheet, Session), tables and the calendar grid are not boxed.
  - A sidebar (a narrow side column of details beside the main sections) is not boxed (owner choice). Its sections are split by a divider line.
- **Pilot:** the coach's client page. Programs, Recent updates, Meetings and Billing on the left, each in a panel. Services and Notes form an unboxed sidebar on the right (23rem wide, so service names fit on one line), split by a divider. Client settings is a panel at the bottom of the left column, under Billing (owner request); it holds Disable access. The vertical divider between the columns is gone. The loading skeleton uses the same panels.
- **Rollout (2026-12-04, after the owner approved the pilot):**
  - Clients: To review and Upcoming today side by side. Services, Status, Follow up and Service requests stay unboxed, as before (owner choice).
  - Meetings: Next meeting and Upcoming are boxed. To-dos, Record attendance, Conflicts and Time off & extra hours stay unboxed, as before (owner choice), with their divider lines; only the line above To-dos is gone, since the boxes above set them apart. The calendar is not boxed.
  - Activity: the feed is boxed; the trends beside it are a sidebar, so not boxed.
  - Client Home: To-dos, Billing, Upcoming meeting beside Your services, Progress. Personal training: Your program, Next session beside Upcoming, Progress, History. Services: one box per service.
  - Training and Nutrition: the program list (archived programs inside it) and Resources. The workout and spreadsheet views are not boxed. The "how to use" notice at the bottom keeps its line: it's a footnote, not a section.
  - Billing (coach): one box per stat tile (owner's choice, can change later), the client list (rows no longer outlined) and the selected client's billing. All statements is boxed too. Client billing: Balance, Statements, Your prices and Payments (rows no longer outlined).
  - Profile settings: its cards are now panels, so they share the lighter fill.
  - Client Progress: one box per nutritional program. Client Meetings: one box per day; each meeting keeps its gold rule and its details box (owner request, 2026-12-04).
- **Inner boxes:** the coach's next meeting and the client's upcoming meeting were cards inside the new boxes and are now plain. Kept for owner review: the repeating-meeting patterns, and the billing summary and statement list (clients see the same statement rows).
- Help is unchanged: no Help page shows the dividers, and no section moved.
- **Follow-ups (2026-12-04):** the client's Mesocycle list box has a **Your programs** heading with the program icon, and Nutrition's matching heading gains the icon. A new `TextLink` component replaces the hand-made gold links (a gold link to another page, with the underline on the text); links inside a sentence, external links and the grey sign-in links keep their own styling.
