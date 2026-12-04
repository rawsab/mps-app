import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Dialog, DialogBody } from '@/components/Dialog';
import { ImportIcon } from '@/components/icons';
import { Alert, Button, Spinner } from '@/components/ui';
import type { NormalizedImport } from '@/domain/imports/contract';
import { defaultReview } from '@/domain/imports/review';
import type { EnrollmentRow } from '@/features/clients/api';
import { formatDateTime } from '@/lib/format';
import { findEarlierImports, importErrorMessage, useCreateImportBatch, type ImportBatch } from './api';
import { ImportFailed, ImportStopped, runImport } from './runImport';

type Earlier = Awaited<ReturnType<typeof findEarlierImports>>;
type Phase =
  | { step: 'choose' }
  | { step: 'reading'; fileName: string }
  | { step: 'duplicate'; result: NormalizedImport; enrollmentId: string; earlier: Earlier }
  | { step: 'creating' };

const SERVICE_NAMES = { mesocycle: 'mesocycle', personal_training: 'personal training' } as const;

/**
 * Step 1 of an import (decision 0083): choose a .xlsx or .docx file, read it in a worker with
 * Cancel, then open the full-page review. The client is the page's client; the file's own name
 * labels never pick one. The file is never uploaded.
 */
export function ImportProgramDialog({ clientId, clientName, enrollments, hasCurrentProgram, onClose }: {
  clientId: string; clientName: string; enrollments: EnrollmentRow[];
  /** Whether an enrollment already has a current program; the import then defaults to sitting beside it. */
  hasCurrentProgram: (enrollmentId: string) => boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const create = useCreateImportBatch();
  const [phase, setPhase] = useState<Phase>({ step: 'choose' });
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const live = enrollments.filter((e) => e.service !== 'nutrition' && e.status !== 'ended' && !e.archived_at);
  useEffect(() => () => reading.current?.abort(), []);

  const start = (result: NormalizedImport, enrollmentId: string) => {
    setPhase({ step: 'creating' });
    create.mutate({ enrollmentId, result, review: defaultReview(result, { hasCurrentProgram: hasCurrentProgram(enrollmentId) }) }, {
      onSuccess: (id) => { onClose(); navigate(`/coach/clients/${clientId}/imports/${id}`); },
      onError: () => setPhase({ step: 'choose' }),
    });
  };

  const read = async (file: File) => {
    setError(null); create.reset();
    const controller = new AbortController();
    reading.current = controller;
    setPhase({ step: 'reading', fileName: file.name });
    try {
      const result = await runImport(new Uint8Array(await file.arrayBuffer()), file.name, { signal: controller.signal });
      const service = result.profile.service;
      if (result.profile.status === 'unsupported' || service === null) throw new Error('This file doesn’t match the MPS mesocycle spreadsheet or the personal training document. Nothing was saved.');
      if (service === 'nutrition') throw new Error('This is a nutrition file. Nutrition imports come in a later step; for now, enter the program by hand.');
      const enrollment = live.find((e) => e.service === service);
      if (!enrollment) throw new Error(`This is a ${SERVICE_NAMES[service]} program, and ${clientName} has no live ${SERVICE_NAMES[service]} service. Add the service first.`);
      const earlier = await findEarlierImports(clientId, result.source.sha256);
      if (earlier.length) setPhase({ step: 'duplicate', result, enrollmentId: enrollment.id, earlier });
      else start(result, enrollment.id);
    } catch (err) {
      if (err instanceof ImportStopped && err.reason === 'cancelled') { setPhase({ step: 'choose' }); return; }
      setError(err instanceof ImportStopped || err instanceof ImportFailed || err instanceof Error ? err.message : importErrorMessage(err));
      setPhase({ step: 'choose' });
    } finally {
      reading.current = null;
    }
  };

  const openEarlier = (batch: Earlier[number]) => {
    onClose();
    navigate(batch.status === 'committed' && batch.program_id ? `/coach/clients/${clientId}/programs/${batch.program_id}` : `/coach/clients/${clientId}/imports/${batch.id}`);
  };

  const busy = phase.step === 'reading' || phase.step === 'creating';
  return (
    <Dialog title="Import a program" icon={<ImportIcon />} onClose={() => { if (!busy) onClose(); }}
      description={`For ${clientName}, from an MPS mesocycle spreadsheet or personal training document.`}
      footer={phase.step === 'duplicate' ? <>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" onClick={() => openEarlier(phase.earlier[0]!)}>Open that one</Button>
        <Button onClick={() => start(phase.result, phase.enrollmentId)}>Import again</Button>
      </> : <>
        {phase.step === 'reading' ? <Button variant="secondary" onClick={() => reading.current?.abort()}>Cancel</Button>
          : <Button variant="secondary" disabled={busy} onClick={onClose}>Close</Button>}
      </>}>
      <DialogBody className="grid gap-4 text-sm">
        {phase.step === 'choose' ? <>
          <label
            className={`grid cursor-pointer place-items-center gap-1 rounded-card border border-dashed px-4 py-8 text-center transition-colors ${dragging ? 'border-gold bg-gold/5' : 'border-line hover:border-muted'}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) void read(file); }}>
            <ImportIcon className="mb-1 size-7 text-text" />
            <span className="font-medium">Choose a file, or drop it here</span>
            <span className="text-muted">Excel (.xlsx) or Word (.docx), up to 10 MB</span>
            <input ref={input} type="file" accept=".xlsx,.docx" className="sr-only"
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void read(file); }} />
          </label>
          <p className="text-muted">The file stays on this device. It becomes a new draft program for {clientName}: you review it before anything is saved, and {clientName} sees it only when you publish.</p>
        </> : null}
        {phase.step === 'reading' ? <div className="flex items-center gap-3"><Spinner small label="Reading the file" /><span>Reading {phase.fileName}… This can take a few seconds.</span></div> : null}
        {phase.step === 'creating' ? <div className="flex items-center gap-3"><Spinner small label="Opening the review" /><span>Opening the review…</span></div> : null}
        {phase.step === 'duplicate' ? <Alert tone="note" title="This file was imported before">
          {describeEarlier(phase.earlier[0]!)} You can open it, or import the file again as a separate program.
        </Alert> : null}
        <Alert visible={!!error || !!create.error} title="File not imported">{error ?? importErrorMessage(create.error)}</Alert>
      </DialogBody>
    </Dialog>
  );
}

function describeEarlier(batch: Pick<ImportBatch, 'file_name' | 'status' | 'committed_at' | 'created_at'>): string {
  return batch.status === 'committed'
    ? `“${batch.file_name}” was saved as a program on ${formatDateTime(batch.committed_at!)}.`
    : `“${batch.file_name}” has an unfinished review from ${formatDateTime(batch.created_at)}.`;
}
