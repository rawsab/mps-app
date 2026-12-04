/// <reference lib="webworker" />
import { importFile } from '@/domain/imports/importFile';
import { ImportError } from '@/domain/imports/limits';
import type { WorkerReply, WorkerRequest } from './runImport';

// Parses one file off the main thread (decision 0083). Formulas and macros are never run.
self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { bytes, fileName } = event.data;
  let reply: WorkerReply;
  try {
    reply = { ok: true, result: await importFile(bytes, fileName) };
  } catch (error) {
    reply = error instanceof ImportError
      ? { ok: false, code: error.code, message: error.message }
      : { ok: false, code: 'CORRUPT', message: 'This file could not be read.' };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply);
};
