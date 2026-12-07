# 0108: Arnold links and live programs

PRD links: FR-01, NFR-01. Extends decision 0106.

- **Links in replies.** `[label](/coach/...)` renders as a gold, thinly underlined link. Any other address, and any image, shows only its label. The check is one shared pattern, `SAFE_HREF` in `src/domain/assistant/answer.ts`, used by the reply text and by the cards.
- **`links` widget.** Short, wide cards with a label, an optional second line and badge, and an up-right arrow. Long text is cut with an ellipsis. The first 8 show, then "Show N more". The function sends at most 25. A card whose address is not a coach path is dropped.
- **Who sends them.** `search_help` sends up to two Help page cards and gives Arnold each page's `helpPath`. `list_programs` sends a card per program (it replaced the list card there).
- **Live programs by default.** `list_programs` leaves archived programs out and reports `archivedNotShown` only when it hid something. Arnold sets `which` to archived when the coach says archived, old, past or previous, or when the program they describe is not among the live ones (then `all`).
- **Shortcut.** Help card titles come from the slug with two exceptions (`HELP_TITLES` in `assistant-tools-read.ts`), because the function cannot import `src/domain/help/pages.ts`. Update the map if a new page's title differs from its slug.
- **Not done.** Arnold cannot link to pages no tool returns an id for (Settings, Billing screens). Hosted deploy of the function is not done; it needs your go-ahead.
- **Manual checks.** Ask "how do I set up a mesocycle?" (link in the text and a card). Ask for a client's programs, then "and her old ones". Open a link from the panel, in light and dark, on desktop and phone.
