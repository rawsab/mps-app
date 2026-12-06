/**
 * Arnold's replies as a few safe blocks (decision 0095). The model writes a small Markdown subset:
 * paragraphs, bullet and numbered lists, and **bold**. Everything else stays plain text, so a link,
 * an image or HTML in a reply can never render. Widgets (tables, charts, changes) will be a new
 * block type here, sent by the function as data rather than parsed out of text.
 */
export type Inline = { text: string; bold: boolean };
export type AnswerBlock =
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'list'; ordered: boolean; items: Inline[][] };

/** `**bold**` toggles bold. An unmatched `**` stays as typed. */
export function parseInline(text: string): Inline[] {
  const parts = text.split('**');
  // An even number of parts means an odd number of markers: put the last one back as literal text.
  if (parts.length % 2 === 0) parts.splice(parts.length - 2, 2, `${parts[parts.length - 2]}**${parts[parts.length - 1]}`);
  return parts.map((part, i) => ({ text: part, bold: i % 2 === 1 })).filter((s) => s.text !== '');
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

export function parseAnswer(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  // True after a blank line: the next text starts a new paragraph. A list carries on across blank lines.
  let gap = false;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line === '') { gap = true; continue; }
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet || number) {
      const ordered = !!number;
      const item = parseInline((bullet ?? number)![1]!);
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(item);
      else blocks.push({ type: 'list', ordered, items: [item] });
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
