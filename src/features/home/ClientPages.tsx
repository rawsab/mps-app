import { useViewer } from '@/app/auth';
import { EmptyState, PageHeader, Panel } from '@/components/ui';
import { HomeBalanceCard } from '@/features/billing/ClientBillingScreens';
import { todayIn } from '@/features/scheduling/time';
import { useNow } from './api';
import { ClientTodos } from './ClientTodos';
import { ProgressGlance } from './ProgressGlance';
import { ServiceLinks } from './ServiceLinks';
import { UpcomingMeeting } from './UpcomingMeeting';

/**
 * Client Home (FR-03, decision 0042): the next meeting beside the client's services, then today's
 * to-dos and a short look at progress. Each section loads on its own, so one failure never blanks Home.
 */
export function ClientHomePage() {
  const viewer = useViewer();
  const v = viewer.data!;
  const now = useNow();
  const firstName = (v.displayName || v.client?.fullName || '').split(' ')[0];
  const today = todayIn(v.timezone);
  const nutrition = v.services.includes('nutrition');
  const mesocycle = v.services.includes('mesocycle');

  return (
    <div className="grid gap-5">
      <PageHeader
        title={firstName ? `Hi, ${firstName}` : 'Welcome'}
        subtitle={new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: v.timezone }).format(new Date(now))}
      />
      {v.client && (nutrition || mesocycle) ? <Panel><ClientTodos clientId={v.client.id} nutrition={nutrition} mesocycle={mesocycle} today={today} /></Panel> : null}
      {v.client ? <HomeBalanceCard clientId={v.client.id} /> : null}
      <div className="grid gap-5 md:grid-cols-2">
        <Panel><UpcomingMeeting timeZone={v.timezone} now={now} /></Panel>
        <Panel><ServiceLinks services={v.services} /></Panel>
      </div>
      {v.client && (nutrition || mesocycle) ? <Panel><ProgressGlance clientId={v.client.id} nutrition={nutrition} mesocycle={mesocycle} today={today} /></Panel> : null}
    </div>
  );
}

export function ClientSectionPage({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <EmptyState title="Not available yet">{body}</EmptyState>
    </div>
  );
}

export function CoachPlaceholderPage({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <EmptyState title="Planned for a later milestone">{body}</EmptyState>
    </div>
  );
}
