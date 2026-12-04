import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useViewer } from '@/app/auth';
import { ComboboxField } from '@/components/ComboboxField';
import { CirclePlusIcon } from '@/components/icons';
import { Alert, Button, Card, EmptyState, PageHeader, TextAreaField, TextField } from '@/components/ui';
import type { ServiceKind } from '@/domain/programs/contract';
import { SERVICE_LABELS, SERVICES } from '@/lib/services';
import { deviceTimeZone, timeZoneOptions } from '@/lib/timeZones';
import { friendlyError, NewClientInput, useClients, useCreateClient } from './api';
import { ClientsOverview, ClientsOverviewSkeleton } from './ClientsOverview';
import { ClientsTable } from './ClientsTable';
import { LoadingRegion, Skeleton, SkeletonText, SkeletonRows } from '@/components/Skeleton';

export function ClientsPage() {
  const viewer = useViewer();
  const clients = useClients();
  const [creating, setCreating] = useState(false);
  // The form stays mounted while it animates closed.
  const [formMounted, setFormMounted] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const wasCreating = useRef(false);
  const isAdmin = viewer.data?.staffRole === 'admin';

  useEffect(() => {
    // Build the time zone list while idle so opening the form doesn't drop animation frames.
    if (!isAdmin) return;
    const handle = requestIdleCallback(() => timeZoneOptions());
    return () => cancelIdleCallback(handle);
  }, [isAdmin]);

  useEffect(() => {
    // Return focus to the button that opened the form.
    if (wasCreating.current && !creating) newButton.current?.focus();
    wasCreating.current = creating;
  }, [creating]);

  function openForm() {
    setFormMounted(true);
    setCreating(true);
  }

  return (
    <div className="@container">
      <ol role="list" aria-label="Breadcrumb" className="mb-4 inline-flex items-center gap-2.5 rounded-full bg-surface px-3.5 py-2 text-xs">
        <li className="text-muted">Coach workspace</li>
        <li className="flex items-center gap-2.5">
          <span aria-hidden className="text-muted">/</span>
          <span aria-current="page" className="font-medium text-text">Clients</span>
        </li>
      </ol>
      <PageHeader
        title="Clients"
        subtitle="Manage client access, services, and invitations."
        spacing="roomy"
        actions={
          isAdmin && !creating ? (
            <Button ref={newButton} onClick={openForm}>
              <CirclePlusIcon /> New client
            </Button>
          ) : null
        }
      />
      <div
        className="reveal"
        data-open={creating || undefined}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && !creating) setFormMounted(false);
        }}
      >
        <div className="min-h-0 overflow-hidden has-[[aria-expanded=true]]:overflow-visible">
          {formMounted ? (
            <div className="reveal-content">
              <NewClientForm onDone={() => setCreating(false)} />
            </div>
          ) : null}
        </div>
      </div>
      {clients.isPending ? <ClientsSkeleton /> : null}
      <Alert visible={!!clients.error} title="Could not load clients">{friendlyError(clients.error)}</Alert>
      {clients.data && clients.data.length === 0 ? (
        <EmptyState title="No clients yet">
          {isAdmin
            ? 'Create a client record to start building or importing their program. Invitations can come later.'
            : 'No clients have been assigned to you.'}
        </EmptyState>
      ) : null}
      {clients.data && clients.data.length > 0 ? (
        <>
          {/* Hidden while the New client form is open; inert so its controls can't take focus. */}
          <div
            className="collapsible"
            data-collapsed={creating || undefined}
            inert={creating}
          >
            <div className="min-h-0 min-w-0 overflow-hidden">
              <ClientsOverview rows={clients.data} canInvite={isAdmin} timeZone={viewer.data?.timezone ?? 'UTC'} />
            </div>
          </div>
          <ClientsTable rows={clients.data} isAdmin={isAdmin} />
        </>
      ) : null}
    </div>
  );
}

/** The dashboard and table in their usual places while clients load. */
function ClientsSkeleton() {
  return (
    <LoadingRegion label="Loading clients">
      <ClientsOverviewSkeleton />
      <div className="grid gap-3">
        <SkeletonText size="base" width="w-32" />
        <div className="flex flex-wrap items-end gap-2">
          <Skeleton shape="round" className="h-[2.125rem] w-48 pointer-coarse:h-12" />
          <Skeleton shape="round" className="h-[2.125rem] max-w-xs flex-1 basis-48 pointer-coarse:h-11" />
          <Skeleton shape="round" className="h-[2.125rem] w-20 pointer-coarse:h-11" />
          <Skeleton shape="round" className="h-[2.125rem] w-24 pointer-coarse:h-11" />
        </div>
        <div className="rounded-card bg-surface px-2">
          <SkeletonRows count={6} leading="avatar" divided />
        </div>
      </div>
    </LoadingRegion>
  );
}

function NewClientForm({ onDone }: { onDone: () => void }) {
  const create = useCreateClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [services, setServices] = useState<ServiceKind[]>([]);
  const defaultTz = deviceTimeZone();
  const timeZones = timeZoneOptions();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // Not autoFocus: focusing inside the still-collapsed reveal would scroll it and make it jump.
    formRef.current?.querySelector<HTMLInputElement>('input[name=full_name]')?.focus({ preventScroll: true });
  }, []);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = NewClientInput.safeParse({
      full_name: form.get('full_name'),
      email: form.get('email'),
      timezone: form.get('timezone'),
      services,
      notes: form.get('notes') ?? '',
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    create.mutate(parsed.data, { onSuccess: onDone });
  }

  return (
    <Card className="mb-6">
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        <h2 className="text-lg font-semibold">New client</h2>
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-y-2">
          <TextField label="Full name" name="full_name" autoComplete="off" error={errors.full_name} />
          <TextField label="Email" name="email" type="email" autoComplete="off" error={errors.email} hint="Used for the invitation. No email is sent yet." />
          <ComboboxField
            label="Time zone"
            name="timezone"
            options={timeZones}
            defaultValue={defaultTz}
            error={errors.timezone}
            hint="Activity dates use the client's time zone."
          />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Services</legend>
          <div className="flex flex-wrap gap-2">
            {SERVICES.map((s) => (
              <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-card border border-line px-3 text-sm has-[:checked]:border-gold">
                <input
                  type="checkbox"
                  className="size-4 accent-gold"
                  checked={services.includes(s)}
                  onChange={(e) => setServices((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))}
                />
                {SERVICE_LABELS[s]}
              </label>
            ))}
          </div>
          {errors.services ? <p className="mt-1 text-sm text-danger">{errors.services}</p> : null}
        </fieldset>
        <TextAreaField
          label="Notes (optional)"
          name="notes"
          rows={3}
          maxLength={5000}
          placeholder="Discounts, injuries or accessibility needs, scheduling preferences…"
          error={errors.notes}
          hint="Private to staff. The client never sees these."
        />
        <Alert visible={!!create.error} title="Client not created">{friendlyError(create.error)}</Alert>
        <div className="flex gap-2">
          <Button type="submit" busy={create.isPending}>
            Create client
          </Button>
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
