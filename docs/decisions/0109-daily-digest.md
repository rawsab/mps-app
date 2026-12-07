# 0109: Daily digest on the Clients page

PRD links: FR-01, NFR-08. Extends decisions 0094 and 0106 (phase D, daily brief).

- **What it is.** One short paragraph from Arnold above the Overview: today's meetings, client requests waiting, attendance not recorded, unread updates, unpaid balances and active clients with nothing logged in 7 days. If none apply, it says nothing needs attention. Bold marks names and numbers.
- **Facts, then words.** `assistant-digest.ts` runs six existing read tools as the coach. The model gets only the resulting lines, no tools, and writes one paragraph. If the model fails, the plain facts show and are not saved, so the next open tries again.
- **When.** The first open at or after 9:00 in the coach's time zone writes it. Later opens read the saved copy. Before 9:00 the coach sees the last saved digest labelled with its date, or nothing. No refresh button, no scheduled job.
- **Storage.** `coach_digests` (one row per coach per local day). Browsers can read their own rows. The only write is `save_coach_digest`, which keeps the first copy when two tabs race.
- **Cost.** The digest does not count toward the daily question limit; the table key allows one a day.
- **Not done.** Pending invitations and client name links are left out. Admins see the same facts as the chat tools (what row-level security allows). The threshold of 7 days is a constant in `assistant-digest.ts`.
- **Deploy.** Needs the migration and a redeploy of the `assistant` function. Not deployed.
- **Manual checks.** After 9am the first open shows a short skeleton, then the paragraph; a second open and a second tab show the same text. Before 9am it shows yesterday's, labelled. Light and dark, desktop and phone.
