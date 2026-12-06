# 0096 — Arnold saves time off after a confirm

Date: 2026-12-05 · Status: accepted (owner request) · Built, not yet reviewed by the owner · Builds on 0094 and 0095

- **Confirm card.** A time-off proposal in the chat is a card with **Add time off** and **Not now**. The button is the only way anything is saved. The model still has no tool that writes.
- **How it saves.** `public.confirm_assistant_time_off` (migration 72) calls `save_availability_exception`, the function the Meetings page uses, then records the change in `assistant_changes`, in one step. Staff only. The card picks its id once, so a second press saves once. Meetings inside the time stay scheduled; the card says so.
- **The record.** `assistant_changes`: coach, kind, the saved time off's id, the times, the note, the date. No foreign key to the time off, so deleting it later keeps the record. A coach reads their own rows, an administrator reads all, browsers cannot write it (pgTAP `055`). There is no screen for it yet.
- **After the choice.** The card shows "Added to your time off" or "Not saved", and a short note joins the chat, so the next question knows what happened. The calendar queries refresh.
- **Not logged durably.** Questions and tool calls are logged by the function without client names or message text (NFR-08), as in 0094. The durable record covers changes only. A question log would need a trusted writer, so it waits.
- **Not built.** Program tools, help-docs search, widgets, a screen for the change record, undo from the chat.
- **Hosted deploy checklist (not done).** Apply migrations 71 and 72. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as function secrets (`ASSISTANT_MODEL` is optional). Deploy the `assistant` function. Add the hosted site's origin to `APP_ORIGINS` if it is not already there. Then ask one question as a coach and one as a client (the client should get 403). Needs explicit go-ahead.
- **Manual checks.** Ask "Take next Wednesday from 11 AM to 1 PM off". Press Add time off, then open Meetings: the time off should show, and the clashing meeting should still be there. Press the button twice quickly: one entry. Press Not now on another proposal: nothing saved. Ask "did that save?": Arnold should know.
