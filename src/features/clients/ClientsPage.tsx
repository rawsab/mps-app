import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useViewer } from '@/app/auth';
import { ComboboxField } from '@/components/ComboboxField';
import { PlusIcon } from '@/components/icons';
import { Alert, Button, Card, EmptyState, PageHeader, Panel, TextAreaField, TextField } from '@/components/ui';
import type { ServiceKind } from '@/domain/programs/contract';
import { SERVICE_LABELS, SERVICES } from '@/lib/services';
import { deviceTimeZone, timeZoneOptions } from '@/lib/timeZones';
import { friendlyError, NewClientInput, useClients, useCreateClient } from './api';
import { ClientsActivityAndMeetings, ClientsOverview, ClientsServiceRequests } from './ClientsOverview';
import { ClientsTable } from './ClientsTable';
import { LoadingRegion, Skeleton, SkeletonText, SkeletonRows } from '@/components/Skeleton';
import { MeetingRowsSkeleton } from '@/features/scheduling/MeetingSkeletons';

export function ClientsPage() {
  const viewer = useViewer();
  const clients = useClients();
  const [creating, setCreating] = useState(false);
  // The form stays mounted while it animates closed.
  const [formMounted, setFormMounted] = useState(false);
  // The dashboard clips its overflow only while collapsing or expanding, so chart tooltips aren't cut off.
  const [dashboardSettled, setDashboardSettled] = useState(true);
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
    setDashboardSettled(false);
  }

  return (
    <div className="@container">
      <PageHeader
        title="Clients"
        count={clients.data ? { value: clients.data.length, label: clients.data.length === 1 ? 'client record' : 'client records' } : undefined}
        actions={
          isAdmin && !creating ? (
            <Button ref={newButton} onClick={openForm}>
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
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows' && !creating) setDashboardSettled(true);
            }}
          >
            <div className={`min-h-0 min-w-0 ${dashboardSettled ? '' : 'overflow-hidden'}`}>
              <ClientsOverview rows={clients.data} canInvite={isAdmin} />
              <ClientsServiceRequests />
            </div>
          </div>
          <ClientsTable rows={clients.data} isAdmin={isAdmin} showPreviewLinks={!creating} />
          <div hidden={creating} inert={creating}><ClientsActivityAndMeetings /></div>
        </>
      ) : null}
    </div>
  );
}

/** The dashboard and table in their usual places while clients load. */
function ClientsSkeleton() {
  return (
    <LoadingRegion label="Loading clients">
      <div className="mb-5 grid gap-3 @sm:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] @4xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,4fr)]">
        {['w-14', 'w-12', 'w-16'].map((width, i) => (
          <Panel key={width} padding="sm" tone={i === 0 ? 'featured' : 'default'} className={i === 2 ? '@sm:col-span-2 @4xl:col-span-1' : undefined}>
            <SkeletonText size="xs" width={width} className="mb-2" />
            <Skeleton className="h-20" />
          </Panel>
        ))}
      </div>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <SkeletonText size="xs" width="w-12" className="mb-1" />
            <Skeleton className="h-11" />
          </div>
          <Skeleton className="h-11 w-28" />
          <Skeleton className="h-11 w-28" />
        </div>
        <SkeletonText size="xs" width="w-16" />
        <div className="rounded-card border border-line">
          <SkeletonRows count={6} leading="avatar" divided />
        </div>
      </div>
      <div className="mt-6 grid min-w-0 gap-4 md:grid-cols-2">
        <Panel>
          <SkeletonText size="xs" width="w-16" className="mb-2" />
          <SkeletonRows count={3} leading="avatar" divided />
        </Panel>
        <Panel>
          <SkeletonText size="xs" width="w-24" className="mb-2" />
          <MeetingRowsSkeleton count={3} dayColumn={false} />
        </Panel>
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
