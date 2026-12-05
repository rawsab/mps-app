import type { Crumb } from '@/components/ui';

/** "Clients / Maya Chen" for a page under one client (decision 0089). */
export function clientCrumbs(clientId: string, clientName: string | undefined): Crumb[] {
  return [{ label: 'Clients', to: '/coach/clients' }, { label: clientName ?? 'Client', to: `/coach/clients/${clientId}` }];
}
