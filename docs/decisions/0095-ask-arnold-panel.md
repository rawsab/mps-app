# 0095 — Ask Arnold side panel

Date: 2026-12-05 · Status: accepted (owner request) · Built, not yet reviewed by the owner · Builds on 0094

- **Name and place.** The assistant is called **Arnold**. **Ask Arnold** is a button in the coach sidebar, just above Help (and in the phone drawer). It opens a chat panel on the right of the page from lg up, and over the page below lg. Coaches and administrators only: the panel lives in the coach layout, and the function refuses clients.
- **Resizable.** The panel's left edge is a drag strip (arrow keys and double-click to reset work too), 320 to 640 px, remembered in the browser. The strip is the shared `ResizeHandle`, which the sidebar uses as well. Below lg the panel fills the screen and has no strip.
- **Motion.** The panel stays mounted. From lg up its width eases open and closed over 300ms, pushing the page aside like the sidebar collapse; below lg it fades and slides in. Closed, it is hidden and inert. Reduced motion skips the animation.
- **Chat state.** One chat, held in the coach layout (`useArnold`), so it survives closing the panel and moving between pages. Nothing is stored; a reload clears it. **New chat** clears it. The last 12 messages go to the function.
- **No streaming.** Answers appear whole, with a spinner while Arnold works. Revisit if replies feel slow.
- **Replies are never HTML.** `src/domain/assistant/answer.ts` turns a small Markdown subset (paragraphs, bullet and numbered lists, `**bold**`, headings as bold lines) into blocks the panel draws itself. Links, images and HTML stay as plain text.
- **Widgets later.** Simple widgets for changes, data and cells will be a new block type, sent by the function as data and drawn with existing components, not parsed out of text. Not built.
- **Transparency.** Each answer shows "Looked at …" from the tools that ran. The panel itself carries no notice about Cloudflare (owner request); the Help page "Ask Arnold" explains where questions go.
- **Proposals.** A time-off proposal shows as a card with any clashing meetings. It cannot be saved from the chat yet (phase 3); the card points to Time off & extra hours on the Meetings page.
- **Help.** New Help page "Ask Arnold". The spinner label "Arnold is working on it" is on the loading-state allowlist (an action in progress).
- **Not built.** Confirm and save, tool-call log, program tools, help-docs search, widgets, a keyboard shortcut.
- **Manual checks.** Open the panel from the sidebar (expanded and collapsed) and from the phone drawer. Ask the three example questions. Close and reopen: the chat should still be there. Check Escape closes it, Enter sends, Shift+Enter adds a line, and the panel is not offered to a client login. Needs `pnpm exec supabase functions serve` locally.
