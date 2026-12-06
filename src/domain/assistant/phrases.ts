/** What Arnold "is doing" while the coach waits (decision 0095). The first shows at once; the rest cycle. */
export const WORKING_PHRASES = [
  'Arnold is working on it...',
  'Arnold is thinking...',
  'Arnold is mentally exercising...',
  'Arnold is warming up...',
  'Arnold is chalking up...',
  'Arnold is doing a few more reps...',
  'Arnold is checking the form...',
  'Arnold is racking the weights...',
  'Arnold is spotting the numbers...',
  'Arnold is adding a plate...',
  'Arnold is flexing the data...',
  'Arnold is stretching first...',
  'Arnold is counting reps...',
  'Arnold is hitting a new PR...',
  'Arnold is on the last set...',
  'Arnold is foam rolling the facts...',
] as const;

/** A random phrase that is not the one on screen, so the same line never shows twice in a row. */
export function nextPhrase(current: string, random: () => number = Math.random): string {
  const others = WORKING_PHRASES.filter((p) => p !== current);
  return others[Math.floor(random() * others.length)]!;
}
