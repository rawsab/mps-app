import { useState } from 'react';
import { ConfirmDialog } from '@/components/Dialog';
import { NotesIcon } from '@/components/icons';
import { Alert, Button, Panel, SectionHeading, TextAreaField, TextField } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { nutritionError } from './api';
import { useDeleteNutritionNote, useNutritionNotes, useSaveNutritionNote, type NutritionNote } from './programApi';

/**
 * Dated notes that build up over a nutrition program, newest first (decision 0081). The coach adds,
 * edits and deletes them; the client reads them once the program is published.
 */
export function NutritionNotes({ programId, today, coach, editable }: { programId: string; today: string; coach: boolean; editable: boolean }) {
  const notes = useNutritionNotes(programId);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<NutritionNote | null>(null);
  const remove = useDeleteNutritionNote(programId);
  const list = notes.data ?? [];
  if (!coach && !list.length) return null;
  return (
    <Panel className="grid gap-4">
      <div>
        <SectionHeading icon={<NotesIcon />}>{coach ? 'Dated notes' : 'Notes from your coach'}</SectionHeading>
        {coach ? <p className="mt-1 text-sm text-muted">Notes build up by date, newest first. The client sees them once the program is published.</p> : null}
      </div>
      {coach && editable ? <NoteForm key="new" programId={programId} initial={{ id: null, noteDate: today, body: '' }} submitLabel="Add note" /> : null}
      <Alert visible={!!notes.error} title="Could not load notes">{nutritionError(notes.error)}</Alert>
      {coach && !list.length && !notes.isPending ? <p className="text-sm text-muted">No notes yet.</p> : null}
      {list.length ? <ol className="divide-y divide-line border-t border-line">
        {list.map((note) => <li key={note.id} className="py-3">
          {editing === note.id
            ? <NoteForm programId={programId} initial={{ id: note.id, noteDate: note.note_date, body: note.body }} submitLabel="Save note" onDone={() => setEditing(null)} />
            : <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-medium"><time dateTime={note.note_date}>{formatDate(note.note_date)}</time></p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{note.body}</p>
              </div>
              {coach && editable ? <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setEditing(note.id)}>Edit</Button>
                <Button variant="ghost" onClick={() => setDeleting(note)}>Delete</Button>
              </div> : null}
            </div>}
        </li>)}
      </ol> : null}
      {deleting ? <ConfirmDialog title="Delete this note?" tone="danger" confirmLabel="Delete note" pending={remove.isPending}
        description={`The note for ${formatDate(deleting.note_date)} is removed for you and the client.`}
        onClose={() => { if (!remove.isPending) { setDeleting(null); remove.reset(); } }}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>
        <Alert visible={!!remove.error} title="Note not deleted">{nutritionError(remove.error)}</Alert>
      </ConfirmDialog> : null}
    </Panel>
  );
}

function NoteForm({ programId, initial, submitLabel, onDone }: {
  programId: string; initial: { id: string | null; noteDate: string; body: string }; submitLabel: string; onDone?: () => void;
}) {
  const save = useSaveNutritionNote(programId);
  const [noteDate, setNoteDate] = useState(initial.noteDate);
  const [body, setBody] = useState(initial.body);
  const ready = !!noteDate && body.trim().length > 0;
  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      if (!ready) return;
      save.mutate({ id: initial.id, noteDate, body }, { onSuccess: () => {
        if (initial.id === null) setBody('');
        onDone?.();
      } });
    }}>
      <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <TextField label="Date" type="date" required min="1900-01-01" max="9998-01-01" value={noteDate} onChange={(event) => setNoteDate(event.target.value)} />
        <TextAreaField label="Note" rows={2} maxLength={5000} value={body} onChange={(event) => setBody(event.target.value)} />
      </div>
      <Alert visible={!!save.error} title="Note not saved">{nutritionError(save.error)}</Alert>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={save.isPending} disabled={!ready || save.isPending}>{submitLabel}</Button>
        {onDone ? <Button variant="secondary" disabled={save.isPending} onClick={onDone}>Cancel</Button> : null}
      </div>
    </form>
  );
}
