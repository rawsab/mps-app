import { PopupMenu } from '@/components/PopupMenu';
import { ArrowUpIcon, ArrowDownIcon, CopyIcon, LinkIcon, MoveIcon, SectionsIcon, TrashIcon, UnlinkIcon } from '@/components/icons';

export type GridCellAction = 'insertAbove' | 'insertBelow' | 'removeExercise' | 'joinSuperset' | 'leaveSuperset' | 'moveExercise' | 'toggleDaySections' | 'duplicateDay' | 'duplicateWeek' | 'removeDay' | 'removeWeek';
export function GridCellMenu({ x, y, label, hasDay, hasWeek, daySections, canInsert, canJoinSuperset, inSuperset, onAction, onClose }: {
  x: number; y: number; label: string; hasDay: boolean; hasWeek: boolean; daySections: boolean; canInsert: boolean; canJoinSuperset: boolean; inSuperset: boolean;
  onAction: (action: GridCellAction) => void; onClose: (restoreFocus: boolean) => void;
}) {
  return <PopupMenu x={x} y={y} label={label} onAction={onAction} onClose={onClose} items={[
    { action: 'insertAbove', label: 'Insert row above', icon: <ArrowUpIcon />, disabled: !canInsert },
    { action: 'insertBelow', label: 'Insert row below', icon: <ArrowDownIcon />, disabled: !canInsert },
    { action: 'removeExercise', label: 'Delete row', icon: <TrashIcon />, danger: true },
    { action: 'joinSuperset', label: 'Superset with row above', icon: <LinkIcon />, disabled: !canJoinSuperset, separator: true },
    { action: 'leaveSuperset', label: 'Remove from superset', icon: <UnlinkIcon />, disabled: !inSuperset },
    { action: 'moveExercise', label: 'Move exercise…', icon: <MoveIcon />, separator: true },
    { action: 'toggleDaySections', label: daySections ? 'Turn off sections for this day' : 'Turn on sections for this day', icon: daySections ? <span aria-hidden className="inline-grid size-4 place-items-center">✓</span> : <SectionsIcon />, disabled: !hasDay, separator: true },
    { action: 'duplicateDay', label: 'Duplicate day', icon: <CopyIcon />, disabled: !hasDay },
    { action: 'duplicateWeek', label: 'Duplicate week', icon: <CopyIcon />, disabled: !hasWeek },
    { action: 'removeDay', label: 'Delete day', icon: <TrashIcon />, disabled: !hasDay, danger: true, separator: true },
    { action: 'removeWeek', label: 'Delete week', icon: <TrashIcon />, disabled: !hasWeek, danger: true },
  ]} />;
}
