import { describe, expect, it } from 'vitest';
import { availabilityConflict } from '@/domain/scheduling/availability';

describe('availabilityConflict', () => {
  const at = (time: string) => Date.parse(`2026-12-07T${time}:00Z`);
  const windows = [{ startsAt: '2026-12-07T09:00:00Z', endsAt: '2026-12-07T17:00:00Z' }];
  it('fits inside an open window', () => {
    expect(availabilityConflict(at('10:00'), at('11:00'), [], windows)).toBeNull();
  });
  it('is outside when no window holds the whole meeting', () => {
    expect(availabilityConflict(at('16:30'), at('17:30'), [], windows)).toBe('outside');
  });
  it('names time off first, and ignores extra hours', () => {
    const off = [{ kind: 'time_off', startsAt: '2026-12-07T10:30:00Z', endsAt: '2026-12-07T12:00:00Z' }];
    expect(availabilityConflict(at('10:00'), at('11:00'), off, windows)).toBe('time_off');
    expect(availabilityConflict(at('10:00'), at('11:00'), [{ ...off[0]!, kind: 'extra_hours' }], windows)).toBeNull();
  });
  it('skips the window check until availability is set', () => {
    expect(availabilityConflict(at('22:00'), at('23:00'), [], null)).toBeNull();
  });
});
