import { strToU8, zipSync } from 'fflate';
import type { ClientCopy } from '@/domain/programs/clientCopy';
import { pngSize } from './png';

/**
 * The client copy of a program as a styled Word document (decision 0093): a black title band with
 * the logo, gold headings, a table per week, and the use notice in the page footer. Colours are the
 * app's dark theme (`src/index.css` @theme): ink 0A0A0A, gold C8A55D, grey EEEEEE. Gold is text only
 * on black, and a fill only under black text. Landscape, because a week has up to twelve columns.
 * Writes with `fflate`, no new dependency. DOM-free.
 */

const INK = '0A0A0A', GOLD = 'C8A55D', GREY = 'EEEEEE', PALE = 'F7F7F7', RULE = 'D0D0D0';
const PAGE = { w: 15840, h: 12240, margin: 720 };
const WIDTH = PAGE.w - PAGE.margin * 2;
const EMU_PER_PX = 9525;

const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;
const escape = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type RunStyle = { size?: number; color?: string; bold?: boolean; italic?: boolean };
const run = (text: string, { size = 20, color = INK, bold, italic }: RunStyle = {}) => text.split('\n').map((line, i) =>
  `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr>${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${escape(line)}</w:t></w:r>`).join('');
const para = (content: string, { before = 0, after = 0 } = {}) => `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/></w:pPr>${content}</w:p>`;
const shade = (fill: string) => `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`;
const edge = (name: string, color: string, size = 4) => `<w:${name} w:val="single" w:sz="${size}" w:space="0" w:color="${color}"/>`;

/** One cell. `fill` shades it, `top` draws a heavier gold rule above (the start of a day). */
const cell = (width: number, content: string, { fill, top, span }: { fill?: string; top?: boolean; span?: number } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span ? `<w:gridSpan w:val="${span}"/>` : ''}<w:tcBorders>${edge('top', top ? GOLD : RULE, top ? 12 : 4)}${edge('left', RULE)}${edge('bottom', RULE)}${edge('right', RULE)}</w:tcBorders>${fill ? shade(fill) : ''}<w:tcMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>${content}</w:tc>`;
const table = (widths: number[], rows: string[], header = false) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((row, i) => `<w:tr><w:trPr><w:cantSplit/>${header && i === 0 ? '<w:tblHeader/>' : ''}</w:trPr>${row}</w:tr>`).join('')}</w:tbl>`;

/** Column widths in twips, in proportion to the longest line in each column, summing to the page width. */
function columnWidths(columns: string[], rows: string[][]): number[] {
  const weight = columns.map((name, c) => Math.min(30, Math.max(4, name.length, ...rows.map((row) => Math.max(0, ...(row[c] ?? '').split('\n').map((line) => line.length))))) + 3);
  const total = weight.reduce((a, b) => a + b, 0);
  const widths = weight.map((w) => Math.floor((w / total) * WIDTH));
  widths[widths.length - 1]! += WIDTH - widths.reduce((a, b) => a + b, 0);
  return widths;
}

function bodyXml(copy: ClientCopy, logo: Uint8Array): string {
  const { width, height } = pngSize(logo);
  const cy = 46 * EMU_PER_PX, cx = Math.round((46 * width) / height) * EMU_PER_PX;
  const picture = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Modern Physique Systems logo" descr="Modern Physique Systems"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

  const band = table([WIDTH], [cell(WIDTH, para(picture, { before: 120, after: 120 })
    + para(run(copy.title, { size: 48, color: 'FFFFFF', bold: true }), { after: 40 })
    + para(run(copy.subtitle, { size: 26, color: GOLD }), { after: 160 }), { fill: INK })]);

  const labelW = 2600;
  const details = table([labelW, WIDTH - labelW], copy.details.map((d) => cell(labelW, para(run(d.label, { bold: true })), { fill: GREY }) + cell(WIDTH - labelW, para(run(d.value)), { fill: PALE })));
  const heading = (text: string) => table([WIDTH], [cell(WIDTH, para(run(text, { size: 26, bold: true })), { fill: GOLD })]);
  const gap = para('', { after: 120 });

  const out = [band, gap, details];
  if (copy.coachNotes) out.push(gap, heading('Notes from your coach'), table([WIDTH], [cell(WIDTH, para(run(copy.coachNotes)), { fill: PALE })]));
  if (copy.resources.length) {
    out.push(gap, heading('Resources'), table([labelW, WIDTH - labelW], copy.resources.map((r) =>
      cell(labelW, para(run(r.title, { bold: true })), { fill: GREY }) + cell(WIDTH - labelW, para(run([r.body, r.url].filter(Boolean).join('\n'))), { fill: PALE }))));
  }
  for (const t of copy.tables) {
    const widths = columnWidths(t.columns, t.rows);
    const starts = new Set(t.dayStarts);
    const notes = new Set(t.noteRows);
    out.push(`<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="120"/></w:pPr></w:p>`, heading(t.heading), para('', { after: 60 }), table(widths, [
      t.columns.map((name, c) => cell(widths[c]!, para(run(name, { color: GOLD, bold: true })), { fill: INK })).join(''),
      ...t.rows.map((row, r) => notes.has(r)
        ? cell(WIDTH, para(run(row[0]!, { italic: true })), { fill: PALE, span: t.columns.length })
        : row.length === 1 && t.columns.length > 1
        ? cell(WIDTH, para(run(row[0]!, { bold: true })), { fill: PALE, top: starts.has(r), span: t.columns.length })
        : row.map((text, c) => cell(widths[c]!, para(run(text)), { fill: PALE, top: starts.has(r) })).join('')),
    ], true));
  }
  return out.join('');
}

export function writeDocx(copy: ClientCopy, logo: Uint8Array): Uint8Array {
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const rels = (body: string) => strToU8(xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`));
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const footer = `<w:ftr ${ns}>${para(run(copy.notice, { size: 16, color: '595959', italic: true }), { after: 60 })}${para(run('Modern Physique Systems', { size: 16, color: INK, bold: true }))}</w:ftr>`;
  return zipSync({
    '[Content_Types].xml': strToU8(xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`)),
    '_rels/.rels': rels(rel('rId1', 'officeDocument', 'word/document.xml')),
    'word/_rels/document.xml.rels': rels(rel('rIdLogo', 'image', 'media/logo.png') + rel('rIdFooter', 'footer', 'footer1.xml')),
    'word/media/logo.png': logo,
    'word/footer1.xml': strToU8(xml(footer)),
    'word/document.xml': strToU8(xml(`<w:document ${ns}><w:body>${bodyXml(copy, logo)}<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${PAGE.w}" w:h="${PAGE.h}" w:orient="landscape"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin + 360}" w:left="${PAGE.margin}" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>`)),
  });
}
