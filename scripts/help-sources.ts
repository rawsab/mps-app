import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HELP_PAGES } from '../src/domain/help/pages';
import type { HelpChunk, HelpSource } from '../src/domain/help/chunks';

export const EMBED_MODEL = '@cf/baai/bge-base-en-v1.5';
const CONTENT = new URL('../src/features/help/content/', import.meta.url);

/** Each page's MDX, plus the shared files it imports. */
export function helpSources(): HelpSource[] {
  return HELP_PAGES.map((p) => {
    const source = readFileSync(new URL(`${p.slug}.mdx`, CONTENT), 'utf8');
    const shared = [...source.matchAll(/from '\.\/shared\/([\w-]+\.mdx)'/g)].map((m) => readFileSync(new URL(`shared/${m[1]}`, CONTENT), 'utf8'));
    return { slug: p.slug, title: p.title, source, shared };
  });
}

/** Changes whenever any passage does; the seed file records it so a test can spot a stale index. */
export const sourceHash = (chunks: HelpChunk[]) => createHash('sha256').update(JSON.stringify(chunks)).digest('hex').slice(0, 16);
