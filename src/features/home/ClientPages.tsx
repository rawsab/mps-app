import { useViewer } from '@/app/auth';
import { EmptyState, PageHeader, Panel } from '@/components/ui';
import { greeting } from '@/domain/clientHome';
import { zonedDateTime } from '@/domain/scheduling/pattern';
import { HomeBalanceCard } from '@/features/billing/ClientBillingScreens';
import { todayIn } from '@/features/scheduling/time';
import { useNow } from './api';
import { ClientTodos } from './ClientTodos';
import { CaloriesCard, CoachNote, ThisWeek, TrainingCard, WeightCard } from './HomeWidgets';
import { ServiceLinks } from './ServiceLinks';
import { UpcomingMeeting } from './UpcomingMeeting';

/**
 * Client Home (FR-03, decisions 0042 and 0074): today's to-dos, this week at a glance, the next meeting,
 * billing, stat cards for training, calories and weight, the coach's latest shared note, then the
 * client's services. Each section loads on its own, so one failure never blanks Home.
 */
export function ClientHomePage() {
  const viewer = useViewer();
  const v = viewer.data!;
  const now = useNow();
  const firstName = (v.displayName || v.client?.fullName || '').split(' ')[0];
  const today = todayIn(v.timezone);
  const hello = greeting(zonedDateTime(new Date(now), v.timezone).time);
  const nutrition = v.services.includes('nutrition');
  const mesocycle = v.services.includes('mesocycle');
  const hasTodos = nutrition || mesocycle;

  return (
    <div className="grid gap-5">
      <PageHeader
        title={firstName ? `${hello}, ${firstName}` : hello}
        subtitle={new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: v.timezone }).format(new Date(now))}
      />
      {v.client ? (
        <div className={`grid gap-5 ${hasTodos ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}`}>
          {hasTodos ? <Panel><ClientTodos clientId={v.client.id} nutrition={nutrition} mesocycle={mesocycle} today={today} /></Panel> : null}
          <Panel tone="featured"><ThisWeek clientId={v.client.id} nutrition={nutrition} mesocycle={mesocycle} today={today} timeZone={v.timezone} /></Panel>
        </div>
      ) : null}
      <Panel><UpcomingMeeting timeZone={v.timezone} now={now} dateTile /></Panel>
      {v.client ? <HomeBalanceCard clientId={v.client.id} /> : null}
      {v.client && (nutrition || mesocycle) ? (
        <div className={`grid gap-5 ${nutrition ? 'sm:grid-cols-2' : ''} ${mesocycle && nutrition ? 'lg:grid-cols-3' : ''}`}>
          {mesocycle ? <TrainingCard today={today} /> : null}
          {nutrition ? <CaloriesCard clientId={v.client.id} today={today} /> : null}
          {nutrition ? <WeightCard clientId={v.client.id} today={today} /> : null}
        </div>
      ) : null}
      {v.client ? <CoachNote clientId={v.client.id} timeZone={v.timezone} /> : null}
      <Panel><ServiceLinks services={v.services} /></Panel>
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
