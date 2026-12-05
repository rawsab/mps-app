import { Link, Navigate, useParams } from 'react-router';
import { useViewer } from '@/app/auth';
import { UseNotice } from '@/components/LegalFooter';
import { Alert, Badge, Breadcrumb, Button, EmptyState, PageHeader, Panel, SectionHeading, TextLink } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonText, SkeletonHeader, SkeletonTable } from '@/components/Skeleton';
import { NutritionIcon, ProgramIcon } from '@/components/icons';
import { activeNutritionProgram } from '@/domain/clientHome';
import { nutritionWeeks, type NutritionProgramSummary } from '@/domain/nutritionProgram';
import { formatDate } from '@/lib/format';
import { CaloriesCard, WeightCard } from '@/features/home/HomeWidgets';
import { todayIn } from '@/features/scheduling/time';
import { nutritionError, useNutrition } from './api';
import { useNutritionProgram, useNutritionPrograms } from './programApi';
import { NutritionTrendChart } from './NutritionTrendChart';
import { NutritionAtAGlance } from './NutritionSpreadsheet';
import { NutritionProgramPage } from './NutritionProgramPage';

/** Nutrition follows Training: published programs first, then each program's spreadsheet. */
export function NutritionPage({ coach = false }: { coach?: boolean }) {
  const viewer = useViewer();
  const { clientId } = useParams();
  const programs = useNutritionPrograms(coach ? undefined : viewer.data?.client?.id);
  const daily = useNutrition(coach ? undefined : viewer.data?.client?.id);
  if (coach) return <Navigate to={`/coach/clients/${clientId}`} replace />;
  if (programs.isPending || daily.isPending) return <LoadingRegion label="Loading nutrition"><SkeletonHeader subtitle /><SkeletonTable /></LoadingRegion>;
  const active = programs.data && daily.data ? activeNutritionProgram(programs.data, daily.data.today) : undefined;
  return <div>
    <Breadcrumb root="Home" current="Nutrition" />
    {active ? <NutritionProgramPage id={active.id} embedded /> : <PageHeader title="Nutrition" />}
    <Alert visible={!!programs.error} title="Could not load programs">{nutritionError(programs.error)}</Alert>
    {programs.error ? <Button variant="secondary" onClick={() => void programs.refetch()}>Retry</Button> : null}
    {programs.data?.length === 0 ? <EmptyState title="No nutritional program yet">Your coach hasn’t published a nutritional program for you. It will appear here once they do.</EmptyState> : null}
    <Alert visible={!!daily.error} title="Daily entry unavailable">{nutritionError(daily.error)}</Alert>
    {daily.error ? <Button variant="secondary" onClick={() => void daily.refetch()}>Retry daily entry</Button> : null}
    {programs.data?.length ? <Panel className={active ? 'mt-10' : 'mt-4'}>
      <SectionHeading icon={<ProgramIcon />} className="mb-2">Your programs</SectionHeading>
      <ul className="divide-y divide-line">{programs.data.map((p) => <NutritionProgramRow key={p.id} program={p} />)}</ul>
    </Panel> : null}
    {active ? <UseNotice className="mt-10 border-t border-line pt-6" /> : null}
  </div>;
}

/** One nutritional program in a client list, marked Current or Archived. */
export function NutritionProgramRow({ program: p }: { program: NutritionProgramSummary }) {
  return <li>
    <Link to={`/nutrition/${p.id}`} className="row-link group flex min-h-16 items-center gap-3 rounded-card px-2 py-3 hover:bg-surface-raised">
      <NutritionCircle faded={!!p.archived_at} />
      <div className="min-w-0 flex-1"><p className="break-words font-medium">{p.program_style}</p><p className="text-xs text-muted">Nutritional programming · {p.week_count} weeks · Start Date {formatDate(p.start_date)}</p></div>
      {p.is_current && !p.archived_at ? <Badge tone="gold">Current</Badge> : null}{p.archived_at ? <Badge>Archived</Badge> : null}<span aria-hidden className="text-muted group-hover:text-text">→</span>
    </Link>
  </li>;
}

/** Nutrition's green icon in a circle, as in program rows. */
function NutritionCircle({ faded = false }: { faded?: boolean }) {
  return <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full bg-success/10 text-success [&>svg]:size-4 ${faded ? 'opacity-50' : ''}`}><NutritionIcon /></span>;
}

/** Progress page, Nutrition part: weight and calorie widgets for the current program, then each program's summary and chart. */
export function NutritionProgressSection() {
  const viewer = useViewer();
  const clientId = viewer.data?.client?.id;
  const programs = useNutritionPrograms(clientId);
  const today = todayIn(viewer.data?.timezone ?? 'UTC');
  if (programs.isPending) return <LoadingRegion label="Loading progress"><ProgramProgressSkeleton /></LoadingRegion>;
  if (programs.error) return <Alert>{nutritionError(programs.error)}</Alert>;
  if (programs.data.length === 0) return <EmptyState title="No nutrition progress yet">Your program summaries will appear after your coach publishes a nutritional program.</EmptyState>;
  return <>
    {clientId ? <div className="grid gap-5 sm:grid-cols-2"><WeightCard clientId={clientId} today={today} /><CaloriesCard clientId={clientId} today={today} /></div> : null}
    {programs.data.map((program) => <ProgramProgress key={program.id} id={program.id} />)}
  </>;
}
/** ProgramProgress's shape: title, the at-a-glance summary and the trend chart. */
function ProgramProgressSkeleton() {
  return (
    <Panel className="grid gap-3">
      <div className="flex items-center gap-3"><Skeleton shape="round" className="size-9 shrink-0" /><SkeletonText size="lg" width="w-48" className="flex-1" /></div>
      <Skeleton className="h-24" />
      <Skeleton className="h-[276px]" />
    </Panel>
  );
}

function ProgramProgress({ id }: { id: string }) {
  const query = useNutritionProgram(id, true);
  if (query.isPending) return <LoadingRegion label="Loading program progress"><ProgramProgressSkeleton /></LoadingRegion>;
  if (query.error) return <Alert>{nutritionError(query.error)}</Alert>;
  const data = query.data;
  return <Panel><section className="grid min-w-0 gap-3"><h2 className="flex items-center gap-3 text-base font-semibold"><NutritionCircle /><span className="min-w-0 break-words">{data.revision.program_style}</span></h2>
    <NutritionAtAGlance weeks={nutritionWeeks(data.revision, data.weights, data.entries, data.today)} />
    <NutritionTrendChart weeks={nutritionWeeks(data.revision, data.weights, data.entries, data.today)} today={data.today} weightUnit={data.revision.weight_unit} />
    <div><TextLink to={`/nutrition/${id}`}>View spreadsheet</TextLink></div>
  </section></Panel>;
}
