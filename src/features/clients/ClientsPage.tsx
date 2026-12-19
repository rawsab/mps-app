import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useViewer } from '@/app/auth';
import { ComboboxField } from '@/components/ComboboxField';
import { PlusIcon } from '@/components/icons';
import { Checkbox } from '@/components/controls';
import { Alert, Breadcrumb, Button, EmptyState, PageHeader, Panel, TextAreaField, TextField } from '@/components/ui';
import type { ServiceKind } from '@/domain/programs/contract';
import { SERVICE_LABELS, SERVICES } from '@/lib/services';
import { deviceTimeZone, timeZoneOptions } from '@/lib/timeZones';
import { friendlyError, NewClientInput, useClients, useCreateClient } from './api';
import { DailyDigest } from './DailyDigest';
import { ClientsOverview, ClientsOverviewSkeleton } from './ClientsOverview';
import { ClientsTable, useClientTableState } from './ClientsTable';
import { clientOverview, clientSummary } from './clientTable';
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
  // Coaches add and invite their own clients too (decision 0111).
  const isStaff = !!viewer.data?.staffRole;
  const table = useClientTableState();
  const summary = useMemo(() => clients.data?.length ? clientSummary(clientOverview(clients.data)) : null, [clients.data]);

  useEffect(() => {
    // Build the time zone list while idle so opening the form doesn't drop animation frames.
    if (!isStaff) return;
    // Safari has no requestIdleCallback.
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(timeZoneOptions, 200);
      return () => clearTimeout(timer);
    }
    const handle = requestIdleCallback(() => timeZoneOptions());
    return () => cancelIdleCallback(handle);
  }, [isStaff]);

  useEffect(() => {
    // Return focus to the button that opened the form.
    if (wasCreating.current && !creating) newButton.current?.focus();
    wasCreating.current = creating;
  }, [creating]);

  /** The Services card shows every client in a service, so it clears the other filters to match its count. */
  function showService(service: ServiceKind) {
    table.update({ query: '', statuses: [], services: [service] });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('client-roster')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function openForm() {
    setFormMounted(true);
    setCreating(true);
  }

  return (
    <div className="@container">
      <Breadcrumb current="Clients" />
      <PageHeader
        title="Clients"
        subtitle={summary ? summary.map((part, index) => (
          <Fragment key={part}>{index ? <><span aria-hidden className="mx-2.5">·</span><span className="sr-only">, </span></> : null}{part}</Fragment>
        )) : 'Manage client access, services, and invitations.'}
        spacing="roomy"
        actions={
          isStaff && !creating ? (
            <Button ref={newButton} size="compact" onClick={openForm}>
              <PlusIcon /> New client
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
          Create a client record to start building or importing their program. Invitations can come later.
        </EmptyState>
      ) : null}
      {clients.data && clients.data.length > 0 ? (
        <>
          <DailyDigest />
          <ClientsOverview rows={clients.data} canInvite={isStaff} onService={showService} />
          <ClientsTable rows={clients.data} isAdmin={isAdmin} table={table} />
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
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton shape="round" className="h-[2.125rem] w-48 pointer-coarse:h-12" />
          <Skeleton shape="round" className="h-[2.125rem] flex-1 basis-48 pointer-coarse:h-11" />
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
  const [invite, setInvite] = useState(true);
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
    create.mutate({ ...parsed.data, invite }, { onSuccess: onDone });
  }

  return (
    <Panel className="mb-6">
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        <h2 className="text-lg font-semibold">New client</h2>
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-y-2">
          <TextField label="Full name" name="full_name" autoComplete="off" error={errors.full_name} />
          <TextField label="Email" name="email" type="email" autoComplete="off" error={errors.email} hint="Used for the invitation and sign-in." />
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
              <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-card border border-transparent bg-surface-raised px-3 text-sm has-[:checked]:border-gold">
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
        <Checkbox label="Send the invitation email now" checked={invite} onChange={(e) => setInvite(e.target.checked)} />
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
    </Panel>
  );
}
