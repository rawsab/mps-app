# 0105: Arnold searches the Help pages

Arnold answers "how do I…" questions from the coach Help pages (decisions 0094 to 0096 left help-docs search unbuilt).

- **Index.** `pnpm help:index` splits the Help MDX (and the shared files it imports) at each `##` heading, drops `<Example>` demos and JSX tags, embeds each passage with Workers AI `@cf/baai/bge-base-en-v1.5` (768 dimensions) and writes `supabase/seed/help_chunks.sql`. It needs `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Run it after editing any Help page. A unit test compares the seed file's `source-hash` with the MDX and fails when it is stale. The file is a placeholder (`pending`, test skipped) until the first run.
- **Storage.** `public.help_chunks` with pgvector, RLS for staff only, and `public.match_help_chunks(query_embedding, match_count)` (security invoker, nearest first, at most 8). Migration 00081 and `062_help_search.test.sql`.
- **Tool.** `search_help(question)` embeds the question, returns the 4 nearest passages with their page slug and heading, and the prompt tells Arnold to answer from them and name the page. The step shows as "Searched Help". The embedding call uses the same Cloudflare token as the chat model.
- **Hosted.** The seed file only loads on `db reset`. For a hosted database, apply the migration and run `help_chunks.sql` against it. Needs explicit go-ahead (AGENTS.md).
- **Shortcut.** Every run re-embeds all passages (about 100, one request per 50). Add a per-passage hash cache if the Help pages grow a lot.
- **Not built.** Links from the answer to the Help page, and a similarity cut-off (Arnold is told to say so when the passages don't answer).
