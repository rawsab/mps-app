import { afterEach, describe, expect, it, vi } from 'vitest';
import { importFile } from '@/domain/imports/importFile';
import { ImportFailed, ImportStopped, runImport, type ImportWorker, type WorkerReply } from '@/features/imports/runImport';
import { buildDocx } from './fixtures/build';

// Decision 0083: the import runs in a worker that Cancel and a 30-second stop terminate.
function fakeWorker(reply?: (request: { bytes: Uint8Array; fileName: string }) => Promise<WorkerReply>) {
  const worker: ImportWorker & { terminated: boolean } = {
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(message: { bytes: Uint8Array; fileName: string }) {
      void reply?.(message).then((data) => worker.onmessage?.({ data } as MessageEvent<WorkerReply>));
    },
    terminate() { worker.terminated = true; },
  } as ImportWorker & { terminated: boolean };
  return worker;
}

const docx = () => buildDocx([{ table: [['Day 1', 'Sets', 'Reps'], ['Squat', '3', '8']] }]);

describe('runImport', () => {
  afterEach(() => vi.useRealTimers());

  it('returns the parsed file and ends the worker', async () => {
    const worker = fakeWorker(async ({ bytes, fileName }) => ({ ok: true, result: await importFile(bytes, fileName) }));
    const result = await runImport(docx(), 'session.docx', { worker: () => worker });
    expect(result.profile.service).toBe('personal_training');
    expect(worker.terminated).toBe(true);
  });

  it('passes on a refused file as a plain message', async () => {
    const worker = fakeWorker(async () => ({ ok: false, code: 'LEGACY_OR_ENCRYPTED', message: 'This file is password-protected.' }));
    await expect(runImport(docx(), 'x.docx', { worker: () => worker })).rejects.toMatchObject({ name: 'ImportFailed', code: 'LEGACY_OR_ENCRYPTED' });
  });

  it('stops after the time limit', async () => {
    vi.useFakeTimers();
    const worker = fakeWorker();
    const running = runImport(docx(), 'x.docx', { worker: () => worker, timeoutMs: 30_000 });
    vi.advanceTimersByTime(30_000);
    await expect(running).rejects.toEqual(new ImportStopped('timeout'));
    expect(worker.terminated).toBe(true);
  });

  it('stops when cancelled, before or during the read', async () => {
    const worker = fakeWorker();
    const controller = new AbortController();
    const running = runImport(docx(), 'x.docx', { worker: () => worker, signal: controller.signal });
    controller.abort();
    await expect(running).rejects.toMatchObject({ reason: 'cancelled' });
    expect(worker.terminated).toBe(true);
    await expect(runImport(docx(), 'x.docx', { worker: () => fakeWorker(), signal: controller.signal })).rejects.toBeInstanceOf(ImportStopped);
  });

  it('refuses a reply that is not an import result', async () => {
    const worker = fakeWorker(async () => ({ ok: true, result: { nope: true } as never }));
    await expect(runImport(docx(), 'x.docx', { worker: () => worker })).rejects.toBeInstanceOf(ImportFailed);
  });
});
