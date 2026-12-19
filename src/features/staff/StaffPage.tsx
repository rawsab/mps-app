import { useState, type FormEvent } from 'react';
import { useViewer } from '@/app/auth';
import { ActionItem, ActionsMenu } from '@/components/ActionsMenu';
import { ArchiveIcon } from '@/components/icons';
import { ConfirmDialog, DialogBody } from '@/components/Dialog';
import { LoadingRegion, SkeletonRows } from '@/components/Skeleton';
import { Alert, Badge, Breadcrumb, Button, EmptyState, PageHeader, Panel, SectionHeading, SelectField, TextField, type BadgeTone } from '@/components/ui';
import { friendlyError } from '@/features/clients/api';
import { formatDate } from '@/lib/format';
import { staffState, useManageStaff, useSendStaffReset, useStaff, type StaffMember, type StaffRole, type StaffState } from './api';

const STATE_LABEL: Record<StaffState, string> = { active: 'Active', invited: 'Invited', expired: 'Invite expired', deactivated: 'Deactivated' };
const STATE_TONE: Record<StaffState, BadgeTone> = { active: 'gold-tint', invited: 'neutral', expired: 'danger', deactivated: 'quiet' };
const ROLE_LABEL: Record<StaffRole, string> = { admin: 'Admin', coach: 'Coach' };

type Dialog = { kind: 'role' | 'deactivate' | 'reactivate' | 'reset' | 'resend'; member: StaffMember } | null;

export function StaffPage() {
  const viewer = useViewer();
  const staff = useStaff();
  const [dialog, setDialog] = useState<Dialog>(null);
  const deactivated = staff.data?.filter((m) => staffState(m) === 'deactivated') ?? [];
  const current = staff.data?.filter((m) => staffState(m) !== 'deactivated') ?? [];

  function renderList(members: StaffMember[]) {
    return (
      <Panel>
        <ul className="divide-y divide-line">
          {members.map((member) => {
            const state = staffState(member);
            const self = member.id === viewer.data?.userId;
            return (
              <li key={member.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="truncate">{member.name}</span>
                    {self ? <span className="text-sm font-normal text-muted">(you)</span> : null}
                  </p>
                  <p className="truncate text-sm text-muted">{member.email}</p>
                  <p className="text-xs text-muted">
                    {member.signed_in && member.last_sign_in_at ? `Last signed in ${formatDate(member.last_sign_in_at)}` : 'Has not signed in'}
                    {' · '}
                    {member.client_count === 1 ? '1 client' : `${member.client_count} clients`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">{ROLE_LABEL[member.role]}</Badge>
                  <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
                  <ActionsMenu label={`Options for ${member.name}`}>
                    {state === 'invited' || state === 'expired' ? <ActionItem onClick={() => setDialog({ kind: 'resend', member })}>Resend invitation</ActionItem> : null}
                    {state === 'active' ? <ActionItem onClick={() => setDialog({ kind: 'reset', member })}>Send password reset</ActionItem> : null}
                    {state !== 'deactivated' ? <ActionItem onClick={() => setDialog({ kind: 'role', member })}>Change role</ActionItem> : null}
                    {state === 'deactivated' ? <ActionItem onClick={() => setDialog({ kind: 'reactivate', member })}>Reactivate</ActionItem> : null}
                    {state !== 'deactivated' && !self ? <ActionItem danger onClick={() => setDialog({ kind: 'deactivate', member })}>Deactivate</ActionItem> : null}
                  </ActionsMenu>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
    );
  }

  return (
    <div className="@container">
      <Breadcrumb current="Staff" />
      <PageHeader title="Staff" subtitle="Add coaches and admins, and manage their access." spacing="roomy" />
      <AddStaffForm />
      <Alert visible={!!staff.error} title="Could not load staff">{friendlyError(staff.error)}</Alert>
      {staff.isPending ? (
        <LoadingRegion label="Loading staff"><SkeletonRows count={3} divided /></LoadingRegion>
      ) : null}
      {staff.data?.length === 0 ? <EmptyState title="No staff yet">Add a coach above.</EmptyState> : null}
      {current.length ? renderList(current) : null}
      {deactivated.length ? (
        <>
          <SectionHeading icon={<ArchiveIcon />} className="mb-3 mt-8">Deactivated</SectionHeading>
          {renderList(deactivated)}
        </>
      ) : null}
      {dialog ? <StaffDialog dialog={dialog} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function AddStaffForm() {
  const manage = useManageStaff();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim().toLowerCase();
    const next: Record<string, string> = {};
    if (!name) next.name = 'Enter their name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = 'Enter a valid email address';
    setErrors(next);
    setDone(null);
    if (Object.keys(next).length) return;
    manage.mutate({ action: 'invite', name, email, role: data.get('role') === 'admin' ? 'admin' : 'coach' }, {
      onSuccess: () => {
        form.reset();
        setDone(`Invitation sent to ${email}.`);
      },
    });
  }

  return (
    <Panel className="mb-6">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <h2 className="text-lg font-semibold">Add staff</h2>
        <div className="grid gap-4 sm:grid-cols-3 sm:gap-y-2">
          <TextField label="Full name" name="name" autoComplete="off" error={errors.name} />
          <TextField label="Email" name="email" type="email" autoComplete="off" error={errors.email} hint="They get an email to set a password." />
          <SelectField label="Role" name="role" defaultValue="coach" hint="Coaches see only their own clients. Admins see everything.">
            <option value="coach">Coach</option>
            <option value="admin">Admin</option>
          </SelectField>
        </div>
        <Alert visible={!!manage.error} title="Invitation not sent">{friendlyError(manage.error)}</Alert>
        <Alert visible={!!done} tone="success">{done}</Alert>
        <div><Button type="submit" busy={manage.isPending}>Send invitation</Button></div>
      </form>
    </Panel>
  );
}

function StaffDialog({ dialog, onClose }: { dialog: NonNullable<Dialog>; onClose: () => void }) {
  const manage = useManageStaff();
  const reset = useSendStaffReset();
  const { kind, member } = dialog;
  const [role, setRole] = useState<StaffRole>(member.role === 'admin' ? 'coach' : 'admin');
  const run = kind === 'reset' ? reset : manage;
  const submit = () => {
    const done = { onSuccess: onClose };
    if (kind === 'reset') reset.mutate(member.id, done);
    else if (kind === 'role') manage.mutate({ action: 'set_role', staffId: member.id, role }, done);
    else if (kind === 'resend') manage.mutate({ action: 'resend', staffId: member.id }, done);
    else manage.mutate({ action: kind, staffId: member.id }, done);
  };
  const copy = {
    role: { title: `Change ${member.name}’s role?`, description: 'Coaches see only their own clients. Admins see all clients and manage staff.', confirm: 'Change role' },
    deactivate: { title: `Deactivate ${member.name}?`, description: 'They are signed out and lose access to all data at once. Their clients stay with them until you transfer them.', confirm: 'Deactivate' },
    reactivate: { title: `Reactivate ${member.name}?`, description: 'They can sign in again with their existing password.', confirm: 'Reactivate' },
    reset: { title: `Send ${member.name} a password reset?`, description: `An email goes to ${member.email}.`, confirm: 'Send reset email' },
    resend: { title: `Resend the invitation to ${member.name}?`, description: `A new email goes to ${member.email}. The old link stops working.`, confirm: 'Send invitation' },
  }[kind];
  return (
    <ConfirmDialog
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirm}
      tone={kind === 'deactivate' ? 'danger' : 'primary'}
      pending={run.isPending}
      onConfirm={submit}
      onClose={onClose}
    >
      <DialogBody className="grid gap-3">
        {kind === 'role' ? (
          <SelectField label="New role" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            <option value="coach">Coach</option>
            <option value="admin">Admin</option>
          </SelectField>
        ) : null}
        <Alert visible={!!run.error} title="Not done">{friendlyError(run.error)}</Alert>
      </DialogBody>
    </ConfirmDialog>
  );
}
