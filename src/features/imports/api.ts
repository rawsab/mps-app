import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NormalizedImport } from '@/domain/imports/contract';
import type { CommitSession, ImportReview } from '@/domain/imports/review';
import type { ProgramDraft, ServiceKind } from '@/domain/programs/contract';
import { requireSupabase } from '@/lib/supabase';

/** A saved import (decision 0083). `result` loses its source items once committed. */
export type ImportBatch = {
  id: string; client_id: string; enrollment_id: string; service: Exclude<ServiceKind, 'nutrition'>;
  file_name: string; sha256: string; size_bytes: number; kind: 'xlsx' | 'docx';
  status: 'reviewing' | 'committed' | 'cancelled';
  result: NormalizedImport; review: ImportReview; review_version: number;
  program_id: string | null; created_at: string; committed_at: string | null;
};

const BATCH_COLUMNS = 'id, client_id, enrollment_id, service, file_name, sha256, size_bytes, kind, status, result, review, review_version, program_id, created_at, committed_at';
const batchKey = (id: string) => ['imports', id];

export function useImportBatch(id: string | undefined) {
  return useQuery({
    queryKey: batchKey(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('import_batches').select(BATCH_COLUMNS).eq('id', id!).maybeSingle();
      if (error) throw error;
      return data as ImportBatch | null;
    },
  });
}

/** Earlier imports of the same file for this client, so a second import is a choice. */
export async function findEarlierImports(clientId: string, sha256: string) {
  const { data, error } = await requireSupabase().from('import_batches').select('id, file_name, status, program_id, committed_at, created_at')
    .eq('client_id', clientId).eq('sha256', sha256).neq('status', 'cancelled').order('created_at', { ascending: false });
  if (error) throw error;
  return data as Pick<ImportBatch, 'id' | 'file_name' | 'status' | 'program_id' | 'committed_at' | 'created_at'>[];
}

export function useCreateImportBatch() {
  return useMutation({
    mutationFn: async ({ enrollmentId, result, review }: { enrollmentId: string; result: NormalizedImport; review: ImportReview }) => {
      const { data, error } = await requireSupabase().rpc('create_import_batch', { p_enrollment_id: enrollmentId, p_result: result, p_review: review });
      if (error) throw error;
      return data as string;
    },
  });
}

export async function saveImportReview(batchId: string, version: number, review: ImportReview) {
  const { data, error } = await requireSupabase().rpc('save_import_review', { p_batch_id: batchId, p_expected_version: version, p_review: review });
  if (error) throw error;
  return data as number;
}

export function useCommitImport(batchId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, review, draft, history }: { key: string; review: ImportReview; draft: ProgramDraft; history: CommitSession[] }) => {
      const { data, error } = await requireSupabase().rpc('commit_import', { p_batch_id: batchId, p_idempotency_key: key, p_review: review, p_draft: draft, p_history: history });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => Promise.all([cache.invalidateQueries({ queryKey: batchKey(batchId) }), cache.invalidateQueries({ queryKey: ['programs'] })]),
  });
}

export function useCancelImport(batchId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await requireSupabase().rpc('cancel_import', { p_batch_id: batchId });
      if (error) throw error;
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: batchKey(batchId) }),
  });
}

export function importErrorMessage(error: unknown): string {
  const e = error as { code?: string; message?: string };
  if (e?.code === '42501') return 'You don’t have access to import for this client.';
  if (e?.code === 'PT409') return 'This import changed in another tab. Reload to see the latest choices.';
  if (e?.code === '22023' || e?.code === '55000') return e.message ? e.message[0]!.toUpperCase() + e.message.slice(1) + '.' : 'Check your choices.';
  if (e?.message === 'Failed to fetch') return 'Could not reach the server. Your choices are kept here; try again.';
  return e?.message ?? 'Something went wrong. Try again.';
}

/** Past workouts from an import that wait for the program's first publish (decision 0084). */
export function usePendingImportHistory(programId: string | undefined) {
  return useQuery({
    queryKey: ['imports', 'pending', programId],
    enabled: !!programId,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('import_pending_history').select('sessions').eq('program_id', programId!).maybeSingle();
      if (error) throw error;
      const sessions = (data?.sessions ?? []) as CommitSession[];
      return sessions.length ? { sessions, workouts: sessions.length, sets: sessions.reduce((n, s) => n + (s.sets?.length ?? 0), 0) } : null;
    },
  });
}
