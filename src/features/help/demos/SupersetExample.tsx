import { SupersetMarker } from '@/features/programs/SupersetMarker';
import { GRID_COLUMN_WIDTHS } from '@/features/programs/gridTableLayout';

// Fictional rows: two supersets around a straight-set exercise.
const ROWS = [
  { n: 1, name: 'Goblet squat', sets: '3', reps: '10', mark: { label: 'A1', first: true, last: false } },
  { n: 2, name: 'Push-up', sets: '3', reps: '12', mark: { label: 'A2', first: false, last: true } },
  { n: 3, name: 'Romanian deadlift', sets: '3', reps: '8', mark: null },
  { n: 4, name: 'Cable row', sets: '2', reps: '12', mark: { label: 'B1', first: true, last: false } },
  { n: 5, name: 'Face pull', sets: '2', reps: '15', mark: { label: 'B2', first: false, last: true } },
];

/** A few spreadsheet rows showing how supersets are marked in the # column. */
export function SupersetExample() {
  return (
    <div className="w-full overflow-x-auto rounded-card border border-line bg-surface">
      <table className="w-full border-separate border-spacing-0 text-base">
        <thead className="bg-surface-raised"><tr>
          {['#', 'Exercise', 'Sets', 'Reps / time'].map((label, i) => <th key={label} scope="col" className={`${[GRID_COLUMN_WIDTHS.order, GRID_COLUMN_WIDTHS.name, GRID_COLUMN_WIDTHS.sets, 'min-w-24'][i]} border-b border-r border-line px-3 py-2 text-left text-sm font-medium text-muted last:border-r-0`}>{label}</th>)}
        </tr></thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.n}>
              <td className="relative whitespace-nowrap border-b border-r border-line px-3 py-3 tabular-nums text-muted">{row.n}{row.mark ? <SupersetMarker mark={row.mark} /> : null}</td>
              <td className="border-b border-r border-line px-3 py-3 font-medium">{row.name}</td>
              <td className="border-b border-r border-line px-3 py-3">{row.sets}</td>
              <td className="border-b border-line px-3 py-3">{row.reps}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
