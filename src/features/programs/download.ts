import { backupFileName, programBackupSheets } from '@/domain/programs/backup';
import { clientCopy, clientCopyFileName } from '@/domain/programs/clientCopy';
import type { ProgramDraft } from '@/domain/programs/contract';
import { writeDocx } from '@/lib/docx';
import { writeStyledXlsx } from '@/lib/styledXlsx';
import { writeXlsx } from '@/lib/xlsx';
import { fetchProgramDraft } from './api';

export type BackupFormat = 'xlsx' | 'json';

/**
 * Saves a program to the coach's device (decision 0062): a spreadsheet to read, or the program file,
 * which keeps every field exactly as the app stores it.
 */
export function downloadProgram(draft: ProgramDraft, clientName: string, format: BackupFormat) {
  const blob = format === 'xlsx'
    ? new Blob([writeXlsx(programBackupSheets(draft)) as BlobPart], { type: XLSX_TYPE })
    : new Blob([`${JSON.stringify(draft, null, 2)}\n`], { type: 'application/json' });
  save(blob, backupFileName(clientName, draft, format));
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start the download after this tick, so the URL is released a little later.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * A styled copy to give the client (decision 0093): a spreadsheet for a mesocycle, a Word document
 * for personal training. Prescriptions only. Not a backup: it can't be restored from.
 */
export async function downloadClientCopy(draft: ProgramDraft, clientName: string) {
  if (draft.service === 'nutrition') throw new Error('Nutritional programs have no client copy yet.');
  const response = await fetch('/logo/mps-full-logo.png');
  if (!response.ok) throw new Error('The logo could not be loaded, so the file was not made.');
  const logo = new Uint8Array(await response.arrayBuffer());
  const copy = clientCopy(draft, clientName);
  const xlsx = draft.service === 'mesocycle';
  save(new Blob([(xlsx ? writeStyledXlsx(copy, logo) : writeDocx(copy, logo)) as BlobPart], { type: xlsx ? XLSX_TYPE : DOCX_TYPE }), clientCopyFileName(clientName, draft, xlsx ? 'xlsx' : 'docx'));
}

/** For lists, where the program isn't open: its latest saved content (the draft, else what's published). */
export async function downloadSavedProgram(programId: string, clientName: string, format: BackupFormat) {
  const snapshot = await fetchProgramDraft(programId);
  if (!snapshot.draft) throw new Error('This program has nothing to download yet.');
  downloadProgram(snapshot.draft, clientName, format);
}

export async function downloadSavedClientCopy(programId: string, clientName: string) {
  const snapshot = await fetchProgramDraft(programId);
  if (!snapshot.draft) throw new Error('This program has nothing to download yet.');
  await downloadClientCopy(snapshot.draft, clientName);
}
