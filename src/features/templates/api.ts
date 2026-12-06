import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { copyProgramDraft } from '@/domain/programs/commands';
import { ProgramDraft, type ServiceKind } from '@/domain/programs/contract';
import { requireSupabase } from '@/lib/supabase';
import { rpcError, type DraftSnapshot, type SaveResult } from '@/features/programs/api';
import type { DraftStore } from '@/features/programs/useDraftEditor';

export type TemplateService = Exclude<ServiceKind, 'nutrition'>;
export type TemplateRow = { id: string; service: TemplateService; title: string; archived_at: string | null; updated_at: string };

export function useTemplates() {
  return useQuery({
    queryKey: ['templates'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('templates').select('id, service, title, archived_at, updated_at').order('updated_at', { ascending: false });
      if (error) throw error;
      return data as TemplateRow[];
    },
  });
}

export function useTemplate(templateId: string | undefined) {
  return useQuery({
    queryKey: ['templates', templateId],
    enabled: !!templateId,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('templates').select('id, service, title, archived_at, updated_at').eq('id', templateId!).maybeSingle();
      if (error) throw error;
      return data as TemplateRow | null;
    },
  });
}

async function fetchTemplateDraft(templateId: string): Promise<DraftSnapshot> {
  const { data, error } = await requireSupabase().from('template_versions').select('content, lock_version').eq('template_id', templateId).eq('status', 'draft').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Template not found.');
  return { revisionNumber: null, status: 'draft', lockVersion: data.lock_version as number, draft: ProgramDraft.parse(data.content) };
}

async function saveTemplateDraft(templateId: string, expectedVersion: number | null, draft: ProgramDraft): Promise<SaveResult> {
  const { data, error } = await requireSupabase().rpc('save_template', { p_template_id: templateId, p_expected_version: expectedVersion, p_draft: draft });
  if (error) throw rpcError(error);
  return { revisionId: templateId, revisionNumber: 0, lockVersion: (data as { lockVersion: number }).lockVersion };
}

/** The editor's store for a template: edited in place, never published (decision 0104). */
export const templateStore: DraftStore = { fetch: fetchTemplateDraft, save: saveTemplateDraft };

/** A template made from a program's document, with fresh ids and no dates. Returns its id. */
export function useCreateTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ draft, title }: { draft: ProgramDraft; title: string }) => {
      const { data, error } = await requireSupabase().rpc('create_template', { p_title: title, p_draft: copyProgramDraft(draft) });
      if (error) throw rpcError(error);
      return data as string;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['templates'] }),
  });
}

export function useArchiveTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ templateId, archive }: { templateId: string; archive: boolean }) => {
      const { error } = await requireSupabase().rpc('archive_template', { p_template_id: templateId, p_archive: archive });
      if (error) throw rpcError(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['templates'] }),
  });
}

/** A new draft program on the client's enrollment, holding a copy of the template (decision 0104). */
export function useStartFromTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ templateId, enrollmentId }: { templateId: string; enrollmentId: string }) => {
      const snapshot = await fetchTemplateDraft(templateId);
      const { data, error } = await requireSupabase().rpc('create_program_with_draft', { p_enrollment_id: enrollmentId, p_draft: copyProgramDraft(snapshot.draft!) });
      if (error) throw rpcError(error);
      return data as string;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['programs'] }),
  });
}
