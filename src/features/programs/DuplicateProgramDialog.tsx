import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ComboboxField } from '@/components/ComboboxField';
import { Dialog, DialogBody } from '@/components/Dialog';
import { Alert, Button } from '@/components/ui';
import type { ServiceKind } from '@/domain/programs/contract';
import { useClients } from '@/features/clients/api';
import { programErrorMessage, useCopyProgramToClient, useDuplicateProgram } from './api';

const THIS_CLIENT = '';

/**
 * Duplicates a training program into a new draft and opens it (decision 0061). A live, published
 * program can be replaced: it is archived and the copy becomes current, the coach's routine for
 * personal training. Otherwise the original stays as it is. The copy can instead go to another
 * client with the same service (decision 0080).
 */
export function DuplicateProgramDialog({ clientId, programId, service, title, canReplace, onClose }: {
  clientId: string; programId: string; service: ServiceKind; title: string;
  /** Published and not archived, so it can be archived for the copy. */
  canReplace: boolean;
  onClose: () => void;
}) {
  const duplicate = useDuplicateProgram();
  const copy = useCopyProgramToClient();
  const clients = useClients();
  const navigate = useNavigate();
  const [target, setTarget] = useState(THIS_CLIENT);
  // Other clients the coach works with who have this service and it hasn't ended.
  const others = useMemo(() => (clients.data ?? []).flatMap((client) => {
    const enrollment = client.service_enrollments.find((e) => e.service === service && e.status !== 'ended' && !e.archived_at);
    return client.id !== clientId && enrollment ? [{ client, enrollmentId: enrollment.id }] : [];
  }), [clients.data, clientId, service]);
  const thisName = clients.data?.find((client) => client.id === clientId)?.full_name;
  const other = others.find(({ client }) => client.id === target) ?? null;
  const pending = duplicate.isPending || copy.isPending;
  const run = (replace: boolean) => duplicate.mutate({ programId, replace }, {
    onSuccess: (id) => { onClose(); navigate(`/coach/clients/${clientId}/programs/${id}`); },
  });
  const copyToOther = () => other && copy.mutate({ programId, enrollmentId: other.enrollmentId }, {
    onSuccess: (id) => { onClose(); navigate(`/coach/clients/${other.client.id}/programs/${id}`); },
  });
  const busy = duplicate.isPending ? duplicate.variables?.replace : undefined;
  const options = [
    { value: THIS_CLIENT, label: thisName ? `${thisName} (this client)` : 'This client' },
    ...others.map(({ client }) => ({ value: client.id, label: client.full_name, detail: client.status === 'active' ? undefined : client.status[0]!.toUpperCase() + client.status.slice(1) })),
  ];

  return (
    <Dialog title="Duplicate program?" onClose={onClose}
      description={other
        ? `Makes a draft copy of “${title}” for ${other.client.full_name}, with the same weeks, days, exercises and notes, then opens it. This program stays as it is. ${other.client.full_name} sees the copy once you publish it.`
        : `Makes a draft copy of “${title}” with the same weeks, days, exercises and notes, then opens it. The client sees the copy once you publish it.`}
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        {other ? <Button busy={copy.isPending} disabled={pending} onClick={copyToOther}>Copy for {other.client.full_name}</Button>
          : canReplace ? <>
            <Button variant="secondary" busy={busy === false} disabled={pending} onClick={() => run(false)}>Keep both</Button>
            <Button busy={busy === true} disabled={pending} onClick={() => run(true)}>Archive this one, use the copy</Button>
          </> : <Button busy={duplicate.isPending} disabled={pending} onClick={() => run(false)}>Duplicate</Button>}
      </>}>
      <DialogBody className="grid gap-3 text-sm">
        {others.length ? <ComboboxField label="Copy for" name="copy-for" options={options} defaultValue={THIS_CLIENT} onValueChange={setTarget}
          hint="Clients you work with who have this service." /> : null}
        {canReplace && !other ? <>
          <p><span className="font-medium">Archive this one, use the copy:</span> when you first publish the copy, this program is archived and the copy becomes the current program. Until then the client keeps this one. They can still open it later under Archived programs.</p>
          <p><span className="font-medium">Keep both:</span> this program stays as it is, and the copy is added beside it.</p>
        </> : null}
        <Alert visible={!!duplicate.error} title="Program not duplicated">{programErrorMessage(duplicate.error)}</Alert>
        <Alert visible={!!copy.error} title="Program not copied">{programErrorMessage(copy.error)}</Alert>
      </DialogBody>
    </Dialog>
  );
}
