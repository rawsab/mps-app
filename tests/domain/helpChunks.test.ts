import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildChunks, plainText } from '../../src/domain/help/chunks';
import { helpSources, sourceHash } from '../../scripts/help-sources';

describe('help passages', () => {
  it('drops imports, examples and tags but keeps their text', () => {
    const out = plainText("import { Callout } from '../blocks';\n\nPress <Kbd>K</Kbd>.\n\n<Example caption=\"x\">\n<Demo />\n</Example>\n\n<Callout tone=\"note\">\nKeep this.\n</Callout>");
    expect(out).toBe('Press K.\n\nKeep this.');
  });
  it('splits on headings and keeps passages short', () => {
    const chunks = buildChunks([{ slug: 'a', title: 'A', source: 'Intro.\n\n## One\nText.\n\n## Two\n' + Array.from({ length: 30 }, () => 'word '.repeat(40)).join('\n\n'), shared: [] }]);
    expect(chunks.map((c) => c.heading).slice(0, 2)).toEqual(['A', 'One']);
    expect(chunks.every((c) => c.body.length <= 1300)).toBe(true);
  });
  it('indexes every page with no leftover markup', () => {
    const chunks = buildChunks(helpSources());
    expect(new Set(chunks.map((c) => c.slug)).size).toBe(helpSources().length);
    expect(chunks.filter((c) => /<\/?[A-Za-z]/.test(c.body))).toEqual([]);
  });
  const seed = readFileSync(new URL('../../supabase/seed/help_chunks.sql', import.meta.url), 'utf8');
  // The placeholder stays until the first `pnpm help:index`, which needs Cloudflare credentials.
  it.skipIf(seed.startsWith('-- source-hash: pending'))('has an index that matches the Help pages (run pnpm help:index after editing them)', () => {
    expect(seed.split('\n')[0]).toBe(`-- source-hash: ${sourceHash(buildChunks(helpSources()))}`);
  });
});
