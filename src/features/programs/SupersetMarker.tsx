import { Badge } from '@/components/ui';
import type { SupersetMark } from '@/domain/programs/supersets';

/**
 * The # cell's superset bar and A1/A2 label, shared by the coach grid and the client spreadsheet.
 * The bar runs unbroken down the superset's rows; the cell must be `relative`.
 */
export function SupersetMarker({ mark }: { mark: SupersetMark }) {
  return <>
    <span aria-hidden className={`pointer-events-none absolute left-0 w-1 bg-gold ${mark.first ? 'top-2 rounded-t-full' : 'top-0'} ${mark.last ? 'bottom-2 rounded-b-full' : 'bottom-0'}`} />
    <Badge size="sm" tone="gold-soft" className="ml-1.5"><span className="sr-only">Superset </span>{mark.label}</Badge>
  </>;
}
