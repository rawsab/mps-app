import { useEffect, useState } from 'react';
import { SegmentedControl } from '@/components/controls';

export type ProgramZoom = '75' | '90' | '100';
const STORAGE_KEY = 'mps.programZoom';
const ZOOMS: readonly ProgramZoom[] = ['75', '90', '100'];

/**
 * Zoom for the Spreadsheet and Session views (decision 0072), remembered in this browser only.
 * CSS `zoom` shrinks text, spacing and widths together, and pointer positions stay consistent.
 */
export function useProgramZoom() {
  const [zoom, setZoom] = useState<ProgramZoom>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return ZOOMS.includes(stored as ProgramZoom) ? (stored as ProgramZoom) : '100';
    } catch {
      return '100';
    }
  });
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, zoom); } catch { /* Storage unavailable: zoom lasts for this visit. */ }
  }, [zoom]);
  return { zoom, setZoom, style: zoom === '100' ? undefined : { zoom: Number(zoom) / 100 } };
}

export function ZoomControl({ zoom, onChange }: { zoom: ProgramZoom; onChange: (zoom: ProgramZoom) => void }) {
  return <SegmentedControl label="Zoom" value={zoom} onChange={onChange} options={ZOOMS.map((value) => ({ value, label: `${value}%` }))} />;
}

const COMPACT_KEY = 'mps.compactLoad';

/** Compact load in the Spreadsheet (decision 0072), remembered in this browser only. */
export function useCompactLoad() {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(COMPACT_KEY) === '1'; } catch { return false; }
  });
  const set = (next: boolean) => {
    setOn(next);
    try { localStorage.setItem(COMPACT_KEY, next ? '1' : '0'); } catch { /* Storage unavailable: the choice lasts for this visit. */ }
  };
  return { on, set };
}
