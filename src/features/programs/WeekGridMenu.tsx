import { useId, useRef, useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, MoreIcon, SectionsIcon, TrashIcon } from '@/components/icons';
import { IconButton } from '@/components/controls';
import { PopupMenu } from '@/components/PopupMenu';
export type WeekAction = 'duplicate' | 'delete' | 'up' | 'down' | 'toggleSections';
export function WeekGridMenu({ label, first, last, disabled, sectionsEnabled, onAction }: {
  label: string; first: boolean; last: boolean; disabled: boolean; sectionsEnabled: boolean; onAction: (action: WeekAction) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const close = (restore: boolean) => { setPosition(null); if (restore) trigger.current?.focus({ preventScroll: true }); };
  return <>
    <IconButton ref={trigger} label={`Options for ${label}`} size="sm" aria-haspopup="menu" aria-expanded={!!position} aria-controls={position ? id : undefined}
      disabled={disabled}
      onClick={() => { const rect = trigger.current!.getBoundingClientRect(); setPosition(position ? null : { x: rect.right - 208, y: rect.bottom }); }}>
      <MoreIcon />
    </IconButton>
    {position ? <PopupMenu {...position} id={id} label={label} trigger={trigger} onClose={close}
      onAction={(action: WeekAction) => { close(true); onAction(action); }} items={[
        { action: 'toggleSections', label: `Turn ${sectionsEnabled ? 'off' : 'on'} sections for all days`, icon: sectionsEnabled ? <span aria-hidden className="inline-grid size-4 place-items-center">✓</span> : <SectionsIcon /> },
        { action: 'duplicate', label: 'Duplicate week', icon: <CopyIcon /> },
        { action: 'delete', label: 'Delete week', icon: <TrashIcon />, danger: true },
        { action: 'up', label: 'Move up', icon: <ArrowUpIcon />, disabled: first, separator: true },
        { action: 'down', label: 'Move down', icon: <ArrowDownIcon />, disabled: last },
      ]} /> : null}
  </>;
}
