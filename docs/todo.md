# To-do

## Resume here (2026-12-18)

Resend is set up on the hosted `mps-test` project but the first test email has not arrived. Next session, start with these, in order (decision 0112):

1. **Find out why `rawsab04@gmail.com` got no email.** The SMTP password reached Supabase (the CLI reports it unchanged), so look at the trigger first. The hosted frontend is still the old build with no Staff page, and Forgot password stays silent for an address without an account. Test with Supabase dashboard, Authentication, Users, **Invite user**, and read Resend, **Logs**, for the reason (rejected, bounced or never received). Check spam too.
2. If that email arrives: check the sender (`app@modernphysiquesystems.com`), the logo and that the link opens `https://mps-test.mps-app.workers.dev/auth/callback`.
3. **Deploy the new frontend** to Cloudflare (the Worker `mps-test`, see decision 0067) so the hosted site has the Staff page. Needs explicit go-ahead. Then test an invite from the Staff page.
4. **Rotate the Resend API key.** It appeared in a chat transcript. Create a new key, update `supabase/.env`, run `supabase config push` for auth only (answer `n` to storage), then delete the old key.
5. Reload the Help search index seed (`supabase/seed/help_chunks.sql`) on the hosted database. It was rebuilt locally.
6. Check hosted storage: a config push answered Yes to the vector storage change, which needs the Pro plan. No error was shown. Confirm nothing is broken.
7. Push the local commits to GitHub when asked.

Then the owner's list below: Google Calendar (needs a Google Cloud project), manual meeting reminders, Staff in the command palette.

## Top priority (owner, 2026-12-06)

Do these before anything else below.

- [ ] Resend email: invitation emails, creating new accounts as admin, and password reset emails, all sent through Resend (replaces local Mailpit on the hosted server). Needs a sender domain and DNS records from the owner; see also "Resend SMTP for the test server" under Next up (2026-11-25).
- [ ] Google Calendar integration (decision 0064; open questions Q14 to Q20 in decision 0097). Needs authorization for a Google Cloud project.

## Clients visual pilot (2026-12-04)

- [x] Build the Clients pilot and increase shared page title sizes (FR-02, NFR-06, decision 0085).
- [x] Compact the Clients filters and add a workspace breadcrumb.
- [x] Feature invitation follow-ups and refine typography, corners, and widget spacing.
- [x] Highlight unread activity, refine the plus icon and breadcrumb, and update the sidebar and roster frame.
- [x] Align both rows of the Clients overview to one desktop grid.
- [x] Tighten To review rows and use filled labels in the preview.
- [x] Move Invitations into the smaller slot and add the seven-day Client activity chart.
- [x] Make the Upcoming today overflow count open the full list for today.
- [x] Align the Clients pilot with the owner's reference mockup: off-white To review card, smaller titles, quiet links, grey sidebar counts, one toolbar row, live subtitle, roster avatars (decision 0086).
- [x] Bring dialogs in line with the panels: no outline, rules only while scrolling, tinted inner boxes (decision 0090).
- [x] (built 2026-12-04, decision 0091) Program editors in panels: training editor, Session, List View, Nutrition program.
- [x] New client form in a panel; Overview stays visible while it is open.
- [x] (approved by the owner and Matt, 2026-12-06) Owner visual review of the Clients pilot before using the card and roster treatments elsewhere.
- [x] (built 2026-12-04 and 2026-12-05, decisions 0091 and 0092) Roll out the Clients pilot design to the remaining coach and client pages. Reuse the header, card, filter, and table treatments where they fit each page (decision 0085, NFR-06).

- [ ] (2026-12-07, decision 0110) Emails, step 1 built: templates and `pnpm emails:build` preview; owner review pending. Next: wire Resend SMTP, admin-created accounts (clients and staff), invite vs reset wording on `/auth/callback`, expired-invite path for clients, email-change flow.
- [x] (built 2026-12-08, decision 0111; owner review pending) Add people and send invites: coaches create and invite their own clients, admins manage staff, password resets, expired-link recovery. Resend SMTP and hosted settings done 2026-12-18 (decision 0112); first test email pending. Still open: Staff in the command palette.
- [ ] Manual meeting reminders: Matt sends a reminder email by hand from a meeting (never automatic; FR-11). Needs its own template.

## Matt's answers, 2026-12-05 (decision 0097)

Full record: `docs/decisions/0097-matt-answers-2026-12-05.md`. Work it unlocks, in his order:

- [x] (built 2026-12-06, decision 0098; owner review pending) "?" for reps or weight: the client sees "?" and enters the real number when training (Q1).
- [x] (built 2026-12-06, decision 0099; owner review pending) PT clients record what they did and can swap an exercise; coach sees it next to the prescription (Q2).
- [x] (built 2026-12-06, decision 0100; owner review pending) Repeating program that runs until the coach stops it. Optional one-week override later (Q3).
- [x] (built 2026-12-06, decision 0102; owner review pending) Nutrition document: client sees only the latest version. Replaces the "open earlier versions" idea below (Q4).
- [x] (built 2026-12-06) Warm-ups: allow as part of the session, not only before it. Wording change (Q5).
- [x] (built 2026-12-06, decision 0103; owner review pending) Day notes and exercise notes, both collapsible; day note shows in the client copy (Q7).
- [x] (built 2026-12-06, decision 0104; owner review pending) Copy to another client starts as a draft (already true, 0080); template library for mesocycle and PT (Q8).
- [ ] Nutrition templates (bulking and cutting). Wait for the nutrition measures rework (Q11), since a nutrition program is not a `ProgramDraft`.
- [ ] Reschedule: clients give a preferred time and range and never see the coach's open times. Reverses 0050; admin still sees trainers' hours (Q9, Q10).
- [ ] Nutrition measures chosen per client when creating the program, with default cadences (Q11); calorie goal from any week (Q12).
- [ ] Google Calendar (0064): Workspace account, client invitations, same video link, "No" only shows, app-only emails. Decide two-way sync (Q14 to Q20).
- [ ] Ask Matt: where copy and paste failed (Q6), and whether a plain Gmail account is acceptable (Q14).
- [ ] Ask Matt: should mesocycle clients be able to swap an exercise too, like PT clients (decision 0099)? Their set totals follow the planned exercise's muscles, so a swap would need a way to say which muscles it trains.

## Ideas to plan (2026-12-05)

- [ ] (owner idea, 2026-12-19) "Connect Google account" for coaches and clients. It lets them sign in with Google and gives access to Google Calendar. Link Google to the signed-in invited account with Supabase `linkIdentity`. Never match by email, so `clients.auth_user_id` stays bound only by `invite-client`. Shares one Google Cloud OAuth client and consent screen with Google Calendar sync (decision 0064). Open: Google verification for calendar scopes, and disconnecting Google when it is someone's only way in. Write a decision record first. Needs authorization for hosted setup.
- [x] (built 2026-12-05, decision 0093; owner review and notice wording pending, nutrition not covered) Styled export: exporting a program as a document or spreadsheet downloads a finished, client-ready file. Black, grey and gold colouring, a formatted title and description section, the MPS logo, and additional details and a use notice at the bottom. Follow the layout of the files in `samples/` closely, but make them look nicer. Never copy or quote `samples/` content into committed files.
- [ ] AI assistant for coaches (plan: `docs/ai-assistant-plan.md`, decision 0094). Side panel in the coach app.
  - [x] Phase 1 (2026-12-05): Edge Function `assistant`, read tools, propose-only time off, daily limit, tests. No screen yet.
  - [x] Phase 2 (2026-12-05, decision 0095): Ask Arnold side panel from the sidebar, whole answers, safe Markdown, Help page, privacy note. Owner review pending. Streaming skipped for now.
  - [x] Phase 3 (2026-12-05, decision 0096): confirm card saves time off, change record in `assistant_changes`. Owner review pending.
  - [x] Links and link cards, live programs by default (2026-12-07, decision 0108). Owner review pending; redeploy the function with the rest.
  - [ ] Deploy Ask Arnold to the hosted test server (checklist in decision 0096; needs explicit go-ahead).
  - [x] Help-docs search (2026-12-06, decision 0105). Index built 2026-12-06.
  - [ ] Phase 4 onward (plan: `docs/ai-assistant-plan.md`, "Phase 4 onward"):
    - [x] (built 2026-12-06, decision 0106) A. Reads and read widgets: client summary, `get_program_day`, `get_exercise_history`, open times, pending items, trends, last update, billing; tool router, page context, stat and list widgets.
    - [x] (built 2026-12-06, decision 0106) B. Low-risk writes and action widgets (accept or decline requests, record attendance, reschedule), generic confirm card, undo.
    - [x] (built 2026-12-06, decision 0106) C. Programs: duplicate, assign template, draft edit with named edit kinds (sets, reps, swap exercise, notes, rename, add or remove day or week), validated against `ProgramDraft`, diff widget, new draft for live programs.
    - [x] D (part 1, built 2026-12-07, decision 0109; owner review pending). Daily digest on the Clients page.
    - [ ] D (part 2). Drafting (check-in messages, note summaries).
    - [ ] E. Audit screen for `assistant_changes`, streaming. (Hosted deploy done 2026-12-06; Golden-question evals: `pnpm spike:assistant`, 18 questions.)
    - [x] Owner answered the five questions (2026-12-06, recorded in the plan). Ask coaches what they ask most after phase A.
    - [x] (2026-12-06) Phase A/B: starter questions including "What does my day look like?"; system-prompt rule for out-of-scope questions (short answer, then a one-line limit); payment action widget with confirm.
  - [ ] Ask Matt which questions coaches would ask; the plan uses the owner's guesses. (Not in his 2026-12-05 answers.)

## Owner requests, 2026-12-03 (Matt's list: app requests, bugs)

Triaged against the code on 2026-12-03. Matt is non-technical: questions back to him go in plain words. Order agreed: quick fixes, then the live-session view, then PT client recording and preview, then the import (0068) and the rest.

**Already there or partly there (tell Matt, small fix where noted)**
- [x] (built 2026-12-03, decision 0071) Repeating meetings with no end already work (leave **Ends on** blank), but only the next 12 weeks are generated (`pt_horizon_days`, topped up hourly), so the calendar looks like it stops. Show patterns further ahead.
- [x] (built 2026-12-03, decision 0070; calendar click and drag kept at 15) 5-minute times: the meeting and pattern dialogs already allow them. Calendar click and drag (`SNAP_MINUTES`) and working hours (`step={900}`) still snap to 15.
- [x] (built 2026-12-04, decision 0080) Copy a program for another client: **Copy for** in the Duplicate dialog. Templates is still a placeholder.
- [x] (2026-12-04) Google Calendar (0064): seven questions reworded in the "Questions for Matt" doc.

**Sections in panels (decision 0073)**
- [x] (pilot built 2026-12-03) `Panel` component; the coach's client page in panels.
- [x] (built 2026-12-04) Roll out: Clients, Meetings, Activity, client Home, Services, Personal Training, Training, Nutrition, Billing (coach and client; one box per stat tile), Profile settings.
- [ ] Owner review: the outlined blocks kept inside boxes (repeating patterns, billing summary and statements).

**Client Home widgets (decision 0074, owner request 2026-12-04)**
- [x] (built 2026-12-04 on branch `client-home-widgets`) This week percentage and day columns, Training, Calories and Body weight cards, From your coach, date tile on the next meeting.
- [x] (built 2026-12-04, decision 0075) Mesocycle dashboard with the same widgets; the logo links home.
- [x] (built 2026-12-04, decision 0076) Client Meetings page: next and after that, calendar with past meetings, repeating and one-off meetings.
- [x] Owner review in the browser, then merge to `main` (merged 2026-12-04).
- [ ] Later: protein, carbs and fat (after Nutrition measures); a per-week calorie goal for the ring.

**Bug**
- [x] (built 2026-12-03, decision 0069) Supersets don't show in the spreadsheet view and can't be set there (only the list view shows them). Matt also wants supersets and straight sets told apart (gridlines or colour).

**Small**
- [x] (built 2026-12-03, decision 0070) Programs first on the coach's client page (now third, after Recent updates and Meetings).
- [x] (built 2026-12-03, decision 0070) Comma as well as slash for per-set values.
- [x] (built 2026-12-03, decision 0070) Spreadsheet column order: Day/Focus, #, Exercise, Sets, Reps/time, Load, Per side, Load mode, Unit, RPE, RIR, Notes (his list leaves out Section).
- [x] (built 2026-12-03, decision 0070) Gold border around the program; larger text in the spreadsheet.
- [x] (built 2026-12-03, decision 0071) Optional meeting title ("Nutrition Check-In").
- [x] (built 2026-12-03, decision 0071) Client's last sign-in.
- [x] (built 2026-12-03, decision 0071) "Stack" load mode (machine pin number).
- [x] (built 2026-12-03, decision 0070) Highlight the week's average weight in the nutrition spreadsheet.

**Medium**
- [x] (built 2026-12-06, decision 0098) "?" for reps or weight (to be found on the day); a distinct value, not null.
- [x] (coach side built 2026-12-03, decision 0072: Compact load) Collapse or hide columns (Per side, Load mode, Unit). Hiding them from a client, per program: built 2026-12-04, decision 0079.
- [x] (built 2026-12-04, decision 0078) Sections per day (was per week).
- [x] (built 2026-12-04, decision 0077) Preview as client: a Client preview tab in the editor.
- [ ] Hide open times from clients; admin sees trainers' hours. (Confirmed by Matt 2026-12-05, decision 0097; reverses 0050.)
- [x] (built 2026-12-03, decision 0072) Zoom (100% to 75%).
- [x] (built 2026-12-04, decision 0081) Nutrition: dated notes that accumulate (shared with the client; Matt to confirm).
- [ ] Nutrition: a calorie goal per week (Matt said yes, from any week; decision 0097).
- [x] (built 2026-12-06, decision 0102) **Nutrition documents.** Matt writes a document for each client and sometimes updates it during the program (owner's assumption, 2026-12-03, Matt to confirm). Upload a file to the nutrition program; keep every version with its date; the client sees **only the latest** (Matt, 2026-12-05, decision 0097). Reuse the meeting resources pattern (private bucket, signed URLs). A sample is in `samples/` (MPS IP; never commit or quote it).

**Large**
- [x] (built 2026-12-03, decision 0072: Session view and its own window) Vertical, Word-style view for live sessions (his "single biggest improvement"), with zoom and collapsed columns.
- [x] (built 2026-12-06, decision 0099) PT clients record what they did; clients can swap an exercise. The coach's prescription stays unchanged.
- [x] (built 2026-12-06, decision 0100) Repeating program as an alternative to adding weeks.
- [ ] Nutrition measures: meals, protein, carbs, fat, body fat, waist, steps, progress photos; optional for publishing. Overlaps the top of his nutrition document.

**Questions for Matt** (plain words): what should change about warm-ups; where copy and paste didn't work for him; what the client sees and does with "?"; whether clients recording results and swapping exercises (his program unchanged) is what he means; what a repeating program is; whether clients should never pick times; daily or weekly nutrition measures, and chosen per client; a calorie goal for each week from any week; confirm the nutrition document assumption above; and whether dated nutrition notes should all be shared with the client (decision 0081).

## Next up (2026-11-27): Word/Excel import (decision 0068, M7)

**Start here next session:**

1. Commit the uncommitted work (Services headings, Home to-dos first, decision 0068, fixtures.md, this file).
2. Re-read decision 0068, then start Phase A. In order: reader drift fixes (Program Theme to `programTheme`, `muscles`, `useSections`, PT week names) and reading file properties, with synthetic fixtures for varying row, day and week counts. Then the worker wrapper (cancel, 30-second stop). Then the `import_batches` migration with RLS, grants and pgTAP tests. Then the dialog, and last the review page.
3. Keep in mind: every import creates a new program; source files are never uploaded or kept; lb is preselected but the coach can choose kg.

- [x] (built 2026-12-04, decision 0083; drop-on-page and ⌘K entry not yet) **Phase A.** Import dialog, worker with cancel and timeout, full-page review and resolve, save as draft (mesocycle and PT, program only), `import_batches`, duplicate warning, load unit choice (lb preselected), reader drift fixes and file properties.
- [x] (built 2026-12-04, decision 0084) **Phase B.** Current / Another / Past program placement, program dates, replaced-program link (also closes 0061's follow-up).
- [x] (built 2026-12-04, decision 0084) **Phase C.** Past mesocycle results: pending history released at first publish, or in the commit for Past program.
- [ ] **Phase D.** Nutrition import with weigh-ins and calorie logs; restore from backup .xlsx and .json; multi-file queue.

## Next up (2026-11-25)

- [x] **Hosted test server for Matt** (decision 0067, built 2026-11-25).
- [ ] **Resend SMTP for the test server**, so Matt can try invitations and password resets with a real address. Needs a sender domain and DNS records from the owner.

## Next up (2026-11-24)

- [ ] **Owner's manual UI checks** for decisions 0059 to 0066 (each record has a checklist).
- [ ] **Owner's answers** needed: day notes for PT programs (decision 0061) and the seven Google Calendar questions (decision 0064, which also needs authorization for a Google Cloud project).
- [ ] Optional follow-ups: availability and time-off notes inside the calendar's New meeting dialog (0066); archiving a replaced program only when its copy is first published (0061); restoring a program from its .json file (0062; built 2026-12-04, decision 0082, menu item hidden for now at the owner's request).

## Next up (handoff, 2026-11-20)

Development is moving from Claude Code to Codex. Agent instructions now live in `AGENTS.md` (`CLAUDE.md` just imports it). In priority order:

- [x] **Reset the local DB first.** Done 2026-11-24: `pnpm test:db` (1067) and `pnpm test:api` pass. Run `pnpm db:start && pnpm db:reset`. Manual testing left state that makes `023`, `026` and `030` fail. Then confirm `pnpm test:db` is fully green and `pnpm test:api` passes.
- [x] **Billing: client screens and "I've sent it"** (decision 0055, built 2026-11-21). Manual UI checks are in `docs/status.md`.
- [x] **Payment notices in Activity / To review** (decision 0055 follow-up, built 2026-11-21).
- [x] **Coach search and sidebar clients list** (decision 0054, owner request, 2026-11-21). A ⌘K / Ctrl+K command palette for clients, pages and sections; active clients nested under Clients in the sidebar. Manual UI checks are in `docs/status.md`.
- [x] **Skeleton loading** (decision 0056, owner request, built 2026-11-21). Manual UI checks are in the decision record.
- [x] **Help pages for coaches** (decision 0057, owner request, built 2026-11-21). MDX pages with live examples and section search. Manual UI checks are in the decision record.
- [x] **Help phase 2** (decision 0057, "Phase 2 plan"), in this order:
  - [x] `<Demo>` player (autoplay in view, Pause, reduced-motion final frame) and spreadsheet demos 1 to 3 (built 2026-11-21; waiting for the owner's review before more demos).
  - [x] Separate Mesocycle and Personal training pages, with shared editor text (built 2026-11-21).
  - [x] More editor detail and step-by-step guides in the shared editor text, with the paste review and publish readiness demos (built 2026-11-21).
  - [x] New pages: Roles and permissions, What clients see. (built 2026-11-21)
  - [x] Nutrition demos: a week filling in, and missing entries with a correction (built 2026-11-21).
  - [x] Meetings, new Availability and open times page, and Billing, with demos 7 to 10. (built 2026-11-21)
  - [x] Fill in Clients, Activity, Nutrition, Profile settings and Getting started, then an accuracy pass (built 2026-11-21).
- [x] **Client menu** (decision 0058, owner request, built 2026-11-21): Meetings and Billing in the client menu, with services under one Services item when there are two or more. Manual UI checks are in the decision record.
- [ ] **Owner's manual UI checks** for decisions 0043–0054 (checklists are in each decision record and in `docs/status.md`).
- [x] **Scheduling phase C** (decision 0050, built 2026-11-21): a client list of all upcoming meetings, each with the reschedule/cancel dialog. Manual UI checks are in the decision record.
- [ ] Pick the next roadmap milestone. Audit M4–M6 exit criteria first (see "Handoff" in `AGENTS.md`).
- [ ] Later candidates: Playwright e2e tests (promote the smoke script to `tests/e2e`), ESLint and a formatter, an `audit_events` table. The owner's backlog is at the end of "Next milestone" in `docs/status.md`.

### Things to know

- The repo is public on GitHub as a portfolio project. Don't commit anything from `samples/`; it's MPS intellectual property and gitignored. Keep local seed people fictional on `@example.test`.
- Never run browser automation or screenshots without the owner's explicit OK for that round.
- The local stack may still have an unrelated Supabase project running (`mps-demo-verification`). Stop it with `pnpm exec supabase stop --project-id mps-demo-verification` if ports clash.

## Owner meeting, 2026-11-24

Owner requests, not yet ordered. Each needs a decision record when built.

- [x] **Delete exercise rows in Spreadsheet view** (mesocycle and PT). Built 2026-11-24, decision 0059.
- [x] **Rename in place** (built 2026-11-24, decision 0059). A faint pencil next to each PT week name, and next to the program title on program pages, to edit the name where it is.
- [x] **One-off PT programs, built a day at a time** (duplicating built 2026-11-24, decision 0061). Open question for the owner: separate notes for each day needs a new day notes field; see decision 0061. Days can be duplicated, and each day has its own notes. The most important part is **duplicating a PT program**. The coach's routine: build a program and go through it with the client, adding notes. Then duplicate it; the old one is archived and the copy becomes current (perhaps a dialog with buttons for this). Change the copy (values, add or remove exercises), go through it with the client, and repeat.
- [x] **Clients can see their archived programs** (built 2026-11-24, decision 0060).
- [x] **Help search results hidden behind page content** (fixed 2026-11-24): the sticky sidebar and the animated page each had their own layer, and the page was drawn on top.
- [x] **Back up programs** (built 2026-11-24, decision 0062): spreadsheet (.xlsx) and program file (.json). Restoring from a file is not built.
- [x] **Plan two-way Google Calendar sync** (planned 2026-11-24, decision 0064; waiting on the owner's answers to its seven questions and on authorization for a Google Cloud project). Covers one-off and repeating meetings, descriptions and meeting links, rescheduling, cancelling, and inviting and notifying clients. Plan only for now; any hosted Google project needs explicit authorization.
- [x] **Meeting conflicts** (built 2026-11-24, decision 0063): a Conflicts section on the coach Meetings page.

## Owner requests, 2026-11-24 (second round)

- [x] **Publish only with changes** (built 2026-11-24, decision 0065). Includes changes that were all undone.
- [x] **Faded icons for archived programs** (built 2026-11-24, decision 0065).
- [x] **Create meetings from the calendar** (built 2026-11-24, decision 0066): click, drag or New meeting.

## Planning session, 2026-11-20

Open work from the 2026-11-20 planning session. Done so far: answered requests leave "To review" (decision 0043), required-field asterisks, mesocycle progress on the program page, and service request answers (decision 0044). See `docs/status.md`.

## Housekeeping

- [x] Commit the work so far (one commit, including the earlier MeetingsCard, sidebar glow and `index.css` changes, which share hunks with it).
- [x] Restore Maya's local services. `pnpm db:reset` on 2026-11-20; full pgTAP suite passes (834).
- [ ] Manual UI checks for everything above (checklists in decisions 0043 and 0044 and in the chat).

## PT sessions: coach view (plan item 4)

Done: decision 0047. Manual UI checks pending. One change from the plan: the attendance to-dos are one card per meeting, under a "N past sessions need attendance" heading.

- [x] **Attendance.** Once a meeting has started, its dialog offers **Completed** and **No-show** (existing `completed` and `no_show` statuses, already frozen at the DB layer).
  - [x] `correct_attendance(id, status, reason)` writes to a new `meeting_attendance_changes` audit table and can set a meeting back to "not recorded".
  - [x] Meetings page to-do: "N past sessions need attendance", reusing the existing to-do list.
- [x] **Shared notes.** A new `meeting_shared_notes` table, separate from the staff-only `meeting_notes`, so no policy change can expose private notes.
  - [x] Written by `save_meeting_shared_notes`. Clients read their own; staff read clients they can access.
  - [x] `meeting_document` gains `sharedNotes`. The meeting dialog gets a "Shared with client" field; existing notes are labelled "Private to staff".
- [x] **Resources** (always shared with the client).
  - [x] Private `meeting-resources` bucket (images, video, PDF; 50 MB cap) and a `meeting_resources` table. Link resources too, for long videos.
  - [x] Uploads go to `{client}/{meeting}/{uuid}.ext`; `add_meeting_resource` checks the path and records the row. Clients read through signed URLs, as with profile photos.
  - [x] The meeting dialog lists resources, with upload, add link and remove. Removing deletes the file and the row.
- [x] **Meetings card:** an Upcoming / Past switch. Past shows the latest 5, then "View all", which opens a full history page, `/coach/clients/:id/meetings`, modelled on Recent updates → activity history.
- [x] **Pattern changes:** ending a pattern also keeps meetings that have shared notes, resources or recorded attendance.
- [x] RLS, grants and pgTAP tests in the same migration for every new table, function and bucket.
- [x] Backlog note: cascading deletes (client or service) remove resource rows but not their stored files.

## Client Personal training page and navigation (plan item 3)

Depends on the PT sessions work above. Done: decisions 0051 (navigation) and 0052 (dashboard). Manual UI checks pending. One change from the plan: the weekly chart uses `ColumnTrend` (moved to `components/`), not `ColumnChart`.

- [x] **Navigation:** Home · Mesocycle · Personal training · Nutrition · Progress.
  - [x] `clientSections` splits per service, and the guards follow.
  - [x] The phone tab bar labels Personal training "PT" (full name for screen readers); 320px is the target width.
  - [x] Mesocycle moves to `/mesocycle` and `/mesocycle/:programId`, and `/training/*` redirects there. The Mesocycle list shows mesocycle programs only.
  - [x] Personal training gets `/personal-training` (the dashboard) and `/personal-training/:programId` (reuses `TrainingProgramView`).
  - [x] Update Home's service links, back links and activity links.
- [x] **Dashboard**, laid out like Home:
  - [x] Top row: "Next session" (`UpcomingMeeting` filtered to PT-tagged meetings) beside "Your program" (the current PT program, plus other published PT programs).
  - [x] Progress: sessions completed, sessions this month, weekly streak, and attendance rate (completed out of completed + no-show + late-cancelled). A 12-week sessions-per-week column chart, moving `ColumnChart` from `ClientsOverview.tsx` into `components/`.
  - [x] Upcoming: the next 4 weeks.
  - [x] History: past sessions, newest first, with "Show more". Rows show notes and file markers and open the shared notes and resources. Unrecorded past sessions show as "Past" and don't count.
  - [x] Stats as pure functions in `src/domain/scheduling/ptStats.ts`, with unit tests.

## Small follow-ups offered

- [x] Optionally show the mesocycle progress bar on the coach's client log view too (client-only today).
- [x] ~~Optionally use the grey inbox icon for the other "all clear" states on the Clients page.~~ Declined (2026-11-20): the owner prefers the green tick for "All caught up." and "No upcoming meetings."; only Follow up's "All done here." uses the inbox.
- [x] Optionally apply the roomier card spacing to the service request modal too.
- [x] `list_pending_service_requests` still returns `unread`, which nothing displays. Dropped (migration 00050).
