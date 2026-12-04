import { readPart, type Archive } from './archive';
import type { ImportAccumulator } from './builder';
import type { DocumentProperties } from './contract';
import { find, kids, parseXml, tagOf, textOf, type XNode } from './xml';

const CORE: [keyof DocumentProperties, string][] = [
  ['title', 'dc:title'],
  ['subject', 'dc:subject'],
  ['creator', 'dc:creator'],
  ['lastModifiedBy', 'cp:lastModifiedBy'],
  ['created', 'dcterms:created'],
  ['modified', 'dcterms:modified'],
];
const APP: [keyof DocumentProperties, string][] = [['application', 'Application']];

function fields(archive: Archive, part: string, root: string, wanted: [keyof DocumentProperties, string][]) {
  const xml = readPart(archive, part);
  if (!xml) return [];
  const top = find(parseXml(xml), root);
  const children: XNode[] = top ? kids(top) : [];
  return wanted.flatMap(([key, tag]) => {
    const node = children.find((child) => tagOf(child) === tag);
    const value = node ? textOf({ wrap: [node] } as XNode, tag).trim() : '';
    return value ? [{ key, tag, part, value }] : [];
  });
}

/**
 * Reads the file's own properties (`docProps/core.xml`, `docProps/app.xml`): title, author, last
 * editor, dates and the application that saved it (decision 0068). They suggest a title and show
 * in Review; they are never client identity or activity dates (FR-15). Each one is registered and
 * excluded as metadata, so it stays accounted for.
 */
export function readDocumentProperties(archive: Archive, acc: ImportAccumulator): DocumentProperties {
  const found = [...fields(archive, 'docProps/core.xml', 'cp:coreProperties', CORE), ...fields(archive, 'docProps/app.xml', 'Properties', APP)];
  const properties: DocumentProperties = { title: null, subject: null, creator: null, lastModifiedBy: null, created: null, modified: null, application: null };
  for (const { key, tag, part, value } of found) {
    properties[key] = value.slice(0, 500);
    const id = `${part}#${tag}`;
    acc.register(id, { kind: 'file_property', part, name: tag }, { type: 'text', value, formula: null, numberFormat: null });
    acc.exclude(id, 'metadata', 'File property; shown in Review, never used as the client or an activity date');
  }
  return properties;
}
