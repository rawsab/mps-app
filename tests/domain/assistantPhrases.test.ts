import { describe, expect, it } from 'vitest';
import { WORKING_PHRASES, nextPhrase } from '../../src/domain/assistant/phrases';

describe('nextPhrase', () => {
  it('never repeats the phrase on screen, whatever the random draw', () => {
    for (const current of WORKING_PHRASES) {
      for (const draw of [0, 0.25, 0.5, 0.75, 0.999999]) expect(nextPhrase(current, () => draw)).not.toBe(current);
    }
  });
  it('can reach every other phrase', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(nextPhrase(WORKING_PHRASES[0], () => i / 1000));
    expect(seen.size).toBe(WORKING_PHRASES.length - 1);
  });
  it('has no duplicate phrases and all end in an ellipsis', () => {
    expect(new Set(WORKING_PHRASES).size).toBe(WORKING_PHRASES.length);
    expect(WORKING_PHRASES.every((p) => p.endsWith('...'))).toBe(true);
  });
});
