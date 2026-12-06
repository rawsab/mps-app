import { describe, expect, it } from 'vitest';
import { APP_UPDATE_PREFIX, toApiMessages } from '../../src/domain/assistant/messages';

describe('toApiMessages', () => {
  it('sends a note as an app update from the user side, and leaves other turns alone', () => {
    expect(toApiMessages([
      { role: 'user', content: 'Take Wednesday off' },
      { role: 'assistant', content: 'Proposed.' },
      { role: 'user', content: 'Time off saved: Wednesday, Dec 9, 2026 · 11:00 to 13:00', note: true },
      { role: 'user', content: 'did that save?' },
    ])).toEqual([
      { role: 'user', content: 'Take Wednesday off' },
      { role: 'assistant', content: 'Proposed.' },
      { role: 'user', content: `${APP_UPDATE_PREFIX}Time off saved: Wednesday, Dec 9, 2026 · 11:00 to 13:00` },
      { role: 'user', content: 'did that save?' },
    ]);
  });
});
