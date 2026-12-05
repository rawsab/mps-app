import { useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useViewer } from '@/app/auth';
import { CheckIcon, MesocycleIcon, NutritionIcon, ProgressIcon, TrainingIcon } from '@/components/icons';
import { Tabs } from '@/components/controls';
import { Alert, Breadcrumb, EmptyState, PageHeader, Panel } from '@/components/ui';
import { LoadingRegion, Skeleton } from '@/components/Skeleton';
import { StatCard } from '@/components/widgets';
import { isPtSession, ptStats } from '@/domain/scheduling/ptStats';
import { useCurrentMesocycle, useNow } from '@/features/home/api';
import { SessionsPerWeek } from '@/features/personalTraining/PersonalTrainingPage';
import { NutritionProgressSection } from '@/features/nutrition/NutritionPages';
import { schedulingError, useAllPastMeetings } from '@/features/scheduling/api';
import { todayIn } from '@/features/scheduling/time';
import { trainingErrorMessage } from '@/features/training/api';
import { MuscleSets, ProgramWeeks, RecentWorkouts, WeekFigures } from '@/features/training/MesocyclePage';
import { clientSections } from '@/lib/services';

// The client's Progress page: small widgets for each service they have, stacked, then the nutrition charts.

function MesocycleProgress({ today }: { today: string }) {
  const meso = useCurrentMesocycle(true);
  if (meso.isPending) return <LoadingRegion label="Loading mesocycle progress" className="grid gap-5 sm:grid-cols-2"><Skeleton className="h-28" /><Skeleton className="h-28" /></LoadingRegion>;
  if (meso.error) return <Alert title="Could not load your mesocycle">{trainingErrorMessage(meso.error)}</Alert>;
  if (!meso.id || !meso.program || !meso.sessions) return null;
  const { id, program, sessions } = meso;
  return <>
    <WeekFigures program={program} sessions={sessions} today={today} show={['week', 'sets']} />
    <Panel><ProgramWeeks programId={id} program={program} sessions={sessions} today={today} /></Panel>
    <div className="grid gap-5 md:grid-cols-2">
      <Panel><MuscleSets program={program} sessions={sessions} today={today} /></Panel>
      <Panel><RecentWorkouts programId={id} program={program} sessions={sessions} /></Panel>
    </div>
  </>;
}

function PersonalTrainingProgress({ timeZone }: { timeZone: string }) {
  const viewer = useViewer().data!;
  const now = useNow();
  const past = useAllPastMeetings(viewer.client?.id);
  const stats = useMemo(() => (past.data ? ptStats(past.data.filter(isPtSession), new Date(now), timeZone) : null), [past.data, now, timeZone]);
  if (past.isPending) return <LoadingRegion label="Loading personal training progress" className="grid gap-5 sm:grid-cols-2"><Skeleton className="h-28" /><Skeleton className="h-28" /></LoadingRegion>;
  if (past.error) return <Alert title="Could not load your sessions">{schedulingError(past.error)}</Alert>;
  if (!stats) return null;
  return <>
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard id="progress-pt-sessions" size="sm" big aside icon={<TrainingIcon />} title="Sessions completed" value={stats.completed.toLocaleString()}
          caption={`${stats.thisMonth.toLocaleString()} this month`} />
        <StatCard id="progress-pt-streak" size="sm" big aside icon={<ProgressIcon />} title="Weekly streak" value={stats.streak} unit={stats.streak === 1 ? 'week' : 'weeks'}
          caption="in a row with a session" />
        <StatCard id="progress-pt-attendance" size="sm" big aside icon={<CheckIcon />} title="Attendance" value={stats.attendanceRate === null ? null : Math.round(stats.attendanceRate * 100)}
          unit={stats.attendanceRate === null ? undefined : '%'} caption="of sessions attended" />
      </div>
      <Panel><SessionsPerWeek stats={stats} /></Panel>
  </>;
}

type Service = 'mesocycle' | 'personal-training' | 'nutrition';

export function ProgressPage() {
  const viewer = useViewer().data!;
  const sections = clientSections(viewer.services);
  const today = todayIn(viewer.timezone);
  const [params, setParams] = useSearchParams();
  const tabs: { value: Service; label: string; icon: ReactNode }[] = [
    ...(sections.mesocycle ? [{ value: 'mesocycle' as const, label: 'Mesocycle', icon: <MesocycleIcon /> }] : []),
    ...(sections.personalTraining ? [{ value: 'personal-training' as const, label: 'Personal training', icon: <TrainingIcon /> }] : []),
    ...(sections.nutrition ? [{ value: 'nutrition' as const, label: 'Nutrition', icon: <NutritionIcon /> }] : []),
  ];
  // The choice lives in the URL, so a link or reload keeps it; an unknown value falls back to the first service.
  const current = tabs.find((tab) => tab.value === params.get('service'))?.value ?? tabs[0]?.value;
  return (
    <div className="grid gap-5">
      <Breadcrumb root="Home" current="Progress" className="" />
      <PageHeader title="Progress" subtitle="How your training, sessions and nutrition are going." />
      {tabs.length === 0 ? <EmptyState title="Progress is on the way">Trends will appear here when your coach adds a service.</EmptyState> : null}
      {tabs.length > 1 && current ? (
        <Tabs label="Service" idPrefix="progress-tab" panelId="progress-panel" value={current} options={tabs}
          onChange={(service) => setParams({ service }, { replace: true, preventScrollReset: true })} />
      ) : null}
      {current ? (
        <div id="progress-panel" role="tabpanel" aria-labelledby={`progress-tab-${current}`} className="grid min-w-0 gap-5" tabIndex={0}>
          {current === 'mesocycle' ? <MesocycleProgress today={today} /> : null}
          {current === 'personal-training' ? <PersonalTrainingProgress timeZone={viewer.timezone} /> : null}
          {current === 'nutrition' ? <NutritionProgressSection /> : null}
        </div>
      ) : null}
    </div>
  );
}
