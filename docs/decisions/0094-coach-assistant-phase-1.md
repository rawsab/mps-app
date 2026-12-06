# 0094 — Coach assistant, phase 1 (read-only function)

Date: 2026-12-05 · Status: accepted (owner request) · Built, no screen yet · Plan: `docs/ai-assistant-plan.md`

- **Choice.** In-app chat only, hosted as a Supabase Edge Function (`supabase/functions/assistant`). A remote MCP server waits until coaches use the chat. The owner accepted that client names and activity go to Cloudflare Workers AI.
- **Model.** `@cf/zai-org/glm-4.7-flash` on the Workers AI free allowance (10,000 Neurons a day). A question used about 16 to 27 Neurons in the spike. `ASSISTANT_MODEL` switches model. The Cloudflare account id and token are function secrets (`supabase/functions/.env`, gitignored), never `VITE_*`. Missing secrets return an error; there is no mock fallback.
- **Access.** The function calls the database with the coach's own token, so row-level security limits every answer. Staff only. No service-role key.
- **Tools** (`supabase/functions/_shared/assistant.ts`, shared with the unit tests): `list_clients`, `list_meetings`, `get_activity_summary`, `propose_time_off`. Results are trimmed (no notes, links or programs). Shares, quiet clients and the trend are computed in the tool, because the model got percentages wrong. "Last N days" is defined by the tool, in the coach's time zone, today included.
- **Writes.** The model has no tool that saves. `propose_time_off` returns a proposal with the clashing meetings. The app will save it through the existing `save_availability_exception` after the coach confirms (phase 3). Nothing is saved today.
- **Limit.** `public.take_assistant_question()` counts questions per staff member per UTC day, 100 a day, in `assistant_usage` (RLS, select own row only, no write grants; pgTAP `054`). A question that hits the limit gets HTTP 429.
- **Logs.** One line per question: actor, model, tool names, token counts. No client names or message text (NFR-08).
- **Not built.** Chat screen (a side panel, phase 2), streaming, the confirm card, tool-call audit table, program update and duplication tools, help-docs search.
- **To confirm.** The assumed questions in the plan are the owner's guesses; ask Matt. Re-measure Neurons once the tool list grows.
- **Operator note.** `pnpm exec supabase functions serve` is needed locally. `pnpm spike:assistant` compares models against seed data and needs `.env.assistant`.
