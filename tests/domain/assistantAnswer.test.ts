import { describe, expect, it } from 'vitest';
import { parseAnswer, parseInline } from '../../src/domain/assistant/answer';

describe('parseInline', () => {
  it('bolds text between double stars', () => {
    expect(parseInline('Next **Wednesday** is free')).toEqual([
      { text: 'Next ', bold: false }, { text: 'Wednesday', bold: true }, { text: ' is free', bold: false },
    ]);
  });
  it('bolds the rest of the line after a marker that is never closed', () => {
    expect(parseInline('It is **not closed')).toEqual([{ text: 'It is ', bold: false }, { text: 'not closed', bold: true }]);
    expect(parseInline('**Timeline:')).toEqual([{ text: 'Timeline:', bold: true }]);
  });
});

describe('parseAnswer', () => {
  it('splits paragraphs on blank lines and keeps single line breaks', () => {
    const blocks = parseAnswer('First line\nsecond line\n\nNew paragraph');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph' });
    expect((blocks[0] as { lines: unknown[] }).lines).toHaveLength(2);
  });
  it('reads bullet lists', () => {
    expect(parseAnswer('Meetings:\n- Grace at 11:00\n* Maya at 6:00')).toMatchObject([
      { type: 'paragraph' }, { type: 'list', ordered: false, items: [[{ text: 'Grace at 11:00' }], [{ text: 'Maya at 6:00' }]] },
    ]);
  });
  it('keeps one numbered list together across blank lines', () => {
    const blocks = parseAnswer('1. One\n\n2. Two\n\n3) Three');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'list', ordered: true });
    expect((blocks[0] as { items: unknown[] }).items).toHaveLength(3);
  });
  it('shows a heading as a bold line', () => {
    expect(parseAnswer('## This week')).toEqual([{ type: 'paragraph', lines: [[{ text: 'This week', bold: true }]] }]);
  });
  it('leaves links, images and HTML as plain text', () => {
    const [block] = parseAnswer('[click](http://x.test) <img src=x onerror=alert(1)> ![a](b)');
    expect(JSON.stringify(block)).toContain('<img src=x onerror=alert(1)>');
    expect(block).toMatchObject({ type: 'paragraph' });
    expect((block as { lines: { text: string }[][] }).lines[0]!.every((s) => typeof s.text === 'string')).toBe(true);
  });
  it('returns nothing for empty text', () => {
    expect(parseAnswer('  \n\n')).toEqual([]);
  });
});

describe('tables', () => {
  const md = 'By client:\n| Client | Entries | Share |\n|--------|---------|-------|\n| Maya Chen | 15 | **45%** |\n| Grace Liu | 7 |\n\nAfter.';
  it('reads a Markdown table between paragraphs, padding short rows', () => {
    const blocks = parseAnswer(md);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'table', 'paragraph']);
    expect(blocks[1]).toMatchObject({
      header: [[{ text: 'Client' }], [{ text: 'Entries' }], [{ text: 'Share' }]],
      rows: [[[{ text: 'Maya Chen' }], [{ text: '15' }], [{ text: '45%', bold: true }]], [[{ text: 'Grace Liu' }], [{ text: '7' }], []]],
    });
  });
  it('accepts alignment colons and no outer pipes', () => {
    expect(parseAnswer('a | b\n:--|--:\n1 | 2')[0]).toMatchObject({ type: 'table', rows: [[[{ text: '1' }], [{ text: '2' }]]] });
  });
  it('leaves a lone line with a pipe as text', () => {
    expect(parseAnswer('Use a | b to choose')[0]).toMatchObject({ type: 'paragraph' });
  });
  it('turns a line of dashes into a divider and keeps a dash list as a list', () => {
    expect(parseAnswer('Done.\n---\nHelp page: Clients').map((b) => b.type)).toEqual(['paragraph', 'rule', 'paragraph']);
    expect(parseAnswer('- one\n- two').map((b) => b.type)).toEqual(['list']);
  });
  it('reads italics and code, and leaves snake_case and spaced stars alone', () => {
    expect(parseInline('a *b* and _c_ and `d_e`')).toEqual([
      { text: 'a ', bold: false }, { text: 'b', bold: false, italic: true }, { text: ' and ', bold: false },
      { text: 'c', bold: false, italic: true }, { text: ' and ', bold: false }, { text: 'd_e', bold: false, code: true },
    ]);
    expect(parseInline('payment_notice and 2 * 3 * 4')).toEqual([{ text: 'payment_notice and 2 * 3 * 4', bold: false }]);
    expect(parseInline('__big__')).toEqual([{ text: 'big', bold: true }]);
  });
  it('keeps a link or image label and drops the address unless it is inside the coach workspace', () => {
    expect(parseInline('see [Help](https://x.test/a) now').map((p) => p.text).join('')).toBe('see Help now');
    expect(parseInline('see [Help](https://x.test/a) now').some((p) => p.href)).toBe(false);
    expect(parseInline('![pic](/coach/clients)').some((p) => p.href)).toBe(false);
    expect(parseInline('[x](//evil.test/coach/a)').some((p) => p.href)).toBe(false);
  });
  it('never shows a coach path written as plain text', () => {
    expect(parseInline('Base Block /coach/programs/f1c6-ea1f is archived').map((p) => p.text).join('')).toBe('Base Block is archived');
  });
  it('follows a link to a coach page and keeps bold inside it', () => {
    expect(parseInline('See [**Billing** help](/coach/help/billing) now')).toEqual([
      { text: 'See ', bold: false }, { text: 'Billing', bold: true, href: '/coach/help/billing' }, { text: ' help', bold: false, href: '/coach/help/billing' }, { text: ' now', bold: false },
    ]);
  });
  it('marks a nested bullet', () => {
    expect(parseAnswer('- a\n  - b\n- c')[0]).toMatchObject({ type: 'list', depths: [0, 1, 0] });
  });
});
