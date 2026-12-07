import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { WidgetView } from '@/features/assistant/ArnoldWidgets';
import type { Widget } from '@/features/assistant/api';

const html = (widget: Widget) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(WidgetView, { widget })));

describe('Arnold widgets', () => {
  it('draws stats with a meter and keeps text as text', () => {
    const out = html({ kind: 'stats', title: 'Billing', items: [{ label: 'Received', value: '$280', meter: 56, tone: 'good' }, { label: 'Who', value: '<script>alert(1)</script>' }] });
    expect(out).toContain('Billing');
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="56"');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });
  it('links only pages inside the coach workspace', () => {
    const out = html({ kind: 'list', title: 'Clients', rows: [{ title: 'Maya', href: '/coach/clients/abc' }, { title: 'Evil', href: 'https://evil.test/' }, { title: 'Also evil', href: '/sign-in' }] });
    expect(out).toContain('href="/coach/clients/abc"');
    expect(out).not.toContain('evil.test');
    expect(out).not.toContain('href="/sign-in"');
    expect(out).toContain('Evil');
  });
  it('groups rows, shows badges, and offers the rest after eight', () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({ title: `Row ${i}`, group: i < 6 ? 'Mon' : 'Tue', badge: i === 0 ? 'late' : undefined }));
    const out = html({ kind: 'list', title: 'Meetings', rows });
    expect(out.match(/>Mon</g)).toHaveLength(1);
    expect(out).toContain('>Tue<');
    expect(out).toContain('late');
    expect(out).toContain('Show 3 more');
    expect(out).not.toContain('Row 9');
  });
  it('says so when a list is empty', () => {
    expect(html({ kind: 'list', title: 'Requests', empty: 'No pending requests.', rows: [] })).toContain('No pending requests.');
  });
  it('draws counts as columns and measurements as a line, and nothing for one point', () => {
    const points = [{ label: 'Dec 1', value: 2 }, { label: 'Dec 2', value: 5 }, { label: 'Dec 3', value: 3 }];
    expect(html({ kind: 'trend', title: 'Entries per day', unit: 'entries', points })).toContain('Entries per day');
    expect(html({ kind: 'trend', title: 'Weight', unit: 'lb', points })).toContain('<svg');
    expect(html({ kind: 'trend', title: 'x', unit: 'lb', points: points.slice(0, 1) })).toBe('');
  });
  it('draws link cards that cut long labels, and drops a link outside the workspace', () => {
    const out = html({ kind: 'links', title: 'Maya: programs', items: [
      { label: 'Hypertrophy block', sub: 'Mesocycle', badge: 'current', tone: 'good', href: '/coach/clients/c1/programs/p1' },
      { label: 'Elsewhere', href: 'https://evil.test/' },
    ] });
    expect(out).toContain('href="/coach/clients/c1/programs/p1"');
    expect(out).toContain('truncate');
    expect(out).toContain('current');
    expect(out).not.toContain('evil.test');
    expect(html({ kind: 'links', items: [{ label: 'x', href: 'javascript:alert(1)' }] })).toBe('');
  });
  it('draws nothing for a kind it does not know', () => {
    expect(html({ kind: 'hologram', title: 'x' } as unknown as Widget)).toBe('');
  });
});

describe('Arnold action card', () => {
  it('shows the exact effect, who is told, and the buttons', async () => {
    const { QueryClientProvider, QueryClient } = await import('@tanstack/react-query');
    const { ActionCard } = await import('@/features/assistant/ArnoldActions');
    const proposal = {
      kind: 'meeting_cancel' as const, title: 'Cancel a meeting', lines: ['Grace Liu · Thu, Dec 10 at 11:00 AM · 40 min', 'Reason: Sick'], notifies: 'Grace Liu sees it as cancelled in their app.',
      confirmLabel: 'Cancel meeting', declineLabel: 'Keep it', undoable: true, args: { meetingId: 'x', reason: 'Sick' }, savedNote: 'Meeting cancelled.',
    };
    const out = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(MemoryRouter, null, createElement(ActionCard, { proposal, onNote: () => undefined }))));
    for (const text of ['Cancel a meeting', 'Reason: Sick', 'Grace Liu sees it as cancelled', 'Cancel meeting', 'Keep it']) expect(out).toContain(text);
    expect(out).not.toContain('Undo');
    expect(out).not.toContain('Done');
  });
});
