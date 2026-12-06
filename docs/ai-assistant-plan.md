# AI assistant for coaches: plan (2026-12-05)

Status: phases 1 to 3 built (decisions 0094, 0095 and 0096) and phases A to C of the full tool plan built (decision 0106, 2026-12-06): 37 tools, widgets, confirm cards with undo, program edits and payments. The brief widget, audit screen, streaming and hosted deploy are open. The owner chose: client data may go to Cloudflare, in-app chat, side panel.

## Goal

An in-app chat where a coach asks for information ("who hasn't logged this week?") and takes actions ("move Maya's Friday meeting to Saturday"). The assistant acts as the signed-in coach and can never see or change more than that coach can.

## Assumed top questions (not yet checked with Matt or the coaches)

The owner guessed these. Replace them once real coaches have been asked. This work runs on the side and does not block the core app.

**Quick lookups (fast, read-only):**
1. "Do I have any meetings on this day, or in this range of days?" The answer is yes or no plus the list.
2. Client stats and trends over time (weight, calories, adherence).
3. When did a client last update their program, and what did they change?

**Actions (slower tasks the coach wants done quickly):**
4. Follow-up to question 1: "Block off time from X to Y on that day." This writes, so it needs a confirm step.
5. "Duplicate this program and add it to this person." The owner would not do this by hand, so it is lower priority than the lookups.

What this means for the build: tools for questions 1 to 3 are reads and come first. Question 4 is the first write. Question 5 comes last.

## 1. Tools (MCP)

Expose a small set of tools over the app's existing data, called with the coach's own session so row-level security still applies. Never use the service-role key in the assistant.

| Kind | Examples | Notes |
|---|---|---|
| Read | list clients, client summary, recent activity, upcoming meetings, program overview, billing balance | Start here. Low risk. |
| Write | create or move a meeting, add a note, duplicate a program | Show what will change and ask the coach to confirm before it runs. |
| Never | delete, publish, send invitations, billing charges | Leave these to the normal screens. |

Each tool calls the same Supabase functions the app already uses. Anything new ships with RLS, grants and pgTAP tests (AGENTS.md).

## 2. In-chat widgets

MCP Apps is now an official extension (stable 2026-01-26). A tool names a UI resource, and the host shows it in a sandboxed iframe in the chat. That fits a client card, a week of meetings or a program preview. It only works in hosts that support it (Claude and Claude Desktop are listed). For our own in-app chat we would render the widgets ourselves with existing components (`StatCard`, `Panel`, `Badge`), and could reuse the same tool results. Sources: [MCP Apps announcement](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/), [SEP-1865](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp).

## 3. Hosting

Two options.

- **A. In-app chat only.** An Edge Function (or Worker) receives the message, calls the model with the tools, and streams the answer. Simplest. Auth is the coach's existing Supabase session.
- **B. A remote MCP server** on Cloudflare Workers (Agents SDK `McpAgent`), which also lets coaches use Claude or another MCP client directly. It needs OAuth on top of Supabase auth, so it is more work. Cloudflare documents the pattern ([guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/), [authorization](https://developers.cloudflare.com/agents/model-context-protocol/protocol/authorization/)). Check the current SDK version first, because the docs mention a migration.

Recommendation: build A first with the tools written as plain functions, so B can reuse them later.

## 4. Model and cost

- **Hosted API (Anthropic or similar):** best at tool use, billed per token. A few coaches asking short questions is likely a small monthly cost, but nobody has measured it. Client data goes to a third party, so check the provider's data terms and tell clients.
- **Cloudflare Workers AI:** free allowance of 10,000 Neurons a day, then about $0.011 per 1,000. The same account already hosts the site. Open models are weaker at multi-step tool use, and only some models support tool calling (see the table below). [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- **Local model (Ollama or similar):** no per-use bill and data stays on the machine, but someone must run the machine all day and small models are unreliable with tools. It suits a trial, not Matt's coaches.

### Free and low-cost options (researched 2026-12-05, from third-party summaries; verify on each provider's page)

| Option | Cost | Notes |
|---|---|---|
| Cloudflare Workers AI | Free up to 10,000 Neurons a day (one pool for all models, Free and Paid Workers plans, resets 00:00 UTC), then $0.011 per 1,000 | Checked on Cloudflare's pages 2026-12-05. Function calling and free-eligible: `glm-4.7-flash` (5,500 in / 36,400 out Neurons per million tokens), `gpt-oss-120b` (31,818 / 68,182), `llama-3.3-70b-instruct-fp8-fast` (26,668 / 204,805). Paid-only: kimi-k2.6, glm-5.x, deepseek-v4.x and a few others. `qwen3-30b-a3b-fp8` and `llama-3.1-8b-instruct-fp8` are deprecated since 2026-11-20. Same account as the site. |
| Groq free plan | Free. About 30 requests a minute, 1,000 a day, 200,000 tokens a day on gpt-oss-120b | Token limits bind first. Free-tier terms may allow training use. |
| Gemini API free tier | Free, limits shown in AI Studio | Free-tier content may be used to improve Google products outside the EU, UK and EEA. Do not send client data. |
| OpenRouter `:free` models | Free, about 50 requests a day | Models can be withdrawn at any time. Not a base to build on. |
| Claude Haiku 5.5 | $0.10 per million input tokens, $0.50 per million output, $0.01 per million cached input | Rates rise about 5x for a single prompt over 100,000 tokens. Keep prompts small. |

Measured 2026-12-05 with `pnpm spike:assistant` (`scripts/assistant-spike.ts`): seed data, one coach with 2 clients, 3 read tools, 5 questions. A question took about 1,200 to 1,700 tokens in and 100 to 500 out, much lower than the 15,000-token guess made before the test. More tools or chained questions will raise it, so re-measure when the tool list grows.

| Model | Neurons per question | Free questions a day | Cost at 100 questions a day |
|---|---|---|---|
| Workers AI `glm-4.7-flash` | about 16 to 27 | about 400 | free |
| Workers AI `gpt-oss-120b` | about 40 to 59 | about 170 | free |
| Claude Haiku 5.5 (estimate from the token counts) | about $0.0003 | none | about $1 a month |

Both open models picked the right tools and answered the 4 read questions correctly. Weak spots: `glm-4.7-flash` got percentages wrong in a trend summary, so tools should return computed numbers. Two models picked different start dates for "last 14 days", so the tool or prompt must define it. gpt-oss-120b rejects `content: null` on a replayed assistant message.

Today there is one coach, so cost is not a constraint. Choose a model on answer quality.

Ways to cut cost on any model:
- Send 8 to 10 tools, not 40. Tool schemas are the biggest repeated input.
- Tools return only the fields a question needs, with a row limit.
- Cache the fixed system prompt and tool list.
- Answer the common lookups (questions 1 to 3 above) from a plain query shown as a widget, with no model call. Use the model for free-text questions.
- Cap output tokens and tool calls per question (for example 4).
- Per-coach daily limit stored in a table with RLS.
- Hard monthly spending cap on the provider account.

Do not send client data to a free tier that may train on inputs (Gemini free, possibly Groq free). Use those only with the fictional seed data.

Recommendation, in phases:
1. Prototype question 1 to 3 as read-only tools on the Workers AI free allowance with `glm-4.7-flash`, and compare against `gpt-oss-120b`. Try 10 sample questions on the seed data. Record Neurons used per question and whether each tool call was correct.
2. If open models fail multi-step questions or write confirmations, switch to Haiku 5.5 with a spending cap. Keep the model behind one function so this is a config change.
3. Add the write tool (question 4) only after reads work. Skip the remote MCP server (option B) until the in-app chat is used.

## 5. Safety

- Read tools first. Writes need an explicit confirm step.
- Log every tool call with who asked and what changed.
- Do not send names or notes beyond what a question needs.
- Show the coach which tools ran.

## Questions for the owner

1. Is in-app chat enough, or should coaches also use Claude directly (option B)?
2. Is sending client data to a hosted model acceptable? Does Matt need to approve?
3. A monthly budget for the model?
4. Which questions would coaches ask most? The assumed list is above. Confirm with Matt later.

## Help-docs questions (owner idea, 2026-12-05)

Coaches should be able to ask the assistant how to do things in the app. The help is 14 MDX pages, about 15,000 words, and section search already exists (`src/domain/help/sections.ts`). So start without embeddings:

1. A build step turns the Help pages into a small JSON file of sections (page, heading, text, link), like `pnpm seed:programs` does for demo data. The Edge Function bundles it.
2. A `search_help` tool returns the top 3 sections for a query, using the same keyword search as the Help page. The model answers from them and links the page.
3. Only if keyword search misses real questions, add embeddings (a Workers AI embedding model, with the vectors in the same JSON file or a pgvector table). 14 pages does not need a vector database.

Keep the help text and the app in step: the rule that a feature change updates its Help page now also keeps the assistant right. Write the generated file in the same build as the Help index so it cannot go stale.

## Phase 4 onward: full tool and feature plan (2026-12-06)

Built so far (see decision 0106 for what shipped): `list_clients`, `list_meetings`, `get_activity_summary`, `propose_time_off` (confirm card) and `search_help` (decision 0105). Everything below is planned. Tool-to-RPC mappings are inferred from function names; read each RPC before building its tool.

### Rules

- Reads run with the coach's token, so RLS limits every answer. Tools return computed numbers and a row limit.
- Writes are propose, then confirm: the model never saves. Each kind calls an existing app RPC, logs to `assistant_changes`, and is idempotent (decision 0096).
- At most 8 to 10 tool schemas per request. A cheap router picks a group (clients, meetings, programs, billing, help) from the question and the current page. Re-measure Neurons after phase A.

### Read tools

| Area | Tool | Existing RPC |
|---|---|---|
| Clients | `find_client` (asks "which Maya?"), `get_client_summary` | clients, `list_client_sign_ins` |
| Meetings | `get_meeting`, `find_open_times`, `list_pending_requests`, `list_attendance_to_record` | `get_meeting`, `list_open_times`, `list_pending_meeting_requests`, `list_meetings_needing_attendance` |
| Personal training | `list_pt_appointments`, `get_pt_schedule` | `list_pt_appointments`, `get_pt_schedules` |
| Activity | `get_client_activity`, `get_unread_counts` | `get_client_activity`, `count_unread_activity` |
| Last program update | `get_program_changes` | `get_review_summary`, `get_training_log` |
| Trends | `get_client_trends` | `get_nutrition`, training log; needs a new aggregate RPC |
| Programs | `list_programs`, `get_program_overview`, `list_templates` | `list_published_programs`, `get_published_program` |
| Program contents | `get_program_day` (exercises, sets, reps, RIR, notes for one day or week) | `get_published_program`, `get_program_draft`; trimmed output, since a full program is large |
| Logged sets | `get_exercise_history` (weights and reps for an exercise over N weeks, with computed best sets and trend; stalling) | `get_training_log`; needs a new aggregate RPC like trends |
| Nutrition | `get_nutrition_program` | `list_nutrition_programs`, `get_nutrition_program` |
| Billing | `get_billing_overview`, `get_client_billing`, `list_unpaid` | `billing_overview`, `get_client_billing`, `list_payment_notices` |
| Requests | `list_service_requests` | `list_pending_service_requests` |

### Write tools (each shows an action widget)

| Tier | Tool | Calls |
|---|---|---|
| 1 | `propose_meeting_note`, `propose_attendance`, `propose_mark_read` | `save_meeting_notes`, `record_attendance_many`, `mark_activity_read` |
| 2, clients are affected | `propose_meeting`, `propose_reschedule`, `propose_cancel` | `add_meeting`, `change_meeting_schedule`, `cancel_meeting` |
| 2 | `propose_request_response` (accept or decline a service or meeting request) | `accept_service_request`, `decline_service_request`, `respond_to_meeting_request` |
| 3, programs | `propose_duplicate_program`, `propose_assign_template`, `propose_set_current_program` | `duplicate_program`, `copy_program_to_client`, `set_current_program` |
| 3 | `propose_draft_edit`: one patch format with named edits: change sets, reps, RIR or load; swap an exercise; edit day or exercise notes; rename a week or day; add or remove a day or week. Draft only, shows a diff, never publishes | `save_draft`. Patches are validated against `ProgramDraft` (`src/domain/programs/contract.ts`) before the widget shows, and saved through the editor's own path. A live program gets a new draft, because published revisions are immutable, and the widget says so |
| 4, money | `propose_payment` | `record_payment`, `add_adjustment`; allowed (owner, 2026-12-06): the widget shows the amount, client and method, and the coach's confirm press is the final say |
| Never | delete, publish, send invitations, void payment, `transfer_client`, `commit_import`, settings | |

### Widgets (owner request, 2026-12-06)

Replies can carry blocks the panel draws itself from existing components. The model never sends HTML.

- **Action widgets** are the confirm card generalised. They show the exact effect and work in place in the chat:
  - A pending service request with **Accept** and **Decline**.
  - A meeting request with **Approve** and **Decline**.
  - A time-off card with **Add time off** and **Not now** (exists).
  - A day's attendance list with **Record**.
  - An unpaid balance with **Record payment**.
  - A duplicate-program card with **Create draft**.
  - Each shows who is notified or what amount is involved, saves once, then shows its outcome and an **Undo** where an inverse RPC exists (`undo_attendance`, `reinstate_meeting`, `restore_program`).
- **Stat widgets:** `StatCard` and `Meter` for counts, balances and adherence, `ColumnTrend` and `Sparkline` for trends, `ChangeLabel` for deltas.
- **List and card widgets:** a week of meetings, a client card, a program preview, each with links to the page.
- Tool results carry a `widget` field (kind plus data). The panel maps kinds to components, drops unknown kinds, and the reply text still stands alone.

### Features

1. Page context: the panel sends the route and client id, so "this client" and "this program" work.
2. Name disambiguation, entity links, starter prompts and follow-up chips, streaming.
3. Daily brief: first as a starter question, later a widget (today's meetings, quiet clients, unpaid balances, pending requests, attendance to record). Mostly plain queries with no model call.
4. Drafting only, never sending: check-in messages, meeting-note summaries, program and nutrition notes.
5. Explain mode: why an import row is unresolved, what a program's numbers mean.
6. Audit: durable question log through a trusted writer, and a screen for `assistant_changes`.
7. Safety: client-written text is untrusted data, per-tool daily caps for writes, row limits, names trimmed to what a question needs (NFR-08).
8. Evals: extend `pnpm spike:assistant` into a golden-question suite. Keep `ASSISTANT_MODEL` configurable, with Haiku 5.5 as the fallback.
9. Later: a remote MCP server reusing the same tool functions (option B).

### Phases

- **A. Reads and read widgets:** client summary, program day contents, exercise history, open times, pending items, trends, last update, billing; router, page context, links, stat and list widgets.
- **B. Low-risk writes and action widgets:** generic proposal type and confirm card, tier 1 and 2 tools, undo.
- **C. Programs:** duplicate, assign, draft edit with named edit kinds and a diff widget.
- **D. Brief and drafting.**
- **E. Audit screen, evals, streaming, hosted deploy.**

### Questions for Matt

1. Which questions do coaches ask most?
2. May Arnold record payments, or is billing read-only?
3. Is notifying clients through Arnold (reschedule, cancel, accept a request) acceptable?
4. Daily brief: a Home card or a notification?
5. How should Arnold answer questions outside the app?

### Owner answers (2026-12-06)

1. **Most-asked questions:** unknown. Ask coaches after phase A and iterate. Log which tools get used (no message text) to guide this.
2. **Payments:** Arnold may record payments. The action widget shows the amount, client and method, and the coach presses confirm. Billing is no longer "never" except voiding a payment.
3. **Notifying clients** (reschedule, cancel, accept or decline a request) is acceptable. The widget still says who is notified.
4. **Daily brief:** start as a starter question in an empty chat ("What does my day look like?"), answered with the existing tools. A daily brief widget (and possibly a Home card) comes later, in phase D.
5. **Out-of-scope questions** (such as training advice): give a short answer or recommendation, then say in one line that Arnold isn't qualified to give training advice, or what it can help with (the coach's clients, meetings, programs, billing and how the app works). Keep it brief. Add this to the system prompt and a test.
