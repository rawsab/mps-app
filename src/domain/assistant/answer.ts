/**
 * Arnold's replies as a few safe blocks (decision 0095). The model writes a small Markdown subset:
 * paragraphs, bullet and numbered lists (one nested level), `---` dividers, **bold**, *italic* and `code`. Everything else stays plain text, so
 * an image or HTML in a reply can never render. A link renders only when it points inside the coach workspace. Widgets (tables, charts, changes) will be a new
 * block type here, sent by the function as data rather than parsed out of text.
 */
export type Inline = { text: string; bold: boolean; italic?: true; code?: true; href?: string };
export type AnswerBlock =
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'rule' }
  | { type: 'list'; ordered: boolean; items: Inline[][]; depths: number[] }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] };

// A paired *x* or _x_ with no space inside the markers; snake_case and "2 * 3" are left alone. Marked with \u0001 for the scan below.
const ITALIC = /(^|[^\w*])([*_])(?=[^\s*_])(.+?)(?<=[^\s*_])\2(?![\w*])/g;

/** The only links a reply can follow: pages inside the coach workspace. */
export const SAFE_HREF = /^\/coach\/[A-Za-z0-9/_-]*$/;
const BARE_PATH = /\s?\/coach\/[A-Za-z0-9/_-]*/g;
const LINK = /(!?)\[([^\]]*)\]\(([^)\s]*)\)/g;

/**
 * `**bold**` or `__bold__` toggles bold; a marker the model never closed ("**Timeline:") bolds the rest of the line and is not shown.
 * `*italic*`, `_italic_` and `code` render too. A `[label](/coach/...)` link is followed; any other link, and any image, keeps its label only.
 */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let bold = false;
  text.split(/`([^`]+)`/).forEach((part, i) => {
    if (i % 2 === 1) { out.push({ text: part, bold, code: true }); return; }
    // Each link is cut out first, so its label can hold **bold** but the address never reaches the text scan.
    let last = 0;
    const links: { label: string; href?: string }[] = [];
    const pieces: string[] = [];
    for (const m of part.matchAll(LINK)) {
      pieces.push(part.slice(last, m.index));
      links.push({ label: m[2]!, href: !m[1] && SAFE_HREF.test(m[3]!) ? m[3] : undefined });
      last = m.index + m[0].length;
    }
    pieces.push(part.slice(last));
    const scan = (chunk: string, href?: string) => {
      let italic = false;
      // A path written as plain text is never shown: only a proper link carries one.
      (href ? chunk : chunk.replace(BARE_PATH, '')).replace(ITALIC, '$1\u0001$3\u0001').split(/(\*\*|__|\u0001)/).forEach((tok) => {
        if (tok === '**' || tok === '__') bold = !bold;
        else if (tok === '\u0001') italic = !italic;
        else if (tok) out.push({ text: tok, bold, ...(italic ? { italic: true as const } : {}), ...(href ? { href } : {}) });
      });
    };
    pieces.forEach((chunk, i) => {
      scan(chunk);
      const link = links[i];
      if (link) scan(link.label, link.href);
    });
  });
  return out;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
/** Two spaces or a tab of indent makes a nested item. */
const depthOf = (raw: string) => (/^(\t|\s{2,})/.test(raw) ? 1 : 0);
const HEADING = /^\s*#{1,6}\s+(.*)$/;

const RULE = /^([-*_])(\s*\1){2,}$/;
const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
const cells = (line: string) => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()));

export function parseAnswer(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  // True after a blank line: the next text starts a new paragraph. A list carries on across blank lines.
  let gap = false;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === '') { gap = true; continue; }
    // A table: a header row with a pipe, a separator row of dashes, then rows that have a pipe.
    if (line.includes('|') && SEPARATOR.test((lines[i + 1] ?? '').trim()) && (lines[i + 1] ?? '').includes('-')) {
      const header = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim() !== '') rows.push(cells(lines[i]!.trim())), i++;
      i--;
      blocks.push({ type: 'table', header, rows: rows.map((r) => header.map((_, c) => r[c] ?? [])) });
      gap = false;
      continue;
    }
    if (RULE.test(line)) { blocks.push({ type: 'rule' }); gap = false; continue; }
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet || number) {
      const ordered = !!number;
      const item = parseInline((bullet ?? number)![1]!);
      if (last?.type === 'list' && last.ordered === ordered) { last.items.push(item); last.depths.push(depthOf(lines[i]!)); }
      else blocks.push({ type: 'list', ordered, items: [item], depths: [depthOf(lines[i]!)] });
    } else {
      // A heading is shown as a bold line.
      const heading = HEADING.exec(line);
      const inline = heading ? parseInline(heading[1]!).map((s) => ({ ...s, bold: true })) : parseInline(line);
      if (last?.type === 'paragraph' && !gap) last.lines.push(inline);
      else blocks.push({ type: 'paragraph', lines: [inline] });
    }
    gap = false;
  }
  return blocks;
}
