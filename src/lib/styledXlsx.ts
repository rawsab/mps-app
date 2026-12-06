import { strToU8, zipSync } from 'fflate';
import type { ClientCopy } from '@/domain/programs/clientCopy';
import { pngSize } from './png';
import { sheetNames } from './xlsx';

/**
 * The client copy of a program as a styled workbook (decision 0093): a black title band with the
 * logo, gold rules, grey body rows and a use notice at the bottom of every sheet. Colours are the
 * app's dark theme (`src/index.css` @theme): ink #0a0a0a, surface #171717, gold #c8a55d. Gold sits
 * only on black or as a fill under black text, never as text on white. Every cell is an inline
 * string, so "1-2" stays a range and text starting with "=" stays text. DOM-free.
 */

// Style ids, in the order of `CELL_XFS` below.
const S = { text: 0, band: 1, title: 2, sub: 3, heading: 4, head: 5, body: 6, dayStart: 7, label: 8, note: 9, foot: 10 } as const;
type Style = (typeof S)[keyof typeof S];

type Cell = { text: string; style: Style; span?: number };
type Row = { cells: Cell[]; height?: number };
type Sheet = { name: string; widths: number[]; rows: Row[]; freezeRow?: number };

const border = (color: string, top = 'thin') => `<border><left style="thin"><color rgb="${color}"/></left><right style="thin"><color rgb="${color}"/></right><top style="${top}"><color rgb="${top === 'medium' ? 'FFC8A55D' : color}"/></top><bottom style="thin"><color rgb="${color}"/></bottom><diagonal/></border>`;
const font = (size: number, color: string, extra = '') => `<font>${extra}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/></font>`;
const fill = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
const xf = (fontId: number, fillId: number, borderId: number, align: string) =>
  `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${align}/></xf>`;

const STYLES = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="8">${font(11, 'FF0A0A0A')}${font(11, 'FFFFFFFF')}${font(22, 'FFFFFFFF', '<b/>')}${font(12, 'FFC8A55D')}${font(13, 'FF0A0A0A', '<b/>')}${font(11, 'FFC8A55D', '<b/>')}${font(10, 'FF595959', '<i/>')}${font(10, 'FFC8A55D')}</fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF0A0A0A')}${fill('FFC8A55D')}${fill('FFEEEEEE')}${fill('FFF7F7F7')}</fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>${border('FFD0D0D0')}${border('FFD0D0D0', 'medium')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">${[
  xf(0, 0, 0, 'vertical="top" wrapText="1"'),
  xf(1, 2, 0, 'vertical="center"'),
  xf(2, 2, 0, 'vertical="center"'),
  xf(3, 2, 0, 'vertical="top" wrapText="1"'),
  xf(4, 3, 0, 'vertical="center"'),
  xf(5, 2, 1, 'vertical="center" wrapText="1"'),
  xf(0, 5, 1, 'vertical="top" wrapText="1"'),
  xf(0, 5, 2, 'vertical="top" wrapText="1"'),
  xf(0, 4, 1, 'vertical="top" wrapText="1"'),
  xf(6, 0, 0, 'vertical="top" wrapText="1"'),
  xf(7, 2, 0, 'vertical="center" wrapText="1"'),
].join('')}</cellXfs>
</styleSheet>`;

const widthOf = (rows: readonly (readonly string[])[], col: number) =>
  Math.min(42, Math.max(6, ...rows.map((row) => Math.max(0, ...(row[col] ?? '').split('\n').map((line) => line.length))) .map((n) => n + 2)));

function sheetsFor(copy: ClientCopy): Sheet[] {
  const header = (width: number): Row[] => [
    { cells: [{ text: '', style: S.band, span: width }], height: 10 },
    { cells: [{ text: '', style: S.band, span: width }], height: 54 }, // the logo sits here
    { cells: [{ text: copy.title, style: S.title, span: width }], height: 36 },
    { cells: [{ text: copy.subtitle, style: S.sub, span: width }], height: 24 },
    { cells: [{ text: '', style: S.text, span: width }], height: 10 },
  ];
  const footer = (width: number): Row[] => [
    { cells: [{ text: '', style: S.text, span: width }], height: 10 },
    { cells: [{ text: copy.notice, style: S.note, span: width }], height: 48 },
    { cells: [{ text: 'Modern Physique Systems', style: S.foot, span: width }], height: 22 },
  ];

  // The first sheet: who and what, the coach's notes and resources.
  const overview: Row[] = [
    ...header(2),
    ...copy.details.map<Row>((d) => ({ cells: [{ text: d.label, style: S.label }, { text: d.value, style: S.body }] })),
    ...(copy.coachNotes ? [{ cells: [{ text: '', style: S.text, span: 2 }], height: 10 }, { cells: [{ text: 'Notes from your coach', style: S.heading, span: 2 }], height: 24 }, { cells: [{ text: copy.coachNotes, style: S.body, span: 2 }] }] satisfies Row[] : []),
    ...(copy.resources.length ? [
      { cells: [{ text: '', style: S.text, span: 2 }], height: 10 }, { cells: [{ text: 'Resources', style: S.heading, span: 2 }], height: 24 },
      ...copy.resources.map<Row>((r) => ({ cells: [{ text: r.title, style: S.label }, { text: [r.body, r.url].filter(Boolean).join('\n'), style: S.body }] })),
    ] satisfies Row[] : []),
    ...footer(2),
  ];
  const sheets: Sheet[] = [{ name: 'Program', widths: [24, 64], rows: overview }];

  for (const table of copy.tables) {
    const width = table.columns.length;
    const widths = table.columns.map((_, c) => widthOf([table.columns, ...table.rows], c));
    const starts = new Set(table.dayStarts);
    const notes = new Set(table.noteRows);
    const rows: Row[] = [
      ...header(width),
      { cells: [{ text: table.heading, style: S.heading, span: width }], height: 26 },
      { cells: table.columns.map((text) => ({ text, style: S.head })), height: 22 },
      ...table.rows.map<Row>((cells, r) => notes.has(r) ? { cells: [{ text: cells[0]!, style: S.body, span: width }] } : ({ cells: cells.map((text) => ({ text, style: starts.has(r) ? S.dayStart : S.body })) })),
      ...footer(width),
    ];
    sheets.push({ name: table.heading, widths, rows, freezeRow: 7 });
  }
  return sheets;
}

const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;
const escape = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ref = (index: number): string => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

function worksheetXml(sheet: Sheet): string {
  const merges: string[] = [];
  const rows = sheet.rows.map((row, r) => {
    let col = 0;
    const cells = row.cells.map((cell) => {
      const span = cell.span ?? 1;
      const own = `<c r="${ref(col)}${r + 1}" s="${cell.style}"${cell.text ? ` t="inlineStr"><is><t xml:space="preserve">${escape(cell.text)}</t></is></c>` : '/>'}`;
      // Cells a merge covers still carry the style, so a black band has no gaps.
      const covered = Array.from({ length: span - 1 }, (_, i) => `<c r="${ref(col + 1 + i)}${r + 1}" s="${cell.style}"/>`).join('');
      if (span > 1) merges.push(`${ref(col)}${r + 1}:${ref(col + span - 1)}${r + 1}`);
      col += span;
      return own + covered;
    }).join('');
    return `<row r="${r + 1}"${row.height ? ` ht="${row.height}" customHeight="1"` : ''}>${cells}</row>`;
  }).join('');
  const pane = sheet.freezeRow ? `<pane ySplit="${sheet.freezeRow}" topLeftCell="A${sheet.freezeRow + 1}" activePane="bottomLeft" state="frozen"/>` : '';
  return xml(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>
<cols>${sheet.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<drawing r:id="rId1"/>
</worksheet>`);
}

/** The logo, top left of the title band (row 2), `height` px tall. */
function drawingXml(logo: Uint8Array, height = 48): string {
  const { width, height: h } = pngSize(logo);
  const emu = 9525;
  return xml(`<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${12 * emu}</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>${3 * emu}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(height * width / h) * emu}" cy="${height * emu}"/>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Modern Physique Systems logo" descr="Modern Physique Systems"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(height * width / h) * emu}" cy="${height * emu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>
</xdr:wsDr>`);
}

export function writeStyledXlsx(copy: ClientCopy, logo: Uint8Array): Uint8Array {
  const sheets = sheetsFor(copy);
  const names = sheetNames(sheets.map((sheet) => sheet.name));
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  const rels = (body: string) => strToU8(xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}
</Types>`)),
    '_rels/.rels': rels(rel('rId1', 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': strToU8(xml(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name, i) => `<sheet name="${escape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)),
    'xl/_rels/workbook.xml.rels': rels(sheets.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') + rel(`rId${sheets.length + 1}`, 'styles', 'styles.xml')),
    'xl/styles.xml': strToU8(xml(STYLES)),
    'xl/media/logo.png': logo,
  };
  const drawing = drawingXml(logo);
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(worksheetXml(sheet));
    files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = rels(rel('rId1', 'drawing', `../drawings/drawing${i + 1}.xml`));
    files[`xl/drawings/drawing${i + 1}.xml`] = strToU8(drawing);
    files[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = rels(rel('rId1', 'image', '../media/logo.png'));
  });
  return zipSync(files);
}
