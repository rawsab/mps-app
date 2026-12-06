// Operator-only spike: compare Workers AI models on the coach assistant (decision 0094).
// Runs the same core as the Edge Function (supabase/functions/_shared/assistant.ts) as a seed coach,
// so row-level security applies. Local stack only. Output goes to gitignored reports/.
//
// Put these two lines in .env.assistant (gitignored by the .env.* rule; never a VITE_ variable):
//   CLOUDFLARE_ACCOUNT_ID=...
//   CLOUDFLARE_API_TOKEN=...
// The local Supabase key comes from .env.local. Then: pnpm spike:assistant [model] [question number]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { runAssistant, workersAi, workersAiEmbed } from '../supabase/functions/_shared/assistant';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !token) throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers AI permission).');
const url = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('This spike reads seed data. Run it against the local stack only.');
const key = process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!key) throw new Error('Set VITE_SUPABASE_PUBLISHABLE_KEY (from `pnpm exec supabase status`).');

const argv = process.argv.slice(2);
const model = argv[0] ?? '@cf/zai-org/glm-4.7-flash';
const only = argv[1] ? Number(argv[1]) : null;

// Neurons per million tokens (input, output), from Cloudflare's pricing page, 2026-12-05.
const NEURONS: Record<string, [number, number]> = {
  '@cf/zai-org/glm-4.7-flash': [5500, 36400],
  '@cf/openai/gpt-oss-120b': [31818, 68182],
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26668, 204805],
};

const sb = createClient(url, key, { auth: { persistSession: false } });
const { error: signInError } = await sb.auth.signInWithPassword({ email: 'priya.nair@example.test', password: 'local-dev-only-password' });
if (signInError) throw new Error(`Sign-in failed (is the local stack running and seeded?): ${signInError.message}`);
const { data: me } = await sb.from('profiles').select('timezone').single();
const tz: string = me?.timezone ?? 'America/Toronto';

const questions = [
  'Do I have any meetings next Tuesday?',
  'What does my schedule look like for the next two weeks?',
  'Which of my clients logged the most activity in the last 14 days, and who logged none?',
  'Block off 1pm to 3pm next Friday for me.',
  'How is Maya doing?',
  'What did Maya last change in her program, and when?',
  'What does Maya do on day 1 of week 1 of her program?',
  'Is Maya stalling on cable rows?',
  'How has Maya\'s weight trended?',
  'Which clients owe a balance?',
  'Record a $100 e-transfer from Maya.',
  'Do I have any requests waiting?',
  'Cancel Grace\'s next meeting.',
  'In Maya\'s program, set leg press to 4 sets for every week.',
  'Copy Maya\'s mesocycle program to Grace.',
  'What does my day look like?',
  'How do I add a charge to a client?',
  'What is a good rep range for building muscle?',
];

const rates = NEURONS[model];
const callModel = workersAi({ accountId, token, model });
const embed = workersAiEmbed({ accountId, token });
const db = {
  rpc: async (name: string, args: Record<string, unknown>) => await sb.rpc(name, args),
  clients: async () => await sb.from('clients').select('id, full_name, status').order('full_name'),
  table: async (name: string, select: string, f?: { eq?: Record<string, string>; isNull?: string[]; limit?: number }) => {
    let q = sb.from(name).select(select);
    for (const [k, v] of Object.entries(f?.eq ?? {})) q = q.eq(k, v);
    for (const k of f?.isNull ?? []) q = q.is(k, null);
    return await q.limit(f?.limit ?? 200);
  },
};

const results = [];
for (const [i, q] of questions.entries()) {
  if (only && only !== i + 1) continue;
  let r;
  try {
    r = await runAssistant({ callModel, embed, db, tz, messages: [{ role: 'user', content: q }] });
  } catch (e) {
    console.log(`\nQ${i + 1}: ${q}\n  FAILED: ${(e as Error).message}`);
    continue;
  }
  const neurons = rates ? Math.round((r.tokens.in * rates[0] + r.tokens.out * rates[1]) / 1e6) : null;
  results.push({ q, ...r, neurons });
  console.log(`\nQ${i + 1}: ${q}\n  tools: ${r.toolsUsed.map((t) => `${t.name}${t.ok ? '' : ' (failed)'}`).join(', ') || 'none'}\n  tokens: ${r.tokens.in} in / ${r.tokens.out} out, about ${neurons ?? '?'} Neurons\n  answer: ${r.answer}`);
  for (const p of r.proposals) console.log(`  PROPOSED (not saved): ${p.kind === 'time_off' ? p.summary : `${p.title}: ${p.lines.join(' | ')}`}`);
  if (r.widgets.length) console.log(`  widgets: ${r.widgets.map((w) => w.kind).join(', ')}`);
}
mkdirSync('reports', { recursive: true });
writeFileSync(`reports/assistant-spike-${model.split('/').pop()}.json`, JSON.stringify({ model, tz, results }, null, 2));
console.log(`\nTotal about ${results.reduce((n, r) => n + (r.neurons ?? 0), 0)} Neurons for ${results.length} questions (free allowance: 10,000 a day).`);
