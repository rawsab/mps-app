# 0088 — Activity bell

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, NFR-06

The owner asked for a bell at the top right of the coach workspace, so unread Activity is always easy to see. This reverses the "no notifications bell" note in 0086.

- A round bell button sits at the top right of every coach page, level with the breadcrumb. It opens Activity.
- With unread items, a gold pill with dark text shows the count on the bell's corner (99+ above 99). It fades out as items are read, like the sidebar count. The sidebar count stays grey.
- It is part of the page and scrolls away with it. It is not sticky.
- Screen readers hear "Activity, 3 unread".

## Manual review

- [ ] On each coach page, desktop and phone, dark and light: the bell is at the top right, level with the breadcrumb, and covers nothing.
- [ ] The count matches the sidebar's Activity count. Mark all as read makes the pill fade out.
- [ ] Scrolling down, the bell scrolls away with the page.
