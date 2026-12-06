// Coach assistant (decision 0094). Runs as the signed-in staff member: every database call uses their
// own token, so row-level security limits what the model can see. There is no service-role key here and
// no tool that saves anything. The model's reply may carry proposals; the app saves them after a confirm.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { parseMessages, parsePage, runAssistant, workersAi, workersAiEmbed } from '../_shared/assistant.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const CF_ACCOUNT_ID = Deno.env.get('CLOUDFLARE_ACCOUNT_ID');
const CF_API_TOKEN = Deno.env.get('CLOUDFLARE_API_TOKEN');
const MODEL = Deno.env.get('ASSISTANT_MODEL') ?? '@cf/zai-org/glm-4.7-flash';
const ALLOWED_ORIGINS = (Deno.env.get('APP_ORIGINS') ?? 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!;
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('Origin')), 'Content-Type': 'application/json' };
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });
  // No mock fallback: missing configuration is an error.
  if (!CF_ACCOUNT_ID || !CF_API_TOKEN) return reply(500, { error: 'The assistant is not configured' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return reply(401, { error: 'Sign in required' });
  const sb = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: userData, error: userError } = await sb.auth.getUser();
  if (userError || !userData.user) return reply(401, { error: 'Sign in required' });
  const { data: role } = await sb.from('staff_roles').select('role').eq('auth_user_id', userData.user.id).maybeSingle();
  if (!role) return reply(403, { error: 'The assistant is for coaches' });

  let messages, page;
  try {
    const body = await req.json();
    messages = parseMessages(body.messages);
    page = parsePage(body.context);
  } catch (e) {
    return reply(400, { error: e instanceof Error ? e.message : 'Invalid request body' });
  }

  const { data: quota, error: quotaError } = await sb.rpc('take_assistant_question');
  if (quotaError) return reply(500, { error: 'Could not check the daily limit' });
  if (!quota.allowed) return reply(429, { error: `You have used today's ${quota.limit} assistant questions. The limit resets at midnight UTC.` });

  const { data: profile } = await sb.from('profiles').select('timezone').eq('auth_user_id', userData.user.id).maybeSingle();
  const tz = profile?.timezone ?? 'UTC';

  try {
    const result = await runAssistant({
      callModel: workersAi({ accountId: CF_ACCOUNT_ID, token: CF_API_TOKEN, model: MODEL }),
      embed: workersAiEmbed({ accountId: CF_ACCOUNT_ID, token: CF_API_TOKEN }),
      db: {
        rpc: async (name, args) => await sb.rpc(name, args),
        clients: async () => await sb.from('clients').select('id, full_name, status').order('full_name'),
        table: async (name, select, filter) => {
          let q = sb.from(name).select(select);
          for (const [k, v] of Object.entries(filter?.eq ?? {})) q = q.eq(k, v);
          for (const k of filter?.isNull ?? []) q = q.is(k, null);
          return await q.limit(filter?.limit ?? 200);
        },
      },
      tz,
      messages,
      page,
    });
    // Operational log without client names or message text (NFR-08).
    console.log(JSON.stringify({
      action: 'assistant_question', actor: userData.user.id, model: MODEL,
      tools: result.toolsUsed.map((t) => `${t.name}${t.ok ? '' : ':failed'}`), proposals: result.proposals.map((p) => p.kind), page: page?.path, tokens: result.tokens,
    }));
    return reply(200, { answer: result.answer, steps: result.toolsUsed.map((t) => ({ tool: t.name, ok: t.ok, label: t.label, detail: t.detail })), proposals: result.proposals, widgets: result.widgets, remainingToday: quota.limit - quota.used });
  } catch (e) {
    console.log(JSON.stringify({ action: 'assistant_failed', actor: userData.user.id, error: e instanceof Error ? e.message : 'unknown' }));
    return reply(502, { error: 'The assistant is unavailable right now. Try again in a moment.' });
  }
});
