import { useNavigate } from 'react-router';
import { Dialog, DialogBody } from '@/components/Dialog';
import { Alert, Badge, Button, TextLink } from '@/components/ui';
import type { EnrollmentRow } from '@/features/clients/api';
import { programErrorMessage } from '@/features/programs/api';
import { SERVICE_SHORT_LABELS } from '@/lib/services';
import { useStartFromTemplate, useTemplates } from './api';

/** Starts a draft program for this client from a template, on the matching live service (decision 0104). */
export function StartFromTemplateDialog({ clientId, enrollments, onClose }: { clientId: string; enrollments: EnrollmentRow[]; onClose: () => void }) {
  const templates = useTemplates();
  const start = useStartFromTemplate();
  const navigate = useNavigate();
  const live = new Map(enrollments.filter((e) => e.status !== 'ended' && !e.archived_at).map((e) => [e.service, e.id]));
  const options = (templates.data ?? []).filter((t) => !t.archived_at && live.has(t.service));
  return (
    <Dialog title="Start from a template" onClose={onClose} description="Makes a draft copy for this client and opens it. The template stays as it is, and the client sees nothing until you publish."
      footer={<Button variant="secondary" onClick={onClose} disabled={start.isPending}>Cancel</Button>}>
      <DialogBody className="grid gap-2">
        <Alert visible={!!templates.error || !!start.error} title="Could not start the program">{programErrorMessage(templates.error ?? start.error)}</Alert>
        {templates.isPending ? <p className="text-sm text-muted">Loading templates…</p> : null}
        {templates.data && options.length === 0 ? <p className="text-sm text-muted">No templates for this client’s services yet. Save a program as a template from its editor, or see <TextLink to="/coach/templates">Templates</TextLink>.</p> : null}
        <ul className="divide-y divide-line">
          {options.map((t) => (
            <li key={t.id}>
              <button type="button" disabled={start.isPending} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-full px-4 py-2 text-left hover:bg-surface-raised disabled:opacity-60"
                onClick={() => start.mutate({ templateId: t.id, enrollmentId: live.get(t.service)! }, { onSuccess: (id) => { onClose(); navigate(`/coach/clients/${clientId}/programs/${id}`); } })}>
                <span className="min-w-0 truncate font-medium">{t.title}</span><Badge>{SERVICE_SHORT_LABELS[t.service]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      </DialogBody>
    </Dialog>
  );
}
