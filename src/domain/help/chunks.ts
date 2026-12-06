/**
 * Splits the Help MDX into passages for Arnold's help search (decision 0105). Pure text in, text out: no
 * DOM, no Node, so the index script and the tests share it. Fictional `<Example>` demos are dropped
 * because they show UI, not instructions. Other JSX tags are removed and their text kept.
 */
export type HelpChunk = { slug: string; heading: string; body: string };

export type HelpSource = { slug: string; title: string; source: string; shared: string[] };

const MAX_CHARS = 1200;

export function plainText(mdx: string): string {
  return mdx
    .replace(/^(import|export) .*$/gm, '')
    .replace(/<Example\b[\s\S]*?<\/Example>/g, '')
    .replace(/<span className="sr-only">[^<]*<\/span>/g, '')
    .replace(/<\/?[A-Z][^>]*>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Starts a new chunk at each `##` heading; a section longer than MAX_CHARS splits on blank lines. */
function sections(text: string, fallback: string): { heading: string; body: string }[] {
  const out: { heading: string; body: string }[] = [];
  let heading = fallback;
  let lines: string[] = [];
  const flush = () => {
    const body = lines.join('\n').trim();
    if (body) out.push({ heading, body });
    lines = [];
  };
  for (const line of text.split('\n')) {
    const m = /^##\s+(.*)$/.exec(line);
    if (m) { flush(); heading = m[1]!.trim(); } else lines.push(line);
  }
  flush();
  return out.flatMap((s) => {
    if (s.body.length <= MAX_CHARS) return [s];
    const parts: string[] = [];
    let cur = '';
    for (const para of s.body.split(/\n\n+/)) {
      if (cur && cur.length + para.length > MAX_CHARS) { parts.push(cur); cur = para; } else cur = cur ? `${cur}\n\n${para}` : para;
    }
    if (cur) parts.push(cur);
    return parts.map((body) => ({ heading: s.heading, body }));
  });
}

export function buildChunks(pages: HelpSource[]): HelpChunk[] {
  return pages.flatMap((p) =>
    [p.source, ...p.shared].flatMap((src) => sections(plainText(src), p.title).map((s) => ({ slug: p.slug, ...s }))));
}

/** What gets embedded: the page and heading give a short passage its context. */
export const embedText = (title: string, c: HelpChunk) => `${title} / ${c.heading}\n${c.body}`;
