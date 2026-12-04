import { NormalizedImport } from '@/domain/imports/contract';
import { IMPORT_LIMITS, type ImportErrorCode } from '@/domain/imports/limits';

export type WorkerRequest = { bytes: Uint8Array; fileName: string };
export type WorkerReply = { ok: true; result: NormalizedImport } | { ok: false; code: ImportErrorCode; message: string };

/** The parts of a Worker this uses, so tests can pass a fake. */
export type ImportWorker = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((event: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};

export class ImportStopped extends Error {
  constructor(readonly reason: 'cancelled' | 'timeout') {
    super(reason === 'cancelled' ? 'Import cancelled.' : 'Reading the file took longer than 30 seconds, so it was stopped. Check it is an MPS template, or try a smaller file.');
    this.name = 'ImportStopped';
  }
}

export class ImportFailed extends Error {
  constructor(readonly code: ImportErrorCode, message: string) {
    super(message);
    this.name = 'ImportFailed';
  }
}

const createWorker = (): ImportWorker => new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });

/**
 * Reads a file in a Web Worker (decision 0083): Cancel and a 30-second stop terminate the worker,
 * so a stuck parse never freezes the page. The worker's result is untrusted and parsed again here.
 */
export function runImport(bytes: Uint8Array, fileName: string, options: { signal?: AbortSignal; timeoutMs?: number; worker?: () => ImportWorker } = {}): Promise<NormalizedImport> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(new ImportStopped('cancelled')); return; }
    const worker = (options.worker ?? createWorker)();
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      fn();
    };
    const onAbort = () => finish(() => reject(new ImportStopped('cancelled')));
    const timer = setTimeout(() => finish(() => reject(new ImportStopped('timeout'))), options.timeoutMs ?? IMPORT_LIMITS.parseTimeoutMs);
    options.signal?.addEventListener('abort', onAbort);
    worker.onmessage = (event) => finish(() => {
      const reply = event.data;
      if (!reply.ok) { reject(new ImportFailed(reply.code, reply.message)); return; }
      const parsed = NormalizedImport.safeParse(reply.result);
      if (parsed.success) resolve(parsed.data);
      else reject(new ImportFailed('CORRUPT', 'This file could not be read.'));
    });
    worker.onerror = () => finish(() => reject(new ImportFailed('CORRUPT', 'This file could not be read.')));
    worker.postMessage({ bytes, fileName } satisfies WorkerRequest, [bytes.buffer]);
  });
}
