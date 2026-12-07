import { describe, expect, it, vi } from 'vitest';
import { DIGEST_HOUR, clock12, localHour, runDigest } from '../../supabase/functions/_shared/assistant-digest';
import type { Ctx } from '../../supabase/functions/_shared/assistant-kit';

const TORONTO = 'America/Toronto';
const NOW = new Date('2026-12-07T15:00:00Z'); // 10:00 in Toronto

function ctx(rpc: Record<string, unknown>): Ctx {
  return {
    db: {
      rpc: async (name: string) => (name in rpc ? { data: rpc[name], error: null } : { data: null, error: { message: 'unavailable' } }),
      clients: async () => ({ data: [], error: null }),
      table: async () => ({ data: [], error: null }),
    },
    embed: () => Promise.reject(new Error('unused')), tz: TORONTO, now: NOW, proposals: [], widgets: [], page: null,
  };
}
const quiet = { get_review_summary: { unread: 0, requests: 0 }, list_pending_meeting_requests: [], list_pending_service_requests: [], list_meetings_needing_attendance: [], billing_overview: { currentPeriod: '2026-12', billedThisMonthCents: 0, receivedThisMonthCents: 0, clients: [] }, list_meetings: [], get_staff_activity_stats: { total: 0, kinds: [], clients: [], buckets: [] } };

describe('localHour', () => {
  it('uses the coach zone, not UTC', () => {
    expect(localHour(TORONTO, NOW)).toBe(10);
    expect(localHour(TORONTO, new Date('2026-12-07T13:59:00Z'))).toBeLessThan(DIGEST_HOUR);
  });
});

describe('clock12', () => {
  it.each([['00:30', '12:30 AM'], ['09:05', '9:05 AM'], ['12:45', '12:45 PM'], ['13:00', '1:00 PM'], ['23:59', '11:59 PM']])('%s is %s', (input, expected) => {
    expect(clock12(input)).toBe(expected);
  });
});

describe('runDigest', () => {
  it('says so without a model call when nothing needs attention', async () => {
    const callModel = vi.fn();
    const out = await runDigest({ callModel, ctx: ctx(quiet) });
    expect(out).toEqual({ text: 'Nothing needs your attention today.', cacheable: true });
    expect(callModel).not.toHaveBeenCalled();
  });

  it('gives the model only facts and no tools, and keeps one paragraph', async () => {
    const callModel = vi.fn(async () => ({ message: { content: 'You have **2** things.\n\nCheck them.' } }));
    const out = await runDigest({ callModel, ctx: ctx({ ...quiet, get_review_summary: { unread: 4 } }) });
    expect(out).toEqual({ text: 'You have **2** things. Check them.', cacheable: true });
    const [messages, tools] = callModel.mock.calls[0] as unknown as [{ content: string }[], unknown[]];
    expect(tools).toEqual([]);
    expect(messages[1]!.content).toContain('Unread client updates: 4');
  });

  it('drops parentheses the model puts around a number', async () => {
    const out = await runDigest({ callModel: async () => ({ message: { content: '(**19**) updates and (3) meetings, see (Maya).' } }), ctx: ctx({ ...quiet, get_review_summary: { unread: 4 } }) });
    expect(out.text).toBe('**19** updates and 3 meetings, see (Maya).');
  });

  it('falls back to the plain facts, not cached, when the model fails', async () => {
    const out = await runDigest({ callModel: async () => { throw new Error('down'); }, ctx: ctx({ ...quiet, get_review_summary: { unread: 4 } }) });
    expect(out.cacheable).toBe(false);
    expect(out.text).toContain('Unread client updates: 4');
  });

  it('throws when every fact source fails', async () => {
    await expect(runDigest({ callModel: vi.fn(), ctx: ctx({}) })).rejects.toThrow();
  });
});
