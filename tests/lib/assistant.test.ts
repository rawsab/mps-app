import { describe, expect, it, vi } from 'vitest';
import {
  MAX_TOOL_CALLS, parseDay, parseMessages, runAssistant, systemPrompt, todayIn, zonedInstant,
  type AssistantDb, type CallModel, type ModelReply,
} from '../../supabase/functions/_shared/assistant';

const TORONTO = 'America/Toronto';
const ID = { maya: '10000000-0000-4000-b000-000000000001', grace: '10000000-0000-4000-b000-000000000009', dan: '10000000-0000-4000-b000-000000000003', eve: '10000000-0000-4000-b000-000000000004' };
// Saturday 2026-12-05, noon in Toronto.
const NOW = new Date('2026-12-05T17:00:00Z');

describe('parseMessages', () => {
  it('accepts a chat that ends with the user', () => {
    expect(parseMessages([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }, { role: 'user', content: 'meetings?' }])).toHaveLength(3);
  });
  it.each([
    ['not an array', 'hi'],
    ['empty', []],
    ['a system role', [{ role: 'system', content: 'x' }]],
    ['blank text', [{ role: 'user', content: '  ' }]],
    ['too long', [{ role: 'user', content: 'a'.repeat(2001) }]],
    ['ends with the assistant', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }]],
    ['too many', Array.from({ length: 13 }, () => ({ role: 'user', content: 'x' }))],
  ])('rejects %s', (_name, value) => {
    expect(() => parseMessages(value)).toThrow();
  });
});

describe('dates in the coach time zone', () => {
  it('rejects dates that do not exist', () => {
    expect(() => parseDay('2026-02-30')).toThrow();
    expect(() => parseDay('next tuesday')).toThrow();
  });
  it('turns a wall-clock time into the right instant', () => {
    expect(zonedInstant(TORONTO, [2026, 12, 9], 11).toISOString()).toBe('2026-12-09T16:00:00.000Z');
  });
  it('handles days either side of a daylight-saving change', () => {
    expect(zonedInstant(TORONTO, [2026, 3, 8]).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(zonedInstant(TORONTO, [2026, 3, 9]).toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(zonedInstant(TORONTO, [2026, 11, 1]).toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(zonedInstant(TORONTO, [2026, 11, 2]).toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });
  it('uses the coach local day, not the UTC day', () => {
    // 01:00 UTC on the 6th is still the evening of the 5th in Toronto.
    expect(todayIn(TORONTO, new Date('2026-12-06T01:00:00Z'))).toEqual([2026, 12, 5]);
  });
});

type Meeting = { clientName: string; startsAt: string; durationMinutes: number; status: string; services: string[]; notes?: string };

function fakeDb(meetings: Meeting[] = []) {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'list_meetings') return { data: meetings, error: null };
    if (name === 'get_staff_activity_stats') {
      return {
        error: null,
        data: {
          total: 10,
          kinds: [{ kind: 'session_completed', count: 6 }, { kind: 'nutrition_entry', count: 4 }],
          clients: [{ clientName: 'Maya Chen', count: 8 }, { clientName: 'Grace Liu', count: 2 }],
          buckets: [{ bucket: '2026-11-25', count: 1 }, { bucket: '2026-12-01', count: 5 }, { bucket: '2026-12-04', count: 4 }],
        },
      };
    }
    return { data: null, error: { message: `unexpected ${name}` } };
  });
  const db: AssistantDb = {
    rpc,
    clients: async () => ({
      error: null,
      data: [{ id: ID.maya, full_name: 'Maya Chen', status: 'active' }, { id: ID.grace, full_name: 'Grace Liu', status: 'active' }, { id: ID.dan, full_name: 'Dan Okafor', status: 'active' }, { id: ID.eve, full_name: 'Eve Old', status: 'disabled' }],
    }),
    table: async () => ({ data: [], error: null }),
  };
  return { db, rpc };
}

const call = (name: string, args: object, id = 'c1') => ({ id, function: { name, arguments: JSON.stringify(args) } });
const toolReply = (...calls: ReturnType<typeof call>[]): ModelReply => ({ message: { content: null, tool_calls: calls }, usage: { prompt_tokens: 100, completion_tokens: 10 } });
const textReply = (content: string): ModelReply => ({ message: { content }, usage: { prompt_tokens: 150, completion_tokens: 20 } });

/** A model that plays back replies and records a snapshot of the messages it was sent. */
function scripted(...replies: ModelReply[]) {
  const seen: { role: string; content: string }[][] = [];
  const callModel: CallModel = vi.fn(async (messages) => {
    seen.push(JSON.parse(JSON.stringify(messages)));
    return replies[Math.min(seen.length - 1, replies.length - 1)]!;
  });
  return { callModel, seen };
}
const messages = [{ role: 'user' as const, content: 'question' }];
const lastToolResult = (seen: { role: string; content: string }[][]) => JSON.parse(seen.at(-1)!.filter((m) => m.role === 'tool').at(-1)!.content);

describe('search_help', () => {
  it('embeds the question and returns passages with their page', async () => {
    const { db, rpc } = fakeDb();
    const rows = [{ slug: 'billing', heading: 'Charges', body: 'Add a charge from the client page.' }];
    rpc.mockImplementationOnce((async () => ({ data: rows, error: null })) as never);
    const embed = vi.fn(async () => [0.1, 0.2]);
    const { callModel, seen } = scripted(toolReply(call('search_help', { question: 'how do I charge a client?' })), textReply('See Help > Billing.'));
    const result = await runAssistant({ callModel, embed, db, tz: TORONTO, messages, now: NOW });
    expect(embed).toHaveBeenCalledWith('how do I charge a client?');
    expect(rpc).toHaveBeenCalledWith('match_help_chunks', { query_embedding: '[0.1,0.2]', match_count: 4 });
    expect(lastToolResult(seen).passages).toEqual([{ page: 'billing', helpPath: '/coach/help/billing', section: 'Charges', text: 'Add a charge from the client page.' }]);
    expect(result.toolsUsed[0]).toMatchObject({ ok: true, label: 'Searched Help', detail: 'how do I charge a client?' });
    expect(result.widgets).toEqual([{ kind: 'links', items: [{ label: 'Billing', href: '/coach/help/billing' }] }]);
  });
  it('reports a failed step when search is not configured', async () => {
    const { db } = fakeDb();
    const { callModel } = scripted(toolReply(call('search_help', { question: 'x' })), textReply('Sorry.'));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.toolsUsed[0]!.ok).toBe(false);
  });
});

describe('runAssistant', () => {
  it('answers from a tool result and sums the tokens', async () => {
    const { db } = fakeDb();
    const { callModel, seen } = scripted(toolReply(call('get_activity_summary', { days: '14' })), textReply('Maya logged the most.'));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.answer).toBe('Maya logged the most.');
    expect(result.toolsUsed).toEqual([{ name: 'get_activity_summary', args: { days: '14' }, ok: true, label: 'Checked client activity', detail: 'Last 14 days' }]);
    expect(result.tokens).toEqual({ in: 250, out: 30 });
    expect(seen[0]![0]!.content).toContain('Saturday 2026-12-05');
    expect(seen[0]![0]!.content).toContain(TORONTO);
  });

  it('works out shares, quiet clients and the trend in the tool, not the model', async () => {
    const { db, rpc } = fakeDb();
    const { callModel, seen } = scripted(toolReply(call('get_activity_summary', { days: '14' })), textReply('ok'));
    await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    const out = lastToolResult(seen);
    expect(out.from).toBe('2026-11-22');
    expect(out.to).toBe('2026-12-05');
    expect(out.perClient).toEqual([{ client: 'Maya Chen', count: 8, percentOfTotal: 80 }, { client: 'Grace Liu', count: 2, percentOfTotal: 20 }]);
    expect(out.activeClientsWithNoActivity).toEqual(['Dan Okafor']);
    expect(out.trend).toEqual({ earlierHalf: 1, laterHalf: 9 });
    expect(out.busiestDay).toEqual({ date: '2026-12-01', count: 5 });
    // The range is the coach's local days: 22 Nov 00:00 to 6 Dec 00:00 in Toronto.
    expect(rpc).toHaveBeenCalledWith('get_staff_activity_stats', expect.objectContaining({ p_from: '2026-11-22T05:00:00.000Z', p_to: '2026-12-06T05:00:00.000Z' }));
  });

  it('lists meetings without notes, drops cancelled ones and counts them', async () => {
    const { db } = fakeDb([
      { clientName: 'Grace Liu', startsAt: '2026-12-09T16:00:00Z', durationMinutes: 40, status: 'scheduled', services: ['personal_training'], notes: 'private' },
      { clientName: 'Maya Chen', startsAt: '2026-12-10T15:00:00Z', durationMinutes: 25, status: 'cancelled', services: ['mesocycle'] },
    ]);
    const { callModel, seen } = scripted(toolReply(call('list_meetings', { from_date: '2026-12-08', to_date: '2026-12-12' })), textReply('ok'));
    await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    const out = lastToolResult(seen);
    expect(out.meetings).toEqual([{ client: 'Grace Liu', date: '2026-12-09', time: '11:00', minutes: 40, services: ['personal_training'] }]);
    expect(out.cancelledNotShown).toBe(1);
    expect(JSON.stringify(out)).not.toContain('private');
  });

  it('proposes time off with the clashing meetings and saves nothing', async () => {
    const { db, rpc } = fakeDb([{ clientName: 'Grace Liu', startsAt: '2026-12-09T16:00:00Z', durationMinutes: 40, status: 'scheduled', services: [] }]);
    const { callModel } = scripted(
      toolReply(call('propose_time_off', { date: '2026-12-09', start_time: '11:00', end_time: '13:00', note: 'Appointment' })),
      textReply('Confirm?'),
    );
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.proposals).toEqual([{
      kind: 'time_off', startsAt: '2026-12-09T16:00:00.000Z', endsAt: '2026-12-09T18:00:00.000Z', note: 'Appointment',
      summary: 'Wednesday, Dec 9, 2026 · 11:00 to 13:00', conflicts: [{ client: 'Grace Liu', time: '11:00', minutes: 40 }],
    }]);
    // Only reads: the model has no way to save.
    expect(rpc.mock.calls.every(([name]) => name === 'list_meetings')).toBe(true);
  });

  it.each([
    ['a time that has passed', { date: '2026-12-04', start_time: '09:00', end_time: '10:00' }],
    ['an end before the start', { date: '2026-12-09', start_time: '13:00', end_time: '11:00' }],
    ['a bad time', { date: '2026-12-09', start_time: '25:00', end_time: '26:00' }],
  ])('refuses a proposal with %s', async (_name, args) => {
    const { db } = fakeDb();
    const { callModel, seen } = scripted(toolReply(call('propose_time_off', args)), textReply('Sorry.'));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.proposals).toEqual([]);
    expect(result.toolsUsed[0]!.ok).toBe(false);
    expect(lastToolResult(seen).error).toBeTruthy();
  });

  it('hands bad arguments and unknown tools back to the model as errors', async () => {
    const { db } = fakeDb();
    const { callModel, seen } = scripted(
      toolReply(call('get_activity_summary', { days: '500' }, 'a'), call('delete_everything', {}, 'b'), { id: 'c', function: { name: 'list_clients', arguments: '{not json' } }),
      textReply('I could not.'),
    );
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.toolsUsed.map((t) => t.ok)).toEqual([false, false, false]);
    expect(seen[1]!.filter((m) => m.role === 'tool')).toHaveLength(3);
    expect(result.answer).toBe('I could not.');
  });

  it('sends the assistant tool-call message back with text, never null', async () => {
    const { db } = fakeDb();
    const { callModel, seen } = scripted(toolReply(call('list_clients', {})), textReply('ok'));
    await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(seen[1]!.find((m) => m.role === 'assistant')!.content).toBe('');
  });

  it('stops after the tool call limit', async () => {
    const { db } = fakeDb();
    const { callModel } = scripted(toolReply(call('list_clients', {})));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(callModel).toHaveBeenCalledTimes(MAX_TOOL_CALLS + 1);
    expect(result.answer).toMatch(/narrower/);
  });
});

describe('steps shown to the coach', () => {
  it('labels each step with a detail drawn from its arguments', async () => {
    const { db } = fakeDb();
    const { callModel } = scripted(
      toolReply(call('list_meetings', { from_date: '2026-12-08', to_date: '2026-12-12' }, 'a'), call('list_meetings', { from_date: '2026-12-06', to_date: '2026-12-06' }, 'b'), call('list_clients', {}, 'c')),
      textReply('ok'),
    );
    const { toolsUsed } = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(toolsUsed.map((t) => [t.label, t.detail])).toEqual([
      ['Checked your meetings', 'Dec 8 to Dec 12'], ['Checked your meetings', 'Dec 6'], ['Looked at your clients', ''],
    ]);
  });
  it('gives a failed unknown step a plain label', async () => {
    const { db } = fakeDb();
    const { callModel } = scripted(toolReply(call('delete_everything', {})), textReply('no'));
    const { toolsUsed } = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(toolsUsed[0]).toMatchObject({ ok: false, label: 'Tried a step that did not work', detail: '' });
  });
});

describe('app updates', () => {
  it('tells the model how to read them', () => {
    expect(systemPrompt(TORONTO, NOW)).toContain('[App update');
  });
});

describe('grounding', () => {
  it('nudges once when the model answers with nothing, then uses its answer', async () => {
    const { db } = fakeDb();
    const { callModel, seen } = scripted(toolReply(call('list_clients', {})), textReply(''), textReply('You have 3 active clients.'));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(result.answer).toBe('You have 3 active clients.');
    expect(callModel).toHaveBeenCalledTimes(3);
    expect(seen[2]!.at(-1)!.content).toContain('[App reminder]');
  });
  it('gives up after one nudge', async () => {
    const { db } = fakeDb();
    const { callModel } = scripted(textReply(''));
    const result = await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(callModel).toHaveBeenCalledTimes(2);
    expect(result.answer).toMatch(/could not put together/);
  });
  it('says time off never removes a meeting, in the prompt and in the proposal result', async () => {
    expect(systemPrompt(TORONTO, NOW)).toContain('never cancels, moves or removes a meeting');
    const { db } = fakeDb([{ clientName: 'Grace Liu', startsAt: '2026-12-09T16:00:00Z', durationMinutes: 40, status: 'scheduled', services: [] }]);
    const { callModel, seen } = scripted(toolReply(call('propose_time_off', { date: '2026-12-09', start_time: '11:00', end_time: '13:00' })), textReply('ok'));
    await runAssistant({ callModel, db, tz: TORONTO, messages, now: NOW });
    expect(lastToolResult(seen).meetings).toMatch(/never cancels, moves or removes/);
  });
});

describe('the calendar in the prompt', () => {
  it('lists the next 14 days with their weekdays, so the model does not count them', () => {
    const prompt = systemPrompt(TORONTO, NOW);
    expect(prompt).toContain('Wednesday 2026-12-09');
    expect(prompt).toContain('Sunday 2026-12-06');
    expect(prompt).toContain('Saturday 2026-12-19');
    expect(prompt).not.toContain('Sunday 2026-12-20');
  });
});
