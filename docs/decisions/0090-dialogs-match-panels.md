# 0090 — Dialogs match the panels

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · NFR-06

Follows 0073 and 0086. Pages lost their divider lines and outlined boxes, but dialogs still had an outline, a rule under the title and a rule over the buttons.

- **Shell (`Dialog`).** No border. A deeper shadow (`--shadow-dialog`) lifts it off the scrim, so it reads like a page panel floating above the page. The title uses the section heading size (18px).
- **Rules only while scrolling.** The rule under the title shows only while content is scrolled up out of sight, and the rule over the buttons only while more content is below. A short dialog is one unbroken surface. The rules fade in and out over 150ms.
- **Inner boxes.** Outlined boxes inside dialogs become fills with no border, following "no new boxes inside a panel" (0073): the meeting request is a gold tint, the cancel reason and "Also delete its programs" are a red tint, and the pattern notes and the Next meetings preview use `surface-raised`. The meeting dialog's Notes section loses its top rule; its heading sets it apart.
- **Kept.** Table and list row dividers (0073), option pickers whose border shows the selection (Add a service), the import drop zone's dashed outline, and the command palette's rules around its search field.

## Follow-up: grouping, title, padding, weight

- **Grouped boxes.** Related fields sit in raised, borderless boxes (`DialogSection`, `DIALOG_BOX`) so a long dialog reads as a few widgets, not one long form. In the meeting dialog: the client's request, Change this meeting only, Attendance, Price, Notes and Resources each have a box. Controls inside keep the darker input fill.
- **Title.** `Dialog` takes `titleAside`: quieter text after the title with more space before it. The meeting dialog shows the day in the title and the time range as the aside.
- **Padding.** Dialog bodies are 20px (24px from the small breakpoint), with extra room at the bottom, header and footer. Hand-written bodies were raised to match.
- **Weight.** Inside a dialog every text weight is one step lighter again (normal 340, medium 410, semibold 480, bold 580).

## Manual review

- [ ] Open a short dialog (Remove program, a billing confirm) in dark and light themes: no outline, no lines, the shadow sets it apart.
- [ ] Open a long dialog (a meeting's details, New repeating meeting): scroll and check that the lines under the title and over the buttons appear only when content is hidden there.
- [ ] A meeting with a client request, cancelling a meeting, and deleting a service with programs: the tinted boxes read clearly in both themes.
- [ ] At phone width, check the title, the close button and the buttons at the bottom.
- [ ] Open a meeting: the time is greyer than the day, each group is its own box, and the bottom of the dialog has room when scrolled to the end. Text looks lighter than on the page.
- [ ] Scroll a long dialog: a fade shows at the bottom while more is below and at the top once you scroll down. It replaces the lines (follow-up to the scrolling rules above).
