import { describe, expect, it } from 'vitest';
import { restoreProgramFile } from '@/domain/programs/backup';
import { ProgramDraft } from '@/domain/programs/contract';

// Decision 0082: a program file (.json, decision 0062) becomes a new draft.
const draft = () => ProgramDraft.parse({
  schemaVersion: 1, service: 'personal_training', title: 'Session 4', compactLoad: true, coachNotes: 'Slow eccentrics',
  resources: [{ id: 'r1', title: 'Tempo', body: '3-1-1', url: null }],
  sharedSections: [],
  weeks: [{ id: 'w1', index: 1, label: 'Intro', startDate: '2026-11-23', days: [
    { id: 'd1', label: 'Legs', scheduledDate: '2026-11-24', useSections: true, sections: [{ id: 's1', kind: 'main', title: 'Main', instructions: '', exercises: [
      { id: 'e1', logicalKey: 'squat', name: 'Squat', alternatives: [{ id: 'a1', name: 'Leg press' }], groupId: 'g1', demoUrl: null, muscles: [], notes: 'Brace',
        prescription: { setCount: { min: 3, max: 3 }, targets: [{ effort: { kind: 'reps', reps: { min: 8, max: 8 }, perSide: false }, load: { mode: 'external', value: { min: 100, max: 100 }, unit: 'kg' }, rir: null, rpe: null, annotations: [] }] } },
    ] }] },
  ] }],
});
const ids = () => { let n = 0; return () => `new-${++n}`; };

describe('restoring a program file (decision 0082)', () => {
  it('reads a downloaded file back with fresh ids, keeping content and dates', () => {
    const source = draft();
    const result = restoreProgramFile(`${JSON.stringify(source, null, 2)}\n`, ids());
    if (!result.ok) throw new Error(result.message);
    expect(result.service).toBe('personal_training');
    const allIds = JSON.stringify(result.draft).match(/"id":"[^"]+"/g) ?? [];
    expect(allIds.every((id) => id.startsWith('"id":"new-'))).toBe(true);
    const strip = (d: ProgramDraft) => JSON.parse(JSON.stringify(d).replace(/"(id|groupId)":"[^"]+"/g, '"$1":"x"'));
    expect(strip(result.draft)).toEqual(strip(source));
    expect(result.draft.weeks[0]!.startDate).toBe('2026-11-23');
    expect(result.draft.weeks[0]!.days[0]!.scheduledDate).toBe('2026-11-24');
  });

  it('loads a file saved before sections moved to days', () => {
    const old = JSON.parse(JSON.stringify(draft()));
    delete old.weeks[0].days[0].useSections;
    old.weeks[0].useSections = true;
    const result = restoreProgramFile(JSON.stringify(old));
    expect(result.ok && result.draft.weeks[0]!.days[0]!.useSections).toBe(true);
  });

  it.each([
    ['not JSON', 'Program title,Week 1', 'isn’t a program file'],
    ['another JSON document', '{"name":"Maya"}', 'isn’t a program file'],
    ['a newer version', JSON.stringify({ ...draft(), schemaVersion: 2 }), 'newer version'],
    ['a nutritional program', JSON.stringify({ ...draft(), service: 'nutrition' }), 'Nutritional programs'],
  ])('refuses %s with a plain message', (_name, text, message) => {
    const result = restoreProgramFile(text);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toContain(message);
  });
});
