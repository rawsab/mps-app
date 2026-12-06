import { useEffect, useId, useState } from 'react';
import { SaveStatus } from '@/components/SaveStatus';
import { IconButton } from '@/components/controls';
import { CloseIcon, PlusIcon } from '@/components/icons';
import { Button } from '@/components/ui';
import type { Exercise, ProgramDraft } from '@/domain/programs/contract';
import { dayMuscleChanges, formatChange, type LoggedSet, type TrainingSession } from '@/domain/training/volume';
import { logErrorMessage, useDeleteSet, useSaveSet, useSaveSwap, useUpdateSession, type SetInput } from './api';

/**
 * Mesocycle set logging (FR-07, decision 0021): weight and reps per set, up to the coach's maximum
 * set count. Each row saves on blur with a browser-generated id, so a retry updates the same row.
 * Entries that fail to save stay on screen with the error and a retry.
 */

type Unit = '' | 'lb' | 'kg' | 'BW' | 'pin';
type Row = { id: string; setNumber: number; weight: string; unit: Unit; reps: string; state: 'saved' | 'saving' | 'error' | 'new' | 'dirty'; message?: string; byStaff: boolean };

// A set with no load saved yet shows lb until the client picks another unit; nothing is stored until a weight is entered.
const DEFAULT_UNIT: Unit = 'lb';

const unitOf = (set: LoggedSet): Unit => (set.loadMode === 'bodyweight' ? 'BW' : set.loadMode === 'stack' ? 'pin' : set.loadUnit ?? '');
const toRow = (set: LoggedSet): Row => ({
  id: set.id, setNumber: set.setNumber, weight: set.loadValue === null ? '' : String(set.loadValue), unit: unitOf(set) || DEFAULT_UNIT,
  reps: set.reps === null ? '' : String(set.reps), state: 'saved', byStaff: set.updatedByStaff,
});
const NUMBER = /^\d+(?:\.\d+)?$/;

/** Prescribed unit, else the unit of the last set the client logged for anything this session, else lb. */
function defaultUnit(exercise: Exercise, session: TrainingSession, rows: Row[]): Unit {
  const last = rows.at(-1)?.unit;
  if (last) return last;
  const load = exercise.prescription.targets[0]?.load;
  if (load?.mode === 'bodyweight') return 'BW';
  if (load?.mode === 'stack') return 'pin';
  if ((load?.mode === 'external' || load?.mode === 'assisted') && load.unit) return load.unit;
  const recent = [...session.sets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).find((set) => unitOf(set));
  return recent ? unitOf(recent) : DEFAULT_UNIT;
}

/** Validates a row into the server call; returns a message instead when it can't be saved yet. */
function toInput(row: Row, session: TrainingSession, exercise: Exercise): SetInput | string {
  const weight = row.weight.trim();
  const reps = row.reps.trim();
  if (weight && !NUMBER.test(weight)) return row.unit === 'pin' ? 'Enter the pin number, e.g. 7' : 'Weight must be a number, e.g. 85 or 82.5';
  if (reps && !NUMBER.test(reps)) return 'Reps must be a number, e.g. 10 or 8.5';
  if (weight && row.unit === '') return 'Choose lb or kg for this weight';
  const base = { id: row.id, sessionId: session.id, exerciseId: exercise.id, setNumber: row.setNumber, reps: reps ? Number(reps) : null };
  if (row.unit === 'BW') return { ...base, loadMode: 'bodyweight', loadValue: null, loadUnit: null };
  if (!weight) return { ...base, loadMode: null, loadValue: null, loadUnit: null };
  // A machine's pin number: never a weight, so it has no unit (decision 0071).
  if (row.unit === 'pin') return { ...base, loadMode: 'stack', loadValue: Number(weight), loadUnit: null };
  return { ...base, loadMode: 'external', loadValue: Number(weight), loadUnit: row.unit as 'lb' | 'kg' };
}

export function ExerciseSetLog({ programId, session, exercise, readOnly, swap = false }: { programId: string; session: TrainingSession; exercise: Exercise; readOnly: boolean; swap?: boolean }) {
  const saveSet = useSaveSet(programId);
  const deleteSet = useDeleteSet(programId);
  const max = Math.ceil(exercise.prescription.setCount?.max ?? 0);
  const serverSets = session.sets.filter((set) => set.exerciseId === exercise.id).sort((a, b) => a.setNumber - b.setNumber);
  const [rows, setRows] = useState<Row[]>(() => serverSets.map(toRow));
  const [removeError, setRemoveError] = useState<string | null>(null);
  const swapSaved = session.swaps.some((x) => x.exerciseId === exercise.id);
  const [swapOpen, setSwapOpen] = useState(swapSaved);

  // Take in rows saved elsewhere (another device, a coach correction) unless they're being edited here.
  const signature = serverSets.map((set) => `${set.id}:${set.updatedAt}`).join('|');
  useEffect(() => {
    setRows((current) => {
      const local = new Map(current.map((row) => [row.id, row]));
      const merged = serverSets.map((set) => {
        const row = local.get(set.id);
        return row && row.state !== 'saved' ? row : toRow(set);
      });
      const unsaved = current.filter((row) => row.state !== 'saved' && !serverSets.some((set) => set.id === row.id));
      return [...merged, ...unsaved].sort((a, b) => a.setNumber - b.setNumber);
    });
    // serverSets is derived from signature.
  }, [signature]);

  const update = (id: string, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const save = (row: Row) => {
    const input = toInput(row, session, exercise);
    if (typeof input === 'string') { update(row.id, { state: 'error', message: input }); return; }
    update(row.id, { state: 'saving', message: undefined });
    saveSet.mutate(input, {
      onSuccess: () => update(row.id, { state: 'saved', message: undefined, byStaff: false }),
      onError: (err) => update(row.id, { state: 'error', message: logErrorMessage(err) }),
    });
  };

  const add = () => {
    const row: Row = { id: crypto.randomUUID(), setNumber: rows.length + 1, weight: rows.at(-1)?.weight ?? '', unit: defaultUnit(exercise, session, rows), reps: '', state: 'new', byStaff: false };
    setRows((current) => [...current, row]);
    // Save the empty row now so the set number is reserved; weight carries over from the last set.
    save(row);
  };

  const remove = (row: Row) => {
    setRemoveError(null);
    if (row.state === 'new' || (row.state === 'error' && !serverSets.some((set) => set.id === row.id))) {
      setRows((current) => current.filter((r) => r.id !== row.id));
      return;
    }
    deleteSet.mutate({ id: row.id, sessionId: session.id }, {
      onSuccess: () => setRows((current) => current.filter((r) => r.id !== row.id)),
      onError: (err) => setRemoveError(logErrorMessage(err)),
    });
  };

  if (max === 0) return <p className="mt-2 text-xs text-muted">Your coach hasn’t set a number of sets for this exercise.</p>;

  return (
    <div className="mt-3 border-t border-line pt-3">
      {swap && (swapOpen || swapSaved) ? <ExerciseSwap programId={programId} session={session} exercise={exercise} readOnly={readOnly} /> : null}
      {rows.length ? (
        <ol className="grid gap-2">
          {rows.map((row, index) => (
            <SetRow key={row.id} row={row} exerciseName={exercise.name} readOnly={readOnly} canRemove={index === rows.length - 1}
              onChange={(patch) => update(row.id, { ...patch, state: 'dirty', message: undefined })}
              onCommit={(next) => save(next)} onRemove={() => remove(row)} />
          ))}
        </ol>
      ) : null}
      {removeError ? <p role="alert" className="mt-2 text-xs text-danger">{removeError}</p> : null}
      {!readOnly ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" className="min-h-10 px-3" disabled={rows.length >= max} onClick={add}><PlusIcon />Add set</Button>
            {swap && !swapOpen && !swapSaved ? <Button variant="on-raised" className="min-h-10 px-3" onClick={() => setSwapOpen(true)}>I did a different exercise</Button> : null}
          </div>
          <span className="text-xs text-muted">{rows.length} of {max} {max === 1 ? 'set' : 'sets'}</span>
        </div>
      ) : null}
    </div>
  );
}

/** "I did a different exercise": a name for this session only. The program is never changed (decision 0099). */
function ExerciseSwap({ programId, session, exercise, readOnly }: { programId: string; session: TrainingSession; exercise: Exercise; readOnly: boolean }) {
  const saved = session.swaps.find((s) => s.exerciseId === exercise.id)?.name ?? '';
  const save = useSaveSwap(programId);
  const [name, setName] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setName(saved), [saved]);
  const commit = () => {
    if (name.trim() === saved) return;
    setError(null);
    save.mutate({ sessionId: session.id, exerciseId: exercise.id, name }, { onError: (err) => setError(logErrorMessage(err)) });
  };
  return (
    <div className="mb-3 grid gap-1">
      <label className="grid gap-1 text-sm">
        <span className="font-medium">What you did instead</span>
        <input value={name} maxLength={120} disabled={readOnly} placeholder={exercise.name} onChange={(e) => setName(e.target.value)} onBlur={commit}
          className="min-h-11 w-full rounded-card border border-line/60 bg-ink px-2 text-base text-text focus:border-gold focus:outline-none sm:text-sm" />
      </label>
      <p className="text-xs text-muted">Your coach sees this next to the planned exercise. The plan stays as written. Clear the box to go back to the planned exercise.</p>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

function SetRow({ row, exerciseName, readOnly, canRemove, onChange, onCommit, onRemove }: {
  row: Row; exerciseName: string; readOnly: boolean; canRemove: boolean;
  onChange: (patch: Partial<Row>) => void; onCommit: (row: Row) => void; onRemove: () => void;
}) {
  const id = useId();
  const label = `${exerciseName}, set ${row.setNumber}`;
  const field = 'min-h-11 w-full min-w-0 rounded-card border border-line/60 bg-ink px-2 text-base text-text focus:border-gold focus:outline-none sm:text-sm disabled:opacity-60';
  // Commit with the latest typed values; blur fires before React re-renders the parent.
  const commit = (patch: Partial<Row> = {}) => onCommit({ ...row, ...patch });
  return (
    <li>
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_4.75rem_minmax(0,1fr)_2.75rem] items-center gap-1.5">
        <span className="text-sm tabular-nums text-muted">Set {row.setNumber}</span>
        <input aria-label={`${label} weight`} inputMode="decimal" placeholder={row.unit === 'BW' ? 'BW' : row.unit === 'pin' ? 'Pin' : 'Weight'} value={row.unit === 'BW' ? '' : row.weight}
          disabled={readOnly || row.unit === 'BW'} className={field}
          onChange={(e) => onChange({ weight: e.target.value })} onBlur={(e) => commit({ weight: e.target.value })} />
        <select aria-label={`${label} unit`} value={row.unit} disabled={readOnly} className={`${field} px-1`}
          onChange={(e) => { const unit = e.target.value as Unit; onChange({ unit }); commit({ unit }); }}>
          <option value="">Unit</option>
          <option value="lb">lb</option>
          <option value="kg">kg</option>
          <option value="BW">BW</option>
          <option value="pin">Pin</option>
        </select>
        <input aria-label={`${label} reps`} inputMode="decimal" placeholder="Reps" value={row.reps} disabled={readOnly} className={field}
          aria-describedby={row.message ? `${id}-message` : undefined}
          onChange={(e) => onChange({ reps: e.target.value })} onBlur={(e) => commit({ reps: e.target.value })} />
        {!readOnly && canRemove ? (
          <IconButton label={`Remove ${label}`} tone="danger" onClick={onRemove}>
            <CloseIcon />
          </IconButton>
        ) : <span />}
      </div>
      <SaveStatus id={`${id}-message`} saving={row.state === 'saving'} className="ml-11 pt-1 text-xs text-muted">
          {row.state === 'error' ? <span className={row.message ? 'text-danger' : undefined}>{row.message ?? 'Not saved yet'}{row.message ? <> · <button type="button" className="underline" onClick={() => commit()}>Retry</button></> : null}</span> : row.byStaff ? 'Edited by your coach' : ''}
      </SaveStatus>
    </li>
  );
}

/** Sets per muscle and overall for the day, with the change since each muscle was last trained. */
export function SetTotals({ program, sessions, dayId }: { program: ProgramDraft; sessions: TrainingSession[]; dayId: string }) {
  const result = dayMuscleChanges(program, sessions, dayId);
  if (!result || result.volume.planned === 0) return null;
  const { volume, muscles } = result;
  return (
    <section aria-labelledby={`totals-${dayId}`} className="mb-6 rounded-card bg-surface-raised p-3">
      <h3 id={`totals-${dayId}`} className="mb-1 font-semibold">Set totals</h3>
      <p className="mb-3 text-xs text-muted">Logged sets (with reps) out of planned. Change compares with the last day that trained each muscle.</p>
      {muscles.length ? (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted"><th scope="col" className="py-1 font-medium">Muscle</th><th scope="col" className="py-1 text-right font-medium">Sets</th><th scope="col" className="py-1 text-right font-medium">Change</th></tr></thead>
          <tbody className="divide-y divide-line">
            {muscles.map((m) => (
              <tr key={m.key}>
                <th scope="row" className="py-2 text-left font-normal">
                  {m.name}
                  <span className="block text-xs text-muted">{m.comparedTo ? `vs ${m.comparedTo.label}${m.comparedTo.logged ? '' : ' (not logged)'}` : 'First time trained'}</span>
                </th>
                <td className="py-2 text-right align-top tabular-nums">{m.logged} <span className="text-muted">/ {m.planned}</span></td>
                <td className="py-2 text-right align-top tabular-nums">
                  <span className={m.change && m.change > 0 ? 'text-success' : m.change && m.change < 0 ? 'text-danger' : 'text-muted'}>{formatChange(m.change)}</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-line font-medium"><th scope="row" className="pt-2 text-left">Total sets</th><td className="pt-2 text-right tabular-nums">{volume.logged} <span className="font-normal text-muted">/ {volume.planned}</span></td><td /></tr></tfoot>
        </table>
      ) : (
        <p className="text-sm">Total sets: <span className="tabular-nums">{volume.logged} / {volume.planned}</span>. <span className="text-muted">Muscle totals appear once your coach adds muscle groups.</span></p>
      )}
    </section>
  );
}

type SessionPatch = Partial<{ status: TrainingSession['status']; performedOn: string | null; notes: string }>;

/** Saves session fields, keeping the rest as stored. */
function useSessionSave(programId: string, session: TrainingSession) {
  const updateSession = useUpdateSession(programId);
  const [error, setError] = useState<string | null>(null);
  const save = (patch: SessionPatch) => {
    setError(null);
    updateSession.mutate({ sessionId: session.id, status: session.status, performedOn: session.performedOn, notes: session.notes, ...patch }, { onError: (err) => setError(logErrorMessage(err)) });
  };
  return { save, error, pending: updateSession.isPending };
}

/** Workout date, above the exercises. */
export function SessionDate({ programId, session, readOnly }: { programId: string; session: TrainingSession; readOnly: boolean }) {
  const { save, error } = useSessionSave(programId, session);
  return (
    <section aria-label="Workout date" className="mb-6 grid gap-2">
      <label className="grid w-fit gap-1 text-sm">
        <span className="font-medium">Workout date</span>
        <input type="date" value={session.performedOn ?? ''} disabled={readOnly} onChange={(e) => save({ performedOn: e.target.value || null })}
          className="min-h-11 rounded-card border border-line/60 bg-ink px-2 text-base text-text sm:text-sm" />
      </label>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </section>
  );
}

/** Notes and completion, after the exercises so the client finishes where they stopped logging. */
export function SessionWrapUp({ programId, session, readOnly }: { programId: string; session: TrainingSession; readOnly: boolean }) {
  const { save, error, pending } = useSessionSave(programId, session);
  const [notes, setNotes] = useState(session.notes);
  useEffect(() => setNotes(session.notes), [session.notes]);
  const completed = session.status === 'completed';
  return (
    <section aria-label="Finish workout" className="mb-6 grid gap-3 rounded-card bg-surface-raised p-3">
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Notes</span>
        <textarea rows={2} value={notes} disabled={readOnly} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== session.notes) save({ notes }); }}
          placeholder="How did it go?" className="min-h-16 rounded-card border border-line/60 bg-ink px-2 py-2 text-base text-text sm:text-sm" />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {completed && session.completedAt ? <p className="text-xs text-muted">Completed {new Date(session.completedAt).toLocaleString()}</p> : <span />}
        {!readOnly ? (
          <Button variant={completed ? 'secondary' : 'primary'} busy={pending} onClick={() => save({ notes, status: completed ? 'in_progress' : 'completed' })}>
            {completed ? 'Reopen workout' : 'Mark workout complete'}
          </Button>
        ) : null}
      </div>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </section>
  );
}
