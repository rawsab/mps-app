import { useState } from 'react';
import { Link } from 'react-router';
import { useViewer } from '@/app/auth';
import { Dialog, DialogBody } from '@/components/Dialog';
import { CheckIcon, HistoryIcon, MesocycleIcon, ProgramIcon, ProgressIcon, SpreadsheetIcon } from '@/components/icons';
import { Alert, Breadcrumb, Button, ButtonLink, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonRows, SkeletonText } from '@/components/Skeleton';
import { ChangeLabel, Meter, Ring, StatCard } from '@/components/widgets';
import { nextWorkout, trainingProgress, weekPlan } from '@/domain/clientHome';
import { monday } from '@/domain/nutrition';
import type { ProgramDraft } from '@/domain/programs/contract';
import { programMap, recentWorkouts, weeklySets, weekMuscleVolume, workoutExercises } from '@/domain/training/dashboard';
import type { MuscleVolume, TrainingSession } from '@/domain/training/volume';
import { useCurrentMesocycle } from '@/features/home/api';
import { todayIn } from '@/features/scheduling/time';
import { clientProgramPath } from '@/lib/services';
import { trainingErrorMessage, usePublishedPrograms } from './api';
import { DAY_SEGMENT_STYLES, DAY_STATE_LABELS, ProgramTimeline } from './DaySegments';
import { ProgramListPage, ProgramsPanel } from './TrainingPages';

// The client's Mesocycle dashboard (decision 0075): the next workout, this week's figures, the
// program as a timeline, sets per muscle and recent workouts, then their programs. Without a current
// mesocycle it's the program list, as before.

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const shortDate = (date: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const dayPath = (programId: string, weekId: string, dayId: string) => `${clientProgramPath('mesocycle', programId)}?${new URLSearchParams({ week: weekId, day: dayId })}`;
/** Muscles shown before "Show all" (owner, 2026-12-04). */
const TOP_MUSCLES = 6;
/** Exercises listed beside the next workout before "+N more". */
const TOP_EXERCISES = 5;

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
      <Breadcrumb root="Home" current="Mesocycle" className="" />
      <PageHeader title="Mesocycle" subtitle={[program.title.trim() || 'Your program', theme].filter(Boolean).join(' · ')} />
      <Panel tone="feature"><NextWorkout programId={id} program={program} sessions={sessions} today={today} /></Panel>
      <WeekFigures program={program} sessions={sessions} today={today} />
      <Panel><ProgramWeeks programId={id} program={program} sessions={sessions} today={today} /></Panel>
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
      <Panel tone="feature" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div><SkeletonText width="w-28" /><Skeleton className="mt-3 h-7 w-64" /><SkeletonText width="w-40" className="mt-2" /><Skeleton className="mt-4 h-11 w-44" /></div>
        <div className="grid grid-cols-3 gap-4">{[0, 1, 2].map((i) => <div key={i}><SkeletonText size="xs" width="w-14" /><Skeleton className="mt-2 h-8 w-12" /><Skeleton shape="round" className="mt-2 h-1.5" /></div>)}</div>
      </Panel>
      <Panel><SkeletonText size="base" width="w-36" className="mb-4" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} shape="round" className="my-4 h-3" />)}</Panel>
      <div className="grid gap-5 md:grid-cols-2">
        <Panel><SkeletonText size="base" width="w-36" className="mb-4" /><SkeletonRows count={4} detail={false} /></Panel>
        <Panel><SkeletonText size="base" width="w-36" className="mb-4" /><SkeletonRows count={4} /></Panel>
      </div>
    </LoadingRegion>
  );
}

// ---------------------------------------------------------------------------------------------
// Next workout and this week's figures

/** The to-do's next workout with a button straight into it; beside it from `lg`, that workout's exercises. */
function NextWorkout({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const next = nextWorkout(program, sessions, today);
  const exercises = next && next.state !== 'complete' ? workoutExercises(program, sessions, next.dayId) : [];
  const actions = next && next.state !== 'complete' ? (
    <div className="flex flex-wrap items-center gap-2">
      <ButtonLink to={dayPath(programId, next.weekId, next.dayId)} variant={next.state === 'done_today' ? 'secondary' : 'primary'} className="flex-1 sm:flex-none">
        {next.state === 'in_progress' ? 'Continue workout' : next.state === 'done_today' ? 'View workout' : 'Start workout'}
      </ButtonLink>
      <ButtonLink to={`${clientProgramPath('mesocycle', programId)}?view=sheet`} variant="ghost"><SpreadsheetIcon />Spreadsheet</ButtonLink>
    </div>
  ) : null;
  // The buttons sit at the bottom of the box (owner): below the exercises on phones, and level with
  // the end of the exercise list from `lg`, where the list fills the right column.
  return (
    <section aria-labelledby="meso-next" className="grid min-w-0 gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:grid-rows-[auto_1fr]">
      <div className="min-w-0">
        <SectionHeading id="meso-next" icon={<MesocycleIcon />} className="mb-2">{next?.state === 'complete' ? 'Program complete' : 'Next workout'}</SectionHeading>
        {!next ? <p className="text-sm text-muted">This program has no workouts yet.</p>
          : next.state === 'complete' ? <>
            <p className="text-sm text-muted">Every workout is logged. Your coach will set up what comes next.</p>
            <ButtonLink to={clientProgramPath('mesocycle', programId)} className="mt-4">Open program</ButtonLink>
          </> : <>
            <p className="break-words text-xl font-semibold leading-snug">{next.label}</p>
            <p className="mt-0.5 text-sm text-muted">
              {next.state === 'done_today' ? 'Completed today'
                : next.logged === 0 ? `${plural(next.exercises, 'exercise')} · Not started`
                : `${next.logged} of ${plural(next.exercises, 'exercise')} logged`}
            </p>
            {next.state === 'in_progress' ? <Meter value={next.logged} max={next.exercises} label="Exercises logged" className="mt-2.5 max-w-xs" /> : null}
          </>}
      </div>
      {exercises.length ? (
        <div className="min-w-0 border-t border-line pt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <h3 className="mb-1.5 text-xs text-muted">In this workout</h3>
          <ul className="divide-y divide-line">
            {exercises.slice(0, TOP_EXERCISES).map((e) => (
              <li key={e.id} className="flex items-center gap-2.5 py-1.5 text-sm">
                <span aria-hidden className={`grid size-4 shrink-0 place-items-center rounded-full [&>svg]:size-3 ${e.logged ? 'bg-gold text-on-gold' : 'border border-line'}`}>{e.logged ? <CheckIcon /> : null}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}{e.logged ? <span className="sr-only"> (logged)</span> : null}</span>
                {e.sets ? <span className="shrink-0 text-xs tabular-nums text-muted">{plural(e.sets, 'set')}</span> : null}
              </li>
            ))}
          </ul>
          {exercises.length > TOP_EXERCISES ? <p className="mt-1.5 text-xs text-muted">+{exercises.length - TOP_EXERCISES} more</p> : null}
        </div>
      ) : null}
      {actions ? <div className="min-w-0 lg:col-start-1 lg:row-start-2 lg:self-end">{actions}</div> : null}
    </section>
  );
}

const weekTick = (date: string) => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

/** Three small tiles, each with its own picture: a ring, the week's days and sets per week. */
/** The three small tiles under Next workout; `show` picks some of them (the Progress page uses two). */
export function WeekFigures({ program, sessions, today, show = ['week', 'this', 'sets'] }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string; show?: readonly ('week' | 'this' | 'sets')[] }) {
  const overall = trainingProgress(program, sessions, today);
  const week = weekPlan({ weekStart: monday(today), mesocycle: { program, sessions, today } }).workouts;
  const days = programMap(program, sessions, today)[overall.week - 1]?.days ?? [];
  const sets = weeklySets(sessions, monday(today));
  const thisWeek = sets.at(-1)!.sets, lastWeek = sets.at(-2)!.sets;
  const most = Math.max(1, ...sets.map((w) => w.sets));
  return (
    <div className={`grid gap-5 ${show.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
      {show.includes('week') ? <StatCard id="meso-program-week" size="sm" aside icon={<ProgramIcon />} title="Program week"
        value={overall.week} unit={`/ ${overall.weekCount}`} caption={`${overall.completed} of ${plural(overall.total, 'workout')} done`}>
        <Ring size="sm" value={overall.completed} max={overall.total} label={`${overall.completed} of ${overall.total} workouts done`}>
          <span className="text-xs font-semibold tabular-nums">{overall.total ? Math.round((overall.completed / overall.total) * 100) : 0}%</span>
        </Ring>
      </StatCard> : null}
      {show.includes('this') ? <StatCard id="meso-this-week" size="sm" aside icon={<MesocycleIcon />} title="This week"
        value={week?.done ?? 0} unit={week ? `/ ${week.planned}` : undefined} caption="workouts">
        {/* The program week's days, one square each, in the Week by week colours. */}
        <ul aria-label={`Week ${overall.week}`} className="grid w-[5.5rem] grid-cols-4 gap-1.5">
          {days.map((day) => (
            <li key={day.id} title={`${day.label} · ${DAY_STATE_LABELS[day.state]}`} className={`size-4 rounded-[4px] ${DAY_SEGMENT_STYLES[day.state]}`}>
              <span className="sr-only">{day.label}: {DAY_STATE_LABELS[day.state]}</span>
            </li>
          ))}
        </ul>
      </StatCard> : null}
      {show.includes('sets') ? <StatCard id="meso-sets" size="sm" aside icon={<ProgressIcon />} title="Sets this week"
        value={thisWeek.toLocaleString()}
        caption={<span className="flex flex-wrap items-center gap-x-1.5"><ChangeLabel change={thisWeek - lastWeek} label="since last week" /><span>vs {lastWeek.toLocaleString()} last week</span></span>}>
        {/* Sets per week for six weeks; this week in gold. */}
        <div role="img" aria-label={`Sets per week: ${sets.map((w) => `week of ${weekTick(w.weekStart)}, ${w.sets}`).join('; ')}`}
          className="flex h-12 w-[5.5rem] items-end gap-1 border-b border-line">
          {sets.map((w, i) => (
            <span key={w.weekStart} title={`Week of ${weekTick(w.weekStart)}: ${plural(w.sets, 'set')}`}
              className={`min-w-0 flex-1 rounded-t-[3px] ${i === sets.length - 1 ? 'bg-[var(--color-chart-bar)]' : 'bg-muted/35'}`}
              style={{ height: w.sets ? `max(2px, ${(w.sets / most) * 100}%)` : 0 }} />
          ))}
        </div>
      </StatCard> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The program, one bar per week

/** The whole program as one timeline of workouts, grouped by week. */
export function ProgramWeeks({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const overall = trainingProgress(program, sessions, today);
  return (
    <section aria-labelledby="meso-weeks" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <SectionHeading id="meso-weeks" icon={<ProgramIcon />}>Week by week</SectionHeading>
        <span className="text-sm text-muted">Week {overall.week} of {overall.weekCount} · {overall.completed} of {plural(overall.total, 'workout')}</span>
      </div>
      <ProgramTimeline weeks={programMap(program, sessions, today)} dayPath={(weekId, dayId) => dayPath(programId, weekId, dayId)} />
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Sets per muscle and recent workouts

/** The most worked muscles in the week the client is on; the rest in a dialog. */
export function MuscleSets({ program, sessions, today }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const p = trainingProgress(program, sessions, today);
  const muscles = weekMuscleVolume(program, sessions, p.week - 1);
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="meso-muscles" className="flex h-full min-w-0 flex-col">
      <div className="mb-4 flex items-center justify-between gap-2">
        <SectionHeading id="meso-muscles" icon={<ProgressIcon />}>Sets per muscle</SectionHeading>
        <span className="text-sm text-muted">Week {p.week}</span>
      </div>
      {muscles.length ? <MuscleList muscles={muscles.slice(0, TOP_MUSCLES)} /> : <p className="text-sm text-muted">This week’s exercises don’t list muscles yet.</p>}
      {muscles.length > TOP_MUSCLES ? (
        <Button variant="ghost" className="-mb-2 -ml-4 mt-auto self-start" onClick={() => setAll(true)}>Show all {muscles.length} muscles</Button>
      ) : null}
      {all ? (
        <Dialog title={`Sets per muscle · Week ${p.week}`} description="Sets logged out of sets planned, most worked first." onClose={() => setAll(false)}>
          <DialogBody><MuscleList muscles={muscles} /></DialogBody>
        </Dialog>
      ) : null}
    </section>
  );
}

function MuscleList({ muscles }: { muscles: MuscleVolume[] }) {
  return (
    <ul className="mb-3 grid gap-4">
      {muscles.map((m) => (
        <li key={m.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate">{m.name}</span>
          <Meter value={m.logged} max={m.planned} label={`${m.name}: ${m.logged} of ${m.planned} sets`} />
          <span className="w-12 text-right tabular-nums text-muted"><span className="text-text">{m.logged}</span> / {m.planned}</span>
        </li>
      ))}
    </ul>
  );
}

/** The latest completed workouts, each opening its day. */
export function RecentWorkouts({ programId, program, sessions }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[] }) {
  const recent = recentWorkouts(program, sessions);
  return (
    <section aria-labelledby="meso-recent" className="min-w-0">
      <SectionHeading id="meso-recent" icon={<HistoryIcon />} className="mb-2">Recent workouts</SectionHeading>
      {recent.length ? (
        <ul className="-mb-2 divide-y divide-line">
          {recent.map((w) => (
            <li key={w.sessionId}>
              <Link to={dayPath(programId, w.weekId, w.dayId)} className="row-link group flex min-h-13 items-center gap-3 rounded-card px-2 py-2 hover:bg-surface-raised">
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
