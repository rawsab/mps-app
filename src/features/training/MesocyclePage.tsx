import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useViewer } from '@/app/auth';
import { Dialog, DialogBody } from '@/components/Dialog';
import { CheckIcon, HistoryIcon, MesocycleIcon, ProgramIcon, ProgressIcon, SpreadsheetIcon } from '@/components/icons';
import { Alert, Button, ButtonLink, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonRows, SkeletonText } from '@/components/Skeleton';
import { Meter } from '@/components/widgets';
import { nextWorkout, trainingProgress, weekPlan } from '@/domain/clientHome';
import { monday } from '@/domain/nutrition';
import type { ProgramDraft } from '@/domain/programs/contract';
import { programMap, recentWorkouts, setsByWeek, weekMuscleVolume } from '@/domain/training/dashboard';
import type { MuscleVolume, TrainingSession } from '@/domain/training/volume';
import { useCurrentMesocycle } from '@/features/home/api';
import { todayIn } from '@/features/scheduling/time';
import { clientProgramPath } from '@/lib/services';
import { trainingErrorMessage, usePublishedPrograms } from './api';
import { DAY_STATE_LABELS, DaySegment, DaySegmentKey } from './DaySegments';
import { ProgramListPage, ProgramsPanel } from './TrainingPages';

// The client's Mesocycle dashboard (decision 0075): the next workout with this week's numbers, the
// program week by week, sets per muscle and recent workouts, then their programs. Without a current
// mesocycle it's the program list, as before.

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const shortDate = (date: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const dayPath = (programId: string, weekId: string, dayId: string) => `${clientProgramPath('mesocycle', programId)}?${new URLSearchParams({ week: weekId, day: dayId })}`;
/** Muscles shown before "Show all" (owner, 2026-12-04). */
const TOP_MUSCLES = 6;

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
      <Panel><Hero programId={id} program={program} sessions={sessions} today={today} /></Panel>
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
      <Panel className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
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
// Next workout and this week's numbers, in one box

function Hero({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-center">
      <NextWorkout programId={programId} program={program} sessions={sessions} today={today} />
      <WeekNumbers program={program} sessions={sessions} today={today} />
    </div>
  );
}

/** The to-do's next workout, with a button straight into it. */
function NextWorkout({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const next = nextWorkout(program, sessions, today);
  return (
    <section aria-labelledby="meso-next" className="min-w-0">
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
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <ButtonLink to={dayPath(programId, next.weekId, next.dayId)} variant={next.state === 'done_today' ? 'secondary' : 'primary'} className="flex-1 sm:flex-none">
              {next.state === 'in_progress' ? 'Continue workout' : next.state === 'done_today' ? 'View workout' : 'Start workout'}
            </ButtonLink>
            <ButtonLink to={`${clientProgramPath('mesocycle', programId)}?view=sheet`} variant="ghost"><SpreadsheetIcon />Spreadsheet</ButtonLink>
          </div>
        </>}
    </section>
  );
}

/** Three numbers side by side: the program week, workouts this week and sets this week. */
function WeekNumbers({ program, sessions, today }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const overall = trainingProgress(program, sessions, today);
  const week = weekPlan({ weekStart: monday(today), mesocycle: { program, sessions, today } }).workouts;
  const sets = setsByWeek(sessions, monday(today));
  return (
    <dl className="grid grid-cols-3 divide-x divide-line border-t border-line pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
      <Figure label="Program week" value={overall.week} of={overall.weekCount}>
        <Meter value={overall.completed} max={overall.total} label="Workouts completed" />
        <p className="mt-1 text-xs text-muted">{overall.completed} of {overall.total} done</p>
      </Figure>
      <Figure label="This week" value={week?.done ?? 0} of={week?.planned}>
        {week ? <Meter value={week.done} max={week.planned} label="Workouts this week" /> : null}
        <p className="mt-1 text-xs text-muted">workouts</p>
      </Figure>
      <Figure label="Sets this week" value={sets.thisWeek}>
        <p className="text-xs text-muted">{sets.lastWeek.toLocaleString()} last week</p>
      </Figure>
    </dl>
  );
}

function Figure({ label, value, of, children }: { label: string; value: number; of?: number | undefined; children: ReactNode }) {
  return (
    <div className="min-w-0 px-3 first:pl-0 last:pr-0 lg:px-4 lg:first:pl-0">
      <dt className="truncate text-xs text-muted">{label}</dt>
      <dd className="mt-1">
        <p className="text-2xl font-semibold leading-none tabular-nums">{value.toLocaleString()}{of !== undefined ? <span className="text-base font-medium text-muted"> / {of}</span> : null}</p>
        <div className="mt-2">{children}</div>
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The program, one bar per week

/**
 * Each week as one bar split into its days, coloured by state, with "3/4" done at the end. Each
 * segment opens its day; its name gives the day and state.
 */
function ProgramWeeks({ programId, program, sessions, today }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
  const weeks = programMap(program, sessions, today);
  const overall = trainingProgress(program, sessions, today);
  return (
    <section aria-labelledby="meso-weeks" className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionHeading id="meso-weeks" icon={<ProgramIcon />}>Week by week</SectionHeading>
        <span className="text-sm text-muted">Week {overall.week} of {overall.weekCount}</span>
      </div>
      <ol>
        {weeks.map((week) => {
          const done = week.days.filter((d) => d.state === 'completed').length;
          return (
            <li key={week.id} className="flex min-h-10 items-center gap-3">
              <span className={`w-16 shrink-0 text-sm ${week.current ? 'font-semibold text-gold-fg' : 'text-muted'}`}>
                {week.title}{week.current ? <span className="sr-only"> (current week)</span> : null}
              </span>
              <ul className="flex min-w-0 flex-1 gap-2 sm:gap-3">
                {week.days.map((day) => (
                  <li key={day.id} className="min-w-0 flex-1">
                    <Link to={dayPath(programId, week.id, day.id)} title={`${day.label} · ${DAY_STATE_LABELS[day.state]}`}
                      aria-label={`${week.title} · ${day.label}: ${DAY_STATE_LABELS[day.state]}`}
                      className="group block rounded-[4px] py-3.5">
                      <DaySegment state={day.state} className="transition-[filter] group-hover:brightness-125" />
                    </Link>
                  </li>
                ))}
              </ul>
              <span className={`w-9 shrink-0 text-right text-sm tabular-nums ${week.current ? 'text-text' : 'text-muted'}`}>{done}/{week.days.length}</span>
            </li>
          );
        })}
      </ol>
      <DaySegmentKey className="mt-2" />
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Sets per muscle and recent workouts

/** The most worked muscles in the week the client is on; the rest in a dialog. */
function MuscleSets({ program, sessions, today }: { program: ProgramDraft; sessions: readonly TrainingSession[]; today: string }) {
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
function RecentWorkouts({ programId, program, sessions }: { programId: string; program: ProgramDraft; sessions: readonly TrainingSession[] }) {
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
