// Named edits to a program draft (decision 0106). The assistant proposes a list of these; the Edge
// Function applies them to a copy to show a diff, and the browser applies the same list to the fresh
// draft when the coach confirms, then validates it against ProgramDraft before saving. Pure and
// self-contained so both sides run exactly the same code. It never publishes anything.
import { normName, prescriptionText } from './assistant-kit.ts';

export const EDIT_OPS = [
  'set_sets', 'set_reps', 'set_rir', 'set_load', 'swap_exercise', 'exercise_note', 'day_note',
  'rename_day', 'rename_week', 'add_day', 'remove_day', 'add_week', 'remove_week',
] as const;
export type EditOp = (typeof EDIT_OPS)[number];

/** `week` and `day` count from 1. A missing week means every week; a missing day means every day. */
export type Edit = { op: EditOp; week?: number; day?: number; exercise?: string; value?: number; max?: number; unit?: 'lb' | 'kg'; text?: string };

export const MAX_EDITS = 20;
const MAX_TOUCHED = 80;

type Target = { effort: { kind: string; reps?: { min: number; max: number }; seconds?: { min: number; max: number }; perSide: boolean } | null; load: unknown; rir: { min: number; max: number } | null; rpe: unknown; annotations: string[] };
type Ex = { id: string; name: string; logicalKey: string; demoUrl: string | null; notes: string; alternatives: { id: string; name: string }[]; prescription: { setCount: { min: number; max: number } | null; targets: Target[] }; [k: string]: unknown };
type Section = { id: string; exercises: Ex[]; [k: string]: unknown };
type Day = { id: string; label: string; notes?: string; sections: Section[]; [k: string]: unknown };
type Week = { id: string; index: number; label: string; startDate?: string | null; days: Day[]; [k: string]: unknown };
export type DraftLike = { weeks: Week[]; [k: string]: unknown };

export type Change = { week: number; day: number; dayLabel: string; what: string; before: string; after: string };

const exercisesOf = (d: Day) => d.sections.flatMap((s) => s.exercises);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'exercise';
const finite = (n: unknown, what: string): number => {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${what} needs a number`);
  return n;
};
const range = (e: Edit, lo: number, hi: number, what: string) => {
  const min = finite(e.value, `${what} (value)`);
  const max = e.max === undefined ? min : finite(e.max, `${what} (max)`);
  if (min < lo || max > hi || min > max) throw new Error(`${what} must be from ${lo} to ${hi}, and the first number cannot be above the second`);
  return { min, max };
};

function weeksOf(draft: DraftLike, e: Edit): Week[] {
  if (e.week === undefined) return draft.weeks;
  const w = draft.weeks[e.week - 1];
  if (!w) throw new Error(`the program has ${draft.weeks.length} weeks; there is no week ${e.week}`);
  return [w];
}
/** Gives every id in a copy of a week a new value, so the copy is a separate week. */
function cloneWeek(week: Week, newId: () => string): Week {
  const copy = JSON.parse(JSON.stringify(week)) as Week;
  copy.id = newId();
  for (const d of copy.days) {
    d.id = newId();
    for (const sec of d.sections) {
      sec.id = newId();
      for (const ex of sec.exercises) { ex.id = newId(); for (const alt of ex.alternatives) alt.id = newId(); }
    }
  }
  return copy;
}

/** Finds the one exercise a name means within a day. Exact name first, then part of a name. */
function pick(day: Day, name: string): Ex | null {
  const all = exercisesOf(day);
  const lower = normName(name);
  const exact = all.filter((x) => normName(x.name) === lower);
  if (exact.length) return exact[0]!;
  const part = all.filter((x) => normName(x.name).includes(lower));
  if (part.length > 1) throw new Error(`"${name}" matches several exercises on day ${day.label || ''}: ${part.map((x) => x.name).join(', ')}. Use the full name`);
  return part[0] ?? null;
}

type Prescription = Ex['prescription'];
const nullTarget = { effort: null, load: null, rir: null, rpe: null, annotations: [] as string[] };
/** Only the part an edit touches, so a diff reads "3 sets → 4 sets" and not the whole target. */
function field(op: EditOp, p: Prescription): string {
  const t = p.targets[0];
  const text = (setCount: Prescription['setCount'], target: Partial<Target> | null) => prescriptionText({ setCount, targets: target ? [{ ...nullTarget, ...target }] : [] }).replace(/^x /, '');
  if (op === 'set_sets') return text(p.setCount, null);
  if (op === 'set_reps') return text(null, { effort: t?.effort ?? null });
  if (op === 'set_rir') return text(null, { rir: t?.rir ?? null });
  return text(null, { load: t?.load ?? null });
}

const onlyReps = (t: Target) => (t.effort && t.effort.kind !== 'reps' ? 'is timed, so it has no reps' : null);
const emptyTarget = (): Target => ({ effort: null, load: null, rir: null, rpe: null, annotations: [] });

/** Applies the edits to a copy and describes what changed. Throws a message the model can act on. */
export function applyEdits<T extends DraftLike>(draft: T, edits: Edit[], newId: () => string): { draft: T; changes: Change[] } {
  if (!edits.length || edits.length > MAX_EDITS) throw new Error(`send between 1 and ${MAX_EDITS} edits`);
  const next = JSON.parse(JSON.stringify(draft)) as T;
  const changes: Change[] = [];
  let touched = 0;

  for (const [n, e] of edits.entries()) {
    const at = `edit ${n + 1} (${e.op})`;
    try {
      if (!EDIT_OPS.includes(e.op)) throw new Error('unknown edit');
      const text = typeof e.text === 'string' ? e.text.trim() : '';
      // Edits to the structure.
      if (e.op === 'add_week') {
        const last = next.weeks.at(-1);
        if (!last) throw new Error('the program has no week to copy');
        const copy = cloneWeek(last, newId);
        copy.index = next.weeks.length + 1; copy.label = text || `Week ${copy.index}`; copy.startDate = null;
        next.weeks.push(copy);
        changes.push({ week: copy.index, day: 0, dayLabel: '', what: 'Week added', before: '', after: `a copy of week ${last.index}` });
        continue;
      }
      if (e.op === 'remove_week') {
        if (e.week === undefined) throw new Error('say which week');
        if (next.weeks.length < 2) throw new Error('a program needs at least one week');
        const [gone] = next.weeks.splice(e.week - 1, 1);
        if (!gone) throw new Error(`there is no week ${e.week}`);
        next.weeks.forEach((w, i) => { if (w.label === `Week ${w.index}`) w.label = `Week ${i + 1}`; w.index = i + 1; });
        changes.push({ week: e.week, day: 0, dayLabel: '', what: 'Week removed', before: `${gone.days.length} days`, after: '' });
        continue;
      }
      if (e.op === 'rename_week') {
        if (!text) throw new Error('give the new name in text');
        for (const w of weeksOf(next, e)) { changes.push({ week: w.index, day: 0, dayLabel: '', what: 'Week name', before: w.label, after: text.slice(0, 80) }); w.label = text.slice(0, 80); }
        continue;
      }
      // Everything below works on days.
      let found = 0;
      for (const w of weeksOf(next, e)) {
        if (e.op === 'add_day') {
          w.days.push({ id: newId(), label: text.slice(0, 80) || `Day ${w.days.length + 1}`, scheduledDate: null, sections: [{ id: newId(), kind: 'main', title: 'Main', instructions: '', exercises: [] }] });
          changes.push({ week: w.index, day: w.days.length, dayLabel: w.days.at(-1)!.label, what: 'Day added', before: '', after: w.days.at(-1)!.label });
          found++;
          continue;
        }
        if (e.op === 'remove_day') {
          if (e.day === undefined) throw new Error('say which day');
          const gone = w.days[e.day - 1];
          if (!gone) continue;
          w.days.splice(e.day - 1, 1);
          changes.push({ week: w.index, day: e.day, dayLabel: gone.label, what: 'Day removed', before: `${exercisesOf(gone).length} exercises`, after: '' });
          found++;
          continue;
        }
        for (const [di, d] of w.days.entries()) {
          if (e.day !== undefined && di !== e.day - 1) continue;
          const log = (what: string, before: string, after: string) => changes.push({ week: w.index, day: di + 1, dayLabel: d.label, what, before, after });
          if (e.op === 'rename_day') {
            if (!text) throw new Error('give the new name in text');
            log('Day name', d.label, text.slice(0, 80)); d.label = text.slice(0, 80); found++;
            continue;
          }
          if (e.op === 'day_note') {
            log('Day note', d.notes ?? '', text.slice(0, 5000)); d.notes = text.slice(0, 5000); found++;
            continue;
          }
          if (!e.exercise?.trim()) throw new Error('say which exercise');
          const ex = pick(d, e.exercise.trim());
          if (!ex) continue;
          if (++touched > MAX_TOUCHED) throw new Error('that touches too many exercises; narrow it to a week or a day');
          found++;
          const name = ex.name;
          const p = ex.prescription;
          const before = field(e.op, p);
          if (e.op === 'exercise_note') { log(`${name}: note`, ex.notes, text.slice(0, 2000)); ex.notes = text.slice(0, 2000); continue; }
          if (e.op === 'swap_exercise') {
            if (!text) throw new Error('give the new exercise name in text');
            log(`${name}: exercise`, name, text.slice(0, 120));
            ex.name = text.slice(0, 120); ex.logicalKey = slug(text); ex.demoUrl = null;
            continue;
          }
          if (e.op === 'set_sets') {
            const v = range(e, 1, 20, 'sets');
            if (v.min !== v.max) throw new Error('sets takes one number');
            p.setCount = { min: v.min, max: v.max };
            // Targets per set must match the set count.
            if (p.targets.length > 1) p.targets = Array.from({ length: v.max }, (_, i) => p.targets[Math.min(i, p.targets.length - 1)]!);
          } else {
            if (!p.targets.length) p.targets = [emptyTarget()];
            if (e.op === 'set_reps') {
              const v = range(e, 0, 200, 'reps');
              for (const t of p.targets) { const bad = onlyReps(t); if (bad) throw new Error(`${name} ${bad}`); t.effort = { kind: 'reps', reps: v, perSide: t.effort?.perSide ?? false }; }
            } else if (e.op === 'set_rir') {
              const v = range(e, 0, 10, 'RIR');
              for (const t of p.targets) t.rir = v;
            } else if (e.op === 'set_load') {
              if (e.unit !== 'lb' && e.unit !== 'kg') throw new Error('say whether the load is lb or kg');
              const v = range(e, 0, 2000, 'load');
              for (const t of p.targets) t.load = { mode: 'external', value: v, unit: e.unit };
            }
          }
          // An edit that changes nothing is not a change; say nothing rather than "4 sets → 4 sets".
          const after = field(e.op, p);
          if (before !== after) log(name, before || 'not set', after);
        }
      }
      if (!found) throw new Error(e.exercise ? `no exercise like "${e.exercise}" found there` : 'nothing matched');
    } catch (err) {
      throw new Error(`${at}: ${err instanceof Error ? err.message : 'could not apply'}`);
    }
  }
  if (!changes.length) throw new Error('those edits would change nothing; the program already has these values');
  return { draft: next, changes };
}

export type ChangeRow = { what: string; where: string; before: string; after: string };

/** The same change in several weeks becomes one row: Squat, "day 2 (Legs), weeks 1-4", 3 sets → 4 sets. */
export function groupChanges(changes: Change[]): ChangeRow[] {
  const groups = new Map<string, { c: Change; weeks: number[] }>();
  for (const c of changes) {
    const key = `${c.day}|${c.what}|${c.before}|${c.after}`;
    const g = groups.get(key);
    if (g) g.weeks.push(c.week); else groups.set(key, { c, weeks: [c.week] });
  }
  return [...groups.values()].map(({ c, weeks }) => {
    const sorted = [...new Set(weeks)].sort((a, b) => a - b);
    const span = sorted.length === 1 ? `week ${sorted[0]}` : sorted.every((w, i) => i === 0 || w === sorted[i - 1]! + 1) ? `weeks ${sorted[0]}-${sorted.at(-1)}` : `weeks ${sorted.join(', ')}`;
    return { what: c.what, where: c.day ? `day ${c.day}${c.dayLabel ? ` (${c.dayLabel})` : ''}, ${span}` : span, before: c.before, after: c.after };
  });
}

/** One line per change, for the model: "Squat, day 1 (Legs), weeks 1-3: RIR 3 → RIR 2". */
export function summariseChanges(changes: Change[]): string[] {
  return groupChanges(changes).map((r) => `${r.what}, ${r.where}${r.before || r.after ? `: ${r.before || 'none'} → ${r.after || 'removed'}` : ''}`);
}
