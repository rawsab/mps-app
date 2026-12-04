import { Link } from 'react-router';
import { useViewer } from '@/app/auth';
import { CheckIcon, HistoryIcon, MesocycleIcon, ProgramIcon, ProgressIcon, SpreadsheetIcon } from '@/components/icons';
import { Alert, ButtonLink, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonRows, SkeletonText } from '@/components/Skeleton';
import { Meter, Ring, StatCard } from '@/components/widgets';
import { nextWorkout, trainingProgress, weekPlan } from '@/domain/clientHome';
import { monday } from '@/domain/nutrition';
import type { ProgramDraft } from '@/domain/programs/contract';
import { programMap, recentWorkouts, setsByWeek, weekMuscleVolume, type MapDayState } from '@/domain/training/dashboard';
import type { TrainingSession } from '@/domain/training/volume';
import { useCurrentMesocycle } from '@/features/home/api';
import { todayIn } from '@/features/scheduling/time';
import { clientProgramPath } from '@/lib/services';
import { trainingErrorMessage, usePublishedPrograms } from './api';
import { ProgramListPage, ProgramsPanel } from './TrainingPages';

// The client's Mesocycle dashboard (decision 0075): the next workout, progress widgets, the program
// at a glance, sets per muscle and recent workouts, then their programs. Without a current mesocycle
// it's the program list, as before.

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const shortDate = (date: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const dayPath = (programId: string, weekId: string, dayId: string) => `${clientProgramPath('mesocycle', programId)}?${new URLSearchParams({ week: weekId, day: dayId })}`;

export function MesocyclePage() {
  const viewer = useViewer().data!;
  const today = todayIn(viewer.timezone);
  const programs = usePublishedPrograms();
  const meso = useCurrentMesocycle(true);
  const listed = programs.data?.filter((p) => p.service === 'mesocycle') ?? [];

  if (meso.isPending) return <DashboardSkeleton />;
  if (meso.error || !meso.id || !meso.program || !meso.sessions) {
    // No current program (or it failed to load): the list says why and still lists the rest.
    return <>
      {meso.error && !programs.error ? <Alert title="Could not load your current program" className="mb-5">{trainingErrorMessage(meso.error)}</Alert> : null}
      <ProgramListPage service="mesocycle" />
    </>;
  }
  const { id, program, sessions } = meso;
  const theme = program.programTheme?.trim();
  return (
    <div className="grid gap-5">
      <PageHeader title="Mesocycle" subtitle={[program.title.trim() || 'Your program', theme].filter(Boolean).join(' · ')} />
      <Panel><NextWorkout programId={id} program={program} sessions={sessions} today={today} /></Panel>
      <ProgressCards program={program} sessions={sessions} today={today} />
      <Panel><ProgramAtAGlance programId={id} program={program} sessions={sessions} today={today} /></Panel>
      <div className="grid gap-5 md:grid-cols-2">
        <Panel><MuscleSets program={program} sessions={sessions} today={today} /></Panel>
        <Panel><RecentWorkouts programId={id} program={program} sessions={sessions} /></Panel>
      </div>
      <ProgramsPanel service="mesocycle" programs={listed} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading your mesocycle" className="grid gap-5">
      <div><SkeletonText size="lg" width="w-40" /><SkeletonText width="w-56" className="mt-2" /></div>
      <Panel><SkeletonText size="base" width="w-36" /><Skeleton className="mt-4 h-7 w-64" /><SkeletonText width="w-40" className="mt-2" /><Skeleton className="mt-4 h-11 w-40" /></Panel>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <Panel key={i}><SkeletonText width="w-24" /><Skeleton className="mt-4 h-9 w-28" /><SkeletonText size="xs" width="w-40" className="mt-2" /></Panel>)}
      </div>
      <Panel><SkeletonText size="base" width="w-44" className="mb-4" /><SkeletonRows count={3} /></Panel>
    </LoadingRegion>
  );
}

// ---------------------------------------------------------------------------------------------

/** The to-do's next workout, with a button straight into it. */
function NextWorkout({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const next = nextWorkout(program, sessions, today);
  return (
    <section aria-labelledby="meso-next" className="min-w-0">
      <SectionHeading id="meso-next" icon={<MesocycleIcon />} className="mb-3">Next workout</SectionHeading>
      {!next ? <p className="text-sm text-muted">This program has no workouts yet.</p>
        : next.state === 'complete' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xl font-semibold">Program complete</p>
              <p className="text-sm text-muted">Every workout is logged. Your coach will set up what comes next.</p>
            </div>
            <ButtonLink to={clientProgramPath('mesocycle', programId)}>Open program</ButtonLink>
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xl font-semibold">{next.label}</p>
              <p className="mt-0.5 text-sm text-muted">
                {next.state === 'done_today' ? 'Completed today'
                  : next.logged === 0 ? `${plural(next.exercises, 'exercise')} · Not started`
                  : `${next.logged} of ${plural(next.exercises, 'exercise')} logged`}
              </p>
              {next.state === 'in_progress' ? <Meter value={next.logged} max={next.exercises} label="Exercises logged" className="mt-3 max-w-xs" /> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <ButtonLink to={`${clientProgramPath('mesocycle', programId)}?view=sheet`} variant="ghost"><SpreadsheetIcon />Spreadsheet</ButtonLink>
              <ButtonLink to={dayPath(programId, next.weekId, next.dayId)} variant={next.state === 'done_today' ? 'secondary' : 'primary'}>
                {next.state === 'in_progress' ? 'Continue workout' : next.state === 'done_today' ? 'View workout' : 'Start workout'}
              </ButtonLink>
            </div>
          </div>
        )}
    </section>
  );
}

/** Where they are in the program, workouts this week and sets this week against last week. */
function ProgressCards({ program, sessions, today }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const overall = trainingProgress(program, sessions, today);
  const week = weekPlan({ weekStart: monday(today), mesocycle: { program, sessions, today } }).workouts;
  const sets = setsByWeek(sessions, monday(today));
  const change = sets.thisWeek - sets.lastWeek;
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard id="meso-program" icon={<ProgramIcon />} title="Program" aside
        value={`Week ${overall.week}`} unit={`of ${overall.weekCount}`} caption={`${overall.completed} of ${plural(overall.total, 'workout')} completed`}>
        <Ring value={overall.completed} max={overall.total} label={`${overall.completed} of ${overall.total} workouts completed`}>
          <span className="block text-sm font-semibold tabular-nums">{overall.total ? Math.round((overall.completed / overall.total) * 100) : 0}%</span>
          <span className="block text-[0.6875rem] text-muted">done</span>
        </Ring>
      </StatCard>
      <StatCard id="meso-week" icon={<MesocycleIcon />} title="This week"
        value={week ? <>{week.done}<span className="text-xl text-muted"> / {week.planned}</span></> : 0}
        caption="workouts this week">
        {week ? <Meter value={week.done} max={week.planned} label="Workouts this week" /> : null}
      </StatCard>
      <StatCard id="meso-sets" icon={<ProgressIcon />} title="Sets this week"
        value={sets.thisWeek.toLocaleString()}
        caption={sets.lastWeek || sets.thisWeek ? <>{plural(sets.lastWeek, 'set')} last week{change ? <> · <span className="text-text">{change > 0 ? '+' : '−'}{Math.abs(change)}</span></> : null}</> : 'Sets with reps count.'} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

const STATE_LABELS: Record<MapDayState, string> = { completed: 'Completed', skipped: 'Skipped', in_progress: 'In progress', next: 'Next', open: 'Not started' };
const STATE_STYLES: Record<MapDayState, string> = {
  completed: 'border-gold bg-gold text-on-gold',
  in_progress: 'border-gold text-gold-fg',
  next: 'border-gold bg-gold/10 text-gold-fg',
  skipped: 'border-dashed border-line text-muted',
  open: 'border-line text-muted',
};

function StateMark({ state }: { state: MapDayState }) {
  if (state === 'completed') return <CheckIcon />;
  if (state === 'in_progress') return <span aria-hidden className="size-2 rounded-full bg-gold" />;
  if (state === 'skipped') return <span aria-hidden className="text-xs leading-none">–</span>;
  return null;
}

/** Every week as a row of day pills, coloured and marked by state; each opens its day. */
function ProgramAtAGlance({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const weeks = programMap(program, sessions, today);
  return (
    <section aria-labelledby="meso-map" className="min-w-0">
      <SectionHeading id="meso-map" icon={<ProgramIcon />} className="mb-3">Your program at a glance</SectionHeading>
      <ol className="grid gap-2">
        {weeks.map((week) => (
          <li key={week.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card px-2 py-1.5 ${week.current ? 'bg-gold/5' : ''}`}>
            <span className={`w-20 shrink-0 text-sm ${week.current ? 'font-semibold text-gold-fg' : 'text-muted'}`}>
              {week.title}{week.current ? <span className="sr-only"> (this is your current week)</span> : null}
            </span>
            <ul className="flex flex-wrap gap-2">
              {week.days.map((day, d) => (
                <li key={day.id}>
                  <Link to={dayPath(programId, week.id, day.id)} title={`${day.label} · ${STATE_LABELS[day.state]}`}
                    aria-label={`${week.title} · ${day.label}: ${STATE_LABELS[day.state]}`}
                    className={`btn-motion inline-flex h-10 min-w-14 items-center justify-center gap-1.5 rounded-card border px-3 text-sm font-medium hover:brightness-110 ${STATE_STYLES[day.state]}`}>
                    <StateMark state={day.state} />D{d + 1}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <ul aria-hidden className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {(['completed', 'in_progress', 'next', 'skipped', 'open'] as const).map((state) => (
          <li key={state} className="flex items-center gap-1.5">
            <span className={`inline-flex size-4 items-center justify-center rounded-[4px] border [&>svg]:size-3 ${STATE_STYLES[state]}`}><StateMark state={state} /></span>
            {STATE_LABELS[state]}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Planned and logged sets per muscle for the week the client is on. */
function MuscleSets({ program, sessions, today }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const p = trainingProgress(program, sessions, today);
  const muscles = weekMuscleVolume(program, sessions, p.week - 1);
  return (
    <section aria-labelledby="meso-muscles" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <SectionHeading id="meso-muscles" icon={<ProgressIcon />}>Sets per muscle</SectionHeading>
        <span className="text-sm text-muted">Week {p.week}</span>
      </div>
      {muscles.length ? (
        <ul className="grid gap-3">
          {muscles.map((m) => (
            <li key={m.key}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{m.name}</span>
                <span className="shrink-0 tabular-nums text-muted"><span className="text-text">{m.logged}</span> / {m.planned}</span>
              </div>
              <Meter value={m.logged} max={m.planned} label={`${m.name}: ${m.logged} of ${m.planned} sets`} />
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">This week’s exercises don’t list muscles yet.</p>}
    </section>
  );
}

/** The latest completed workouts, each opening its day. */
function RecentWorkouts({ programId, program, sessions }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[] }) {
  const recent = recentWorkouts(program, sessions);
  return (
    <section aria-labelledby="meso-recent" className="min-w-0">
      <SectionHeading id="meso-recent" icon={<HistoryIcon />} className="mb-2">Recent workouts</SectionHeading>
      {recent.length ? (
        <ul className="-mb-2 divide-y divide-line">
          {recent.map((w) => (
            <li key={w.sessionId}>
              <Link to={dayPath(programId, w.weekId, w.dayId)} className="row-link group flex min-h-14 items-center gap-3 rounded-card px-2 py-2.5 hover:bg-surface-raised">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-gold/15 text-gold-fg [&>svg]:size-4"><CheckIcon /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{w.label}</span>
                  <span className="block text-xs text-muted">{[w.performedOn ? shortDate(w.performedOn) : '', plural(w.sets, 'set')].filter(Boolean).join(' · ')}</span>
                </span>
                <span aria-hidden className="text-xs text-muted group-hover:text-text">→</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">Workouts you complete show here.</p>}
    </section>
  );
}
