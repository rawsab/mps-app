import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button, Panel, SectionHeading, TextField } from '@/components/ui';
import { ConfirmDialog } from '@/components/Dialog';
import { ProgramIcon } from '@/components/icons';
import { NUTRITION_DOCUMENT_ACCEPT, nutritionDocumentExtension, nutritionDocumentKind, nutritionDocumentProblem } from '@/domain/nutritionDocuments';
import { formatBytes, titleFromFileName } from '@/domain/scheduling/resources';
import { formatDate } from '@/lib/format';
import { requireSupabase } from '@/lib/supabase';

// A coach's document for one nutrition program, with every version kept. A client gets only the latest (decision 0102).

const BUCKET = 'nutrition-documents';
const DocumentsSchema = z.array(z.object({
  id: z.string(), programId: z.string(), title: z.string(), storagePath: z.string(), mimeType: z.string(), sizeBytes: z.number(), createdAt: z.string(),
}));
type NutritionDocument = z.infer<typeof DocumentsSchema>[number];
const documentsKey = (programId: string) => ['nutrition', 'documents', programId];

function useDocuments(programId: string) {
  return useQuery({
    queryKey: documentsKey(programId),
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('list_nutrition_documents', { p_program_id: programId });
      if (error) throw error;
      return DocumentsSchema.parse(data);
    },
  });
}

/** Uploads to `{client}/{program}/{uuid}.ext`, then records it. A file that can't be recorded is removed again. */
function useAddDocument(programId: string, clientId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, title }: { file: File; title: string }) => {
      const storage = requireSupabase().storage.from(BUCKET);
      const path = `${clientId}/${programId}/${crypto.randomUUID()}.${nutritionDocumentExtension(file.type)}`;
      const upload = await storage.upload(path, file, { contentType: file.type, upsert: false });
      if (upload.error) throw upload.error;
      const { error } = await requireSupabase().rpc('add_nutrition_document', { p_program_id: programId, p_path: path, p_title: title });
      if (error) {
        await storage.remove([path]);
        throw error;
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: documentsKey(programId) }),
  });
}

/** Removes the row, then the stored file. */
function useRemoveDocument(programId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await requireSupabase().rpc('remove_nutrition_document', { p_id: id });
      if (error) throw error;
      await requireSupabase().storage.from(BUCKET).remove([z.string().parse(data)]);
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: documentsKey(programId) }),
  });
}

const errorText = (error: unknown) => (error as { message?: string } | null)?.message || 'Something went wrong. Try again.';

/** A short-lived signed link, as with meeting resources; a click opens or downloads the file. */
function DocumentLink({ doc, children }: { doc: NutritionDocument; children: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function open() {
    setBusy(true); setFailed(false);
    const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrl(doc.storagePath, 3600);
    setBusy(false);
    if (error) return setFailed(true);
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }
  return <>
    <button type="button" onClick={() => void open()} disabled={busy} className="link text-left font-medium">{children}</button>
    {failed ? <span role="alert" className="ml-2 text-xs text-danger">Could not open the file.</span> : null}
  </>;
}

const detail = (doc: NutritionDocument) => `${nutritionDocumentKind(doc.mimeType)} · ${formatBytes(doc.sizeBytes)} · added ${formatDate(doc.createdAt)}`;

export function NutritionDocumentsPanel({ programId, clientId, coach, canEdit }: { programId: string; clientId: string; coach: boolean; canEdit: boolean }) {
  const documents = useDocuments(programId);
  const add = useAddDocument(programId, clientId);
  const remove = useRemoveDocument(programId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [removing, setRemoving] = useState<NutritionDocument | null>(null);
  const [showOlder, setShowOlder] = useState(false);
  const list = documents.data ?? [];
  const [latest, ...older] = list;
  // A client with nothing to read sees no panel at all.
  if (!coach && !latest) return null;

  function choose(chosen: File | null) {
    if (!chosen) return;
    const reason = nutritionDocumentProblem(chosen);
    setProblem(reason ?? '');
    if (reason) return;
    setFile(chosen);
    setTitle(titleFromFileName(chosen.name));
  }
  function reset() {
    setFile(null); setTitle(''); setProblem('');
    if (fileInput.current) fileInput.current.value = '';
  }
  function upload() {
    if (!file) return setProblem('Choose a file.');
    if (!title.trim()) return setProblem('Give the document a title.');
    add.mutate({ file, title }, { onSuccess: reset });
  }

  return (
    <Panel>
      <SectionHeading icon={<ProgramIcon />} className="mb-2">Nutrition document</SectionHeading>
      {documents.error ? <p role="alert" className="text-sm text-danger">{errorText(documents.error)}</p> : null}
      {latest ? (
        <div className="min-w-0 py-1">
          <p className="break-words"><DocumentLink doc={latest}>{latest.title}</DocumentLink></p>
          <p className="mt-1 text-xs text-muted">{detail(latest)}{coach ? ' · the client sees this version' : ''}</p>
        </div>
      ) : documents.isPending ? null : <p className="text-sm text-muted">No document yet. Add one and the client can open it from their Nutrition page.</p>}

      {coach && canEdit ? (
        <div className="mt-3 grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* The native input is hidden so the file name can take the room it needs, with Remove right after it. */}
            <input ref={fileInput} type="file" accept={NUTRITION_DOCUMENT_ACCEPT} aria-label={latest ? 'New version' : 'Document'} disabled={add.isPending}
              className="sr-only" tabIndex={-1} onChange={(event) => choose(event.target.files?.[0] ?? null)} />
            <Button variant="on-raised" disabled={add.isPending} onClick={() => fileInput.current?.click()}>Choose file</Button>
            <span className="min-w-0 max-w-full truncate text-sm">{file ? file.name : 'No file chosen'}</span>
            {latest ? <Button variant="ghost-danger" className="min-h-10 px-3" disabled={add.isPending} onClick={() => setRemoving(latest)}>Remove document</Button> : null}
          </div>
          {file ? (
            <div className="grid gap-3">
              <TextField label="Title" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} hint={`${formatBytes(file.size)}. ${latest ? 'This becomes the version the client sees.' : ''}`} />
              <div className="flex flex-wrap gap-2">
                <Button busy={add.isPending} onClick={upload}>{latest ? 'Upload new version' : 'Upload'}</Button>
                <Button variant="ghost" disabled={add.isPending} onClick={reset}>Cancel</Button>
              </div>
            </div>
          ) : null}
          {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
          {add.error ? <p role="alert" className="text-sm text-danger">{errorText(add.error)}</p> : null}
        </div>
      ) : null}

      {coach && older.length ? (
        <div className="mt-3">
          <button type="button" aria-expanded={showOlder} onClick={() => setShowOlder((v) => !v)} className="link text-sm">
            {showOlder ? 'Hide earlier versions' : `Earlier versions (${older.length})`}
          </button>
          {showOlder ? (
            <ul className="mt-2 divide-y divide-line">
              {older.map((doc) => (
                <li key={doc.id} className="flex min-h-12 items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1"><span className="block break-words text-sm"><DocumentLink doc={doc}>{doc.title}</DocumentLink></span><span className="mt-0.5 block text-xs text-muted">{detail(doc)}</span></span>
                  {canEdit ? <Button variant="ghost-danger" className="min-h-10 px-3" onClick={() => setRemoving(doc)}>Remove</Button> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {removing ? (
        <ConfirmDialog title={`Remove “${removing.title}”?`} confirmLabel="Remove" tone="danger" pending={remove.isPending}
          description="The file is deleted. If it is the version the client sees, they will see the one before it instead. It can't be undone."
          onClose={() => { setRemoving(null); remove.reset(); }}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}>
          {remove.error ? <p role="alert" className="text-sm text-danger">{errorText(remove.error)}</p> : null}
        </ConfirmDialog>
      ) : null}
    </Panel>
  );
}
