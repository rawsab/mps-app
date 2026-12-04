import { useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { MesocycleIcon, NotesIcon, NutritionIcon, ProgressIcon } from '@/components/icons';
import { Alert, Button, Panel, SectionHeading } from '@/components/ui';
import { LoadingRegion, Skeleton, SkeletonText } from '@/components/Skeleton';
import { Sparkline } from '@/components/Sparkline';
import { ChartTooltip } from '@/components/Tooltip';
import { Meter, Ring, StatCard } from '@/components/widgets';
import { activeNutritionProgram, trainingProgress, weekCalories, weekPlan, weightTrend, type WeekDay, type WeekPlan } from '@/domain/clientHome';
import { monday, shiftDate } from '@/domain/nutrition';
import { nutritionWeeks } from '@/domain/nutritionProgram';
import { zonedDateTime } from '@/domain/scheduling/pattern';
import { nutritionError, useNutrition } from '@/features/nutrition/api';
import { useNutritionProgram, useNutritionPrograms } from '@/features/nutrition/programApi';
import { schedulingError, useMeetingsBetween, usePastMeetings } from '@/features/scheduling/api';
import { meetingLabel } from '@/features/scheduling/MeetingTopic';
import { sessionDay } from '@/features/scheduling/time';
import { trainingErrorMessage } from '@/features/training/api';
import { clientProgramPath } from '@/lib/services';
import { programMap } from '@/domain/training/dashboard';
import { DAY_STATE_LABELS, DaySegment } from '@/features/training/DaySegments';
import { useCurrentMesocycle } from './api';
import { useCoachPhoto } from './UpcomingMeeting';

// Client Home widgets (decision 0074). Each loads on its own, so one failure never blanks Home.

const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const dayLabel = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

/** The client's nutrition programs and the one covering today (else the current one), with its published detail. */
function useHomeNutrition(clientId: string, enabled: boolean, today: string) {
  const programs = useNutritionPrograms(enabled ? clientId : undefined);
  const program = programs.data ? activeNutritionProgram(programs.data, today) ?? programs.data.find((p) => p.is_current && !p.archived_at) : undefined;
  const detail = useNutritionProgram(program?.id, true);
  return { programs, detail, isPending: enabled && (programs.isPending || (!!program && detail.isPending)), error: programs.error ?? detail.error };
}

// ---------------------------------------------------------------------------------------------
// This week

/** This week's plan as a percentage, with what was done each day as columns (decision 0074). */
export function ThisWeek({ clientId, nutrition, mesocycle, today, timeZone }: { clientId: string; nutrition: boolean; mesocycle: boolean; today: string; timeZone: string }) {
  const weekStart = monday(today);
  // A day either side, so every meeting on a local date this week is in range whatever the zone.
  const [from, to] = useMemo(() => [new Date(`${shiftDate(weekStart, -1)}T00:00:00Z`), new Date(`${shiftDate(weekStart, 8)}T00:00:00Z`)], [weekStart]);
  const meetings = useMeetingsBetween(from, to);
  const meso = useCurrentMesocycle(mesocycle);
  const daily = useNutrition(nutrition ? clientId : undefined);
  const programs = useNutritionPrograms(nutrition ? clientId : undefined);

  const pending = meetings.isPending || meso.isPending || (nutrition && (daily.isPending || programs.isPending));
  const nutritionFailure = daily.error ?? programs.error;
  const error = meetings.error ? schedulingError(meetings.error) : meso.error ? trainingErrorMessage(meso.error) : nutritionFailure ? nutritionError(nutritionFailure) : null;
  const plan = pending || error ? null : weekPlan({
    weekStart,
    mesocycle: meso.program && meso.sessions ? { program: meso.program, sessions: meso.sessions, today } : undefined,
    nutrition: daily.data && programs.data ? { programs: programs.data, weights: daily.data.weights, entries: daily.data.entries } : undefined,
    meetings: meetings.data?.map((m) => ({ date: zonedDateTime(m.startsAt, timeZone).date, status: m.status })),
  });

  return (
    <section aria-labelledby="home-week" className="@container min-w-0">
      <SectionHeading id="home-week" icon={<ProgressIcon />} className="mb-4">This week</SectionHeading>
      {pending ? (
        <LoadingRegion label="Loading this week" className="flex flex-wrap items-end justify-between gap-6">
          <div><Skeleton className="h-10 w-24" /><SkeletonText width="w-40" className="mt-2" /></div>
          <Skeleton className="h-24 w-full sm:w-72" />
        </LoadingRegion>
      ) : null}
      <Alert visible={!!error} title="This week is unavailable">{error}</Alert>
      {plan ? <WeekSummary plan={plan} today={today} /> : null}
    </section>
  );
}

/** The percentage, then each part of the plan with its own bar, then the day columns. */
function WeekSummary({ plan, today }: { plan: WeekPlan; today: string }) {
  if (plan.percent === null) return <p className="text-sm text-muted">Nothing is planned for this week yet.</p>;
  const tallies = [
    plan.workouts ? { label: 'Workouts', ...plan.workouts } : null,
    plan.checkIns ? { label: 'Check-ins', ...plan.checkIns } : null,
    plan.meetings ? { label: 'Meetings', ...plan.meetings } : null,
  ].filter((t) => t !== null);
  return (
    <div className="grid items-end gap-x-6 gap-y-5 @sm:grid-cols-[auto_minmax(0,1fr)] @4xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,18rem)]">
      <div>
        <p className="text-5xl font-semibold leading-none tracking-tight tabular-nums @md:text-6xl">{plan.percent}%</p>
        <p className="mt-2 text-sm text-muted">of this week’s plan done</p>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-3">
        {tallies.map((t) => (
          <div key={t.label} className="min-w-0">
            <dt className="text-xs text-muted">{t.label}</dt>
            <dd className="mt-1">
              <p className="text-lg font-semibold leading-tight tabular-nums">{t.done}<span className="text-sm font-medium text-muted"> / {t.planned}</span></p>
              <Meter value={t.done} max={t.planned} label={`${t.label}: ${t.done} of ${t.planned}`} className="mt-1.5" />
            </dd>
          </div>
        ))}
      </dl>
      <div className="@sm:col-span-2 @4xl:col-span-1"><WeekColumns days={plan.days} today={today} /></div>
    </div>
  );
}

/**
 * What was done each day as columns, Monday first; today's label is gold. Days ahead show an empty
 * outline, with a dot under the day when a meeting is booked.
 */
function WeekColumns({ days, today }: { days: WeekDay[]; today: string }) {
  const max = Math.max(3, ...days.map((d) => d.done));
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLUListElement>(null);
  const describe = (d: WeekDay) => [d.date > today ? '' : `${d.done} done`, d.scheduled ? plural(d.scheduled, 'meeting') + ' booked' : ''].filter(Boolean).join(' · ') || 'Nothing yet';
  const hovered = hover === null ? null : days[hover]!;
  return (
    <div className="w-full min-w-0">
      <ul ref={plotRef} aria-hidden className="relative flex h-16 items-end gap-2" onPointerLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <li key={d.date} onPointerEnter={() => setHover(i)} className="flex h-full min-w-0 flex-1 items-end">
            {d.date > today
              ? <span className="h-3 w-full rounded-t-[4px] border border-b-0 border-dashed border-line" />
              : <span className="w-full rounded-t-[4px] bg-[var(--color-chart-bar)] transition-[height] duration-500 motion-reduce:transition-none"
                  style={{ height: d.done ? `${(d.done / max) * 100}%` : 0 }} />}
          </li>
        ))}
        {hovered && plotRef.current ? (
          <ChartTooltip x={((hover! + 0.5) / 7) * plotRef.current.clientWidth} y={-6} dense>
            <span className="text-muted">{dayLabel(hovered.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            <span className="font-medium">{describe(hovered)}</span>
          </ChartTooltip>
        ) : null}
      </ul>
      <span aria-hidden className="block h-px bg-line" />
      <ul aria-hidden className="mt-1.5 flex gap-2">
        {days.map((d) => (
          <li key={d.date} className={`flex min-w-0 flex-1 flex-col items-center text-xs ${d.date === today ? 'font-semibold text-gold-fg' : 'text-muted'}`}>
            {dayLabel(d.date, { weekday: 'narrow' })}
            <span className={`mt-0.5 size-1 rounded-full ${d.scheduled ? 'bg-muted' : ''}`} />
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>This week, day by day</caption>
        <thead><tr><th scope="col">Day</th><th scope="col">Done</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><th scope="row">{dayLabel(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}</th><td>{describe(d)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Stat cards

function StatSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className="rounded-card border border-line bg-surface/50 p-4 sm:p-5">
      <SkeletonText width="w-24" />
      <Skeleton className="mt-4 h-9 w-28" />
      <SkeletonText size="xs" width="w-40" className="mt-2" />
      <Skeleton shape="round" className="mt-5 h-1.5" />
    </LoadingRegion>
  );
}

/** Workouts done this week against the program week the client is on, and where they are in the mesocycle. */
export function TrainingCard({ today }: { today: string }) {
  const meso = useCurrentMesocycle(true);
  if (meso.isPending) return <StatSkeleton label="Loading training" />;
  if (meso.error) return <Alert title="Training unavailable">{trainingErrorMessage(meso.error)}</Alert>;
  if (!meso.id || !meso.program || !meso.sessions) return null;
  const week = weekPlan({ weekStart: monday(today), mesocycle: { program: meso.program, sessions: meso.sessions, today } }).workouts;
  const overall = trainingProgress(meso.program, meso.sessions, today);
  const current = programMap(meso.program, meso.sessions, today)[overall.week - 1];
  return (
    <StatCard id="home-training" icon={<MesocycleIcon />} title="Training" to={clientProgramPath('mesocycle', meso.id)}
      value={week ? <>{week.done}<span className="text-xl text-muted"> / {week.planned}</span></> : overall.completed}
      caption={week ? 'workouts this week' : 'workouts completed'}>
      {current ? (
        <ul aria-label={`Week ${overall.week}`} className="flex gap-2">
          {current.days.map((day) => <li key={day.id} className="min-w-0 flex-1"><DaySegment state={day.state} /><span className="sr-only">{day.label}: {DAY_STATE_LABELS[day.state]}</span></li>)}
        </ul>
      ) : null}
      <p className="mt-2 truncate text-xs text-muted">{[meso.program.title.trim(), `Week ${overall.week} of ${overall.weekCount}`].filter(Boolean).join(' · ')}</p>
    </StatCard>
  );
}

/** This week's average daily calories against the program's starting goal (a per-week goal isn't stored yet). */
export function CaloriesCard({ clientId, today }: { clientId: string; today: string }) {
  const nutrition = useHomeNutrition(clientId, true, today);
  const daily = useNutrition(clientId);
  if (nutrition.isPending || daily.isPending) return <StatSkeleton label="Loading calories" />;
  const error = nutrition.error ?? daily.error;
  if (error) return <Alert title="Calories unavailable">{nutritionError(error)}</Alert>;
  if (!nutrition.detail.data || !daily.data) return null;
  const goal = nutrition.detail.data.revision.calorie_goal;
  const week = weekCalories(daily.data.entries, monday(today), today);
  const average = week.average;
  return (
    <StatCard id="home-calories" icon={<NutritionIcon />} title="Calories" to="/nutrition" aside
      value={average === null ? null : average.toLocaleString()} unit={average === null ? undefined : 'kcal'}
      caption={average === null ? 'No calories logged this week yet.' : <>daily average this week<span className="block text-xs">{plural(week.days, 'day')} logged</span></>}>
      {goal ? (
        <Ring value={average ?? 0} max={goal} label={average === null ? `Starting goal ${goal.toLocaleString()} calories a day` : `${average.toLocaleString()} of the ${goal.toLocaleString()} calorie starting goal`}>
          <span className="block text-sm font-semibold tabular-nums">{average === null ? '—' : `${Math.round((average / goal) * 100)}%`}</span>
          <span className="block text-[0.6875rem] text-muted">of {goal.toLocaleString()}</span>
        </Ring>
      ) : null}
    </StatCard>
  );
}

/** The latest weekly average weight, its change and a small trend, from the nutrition program. */
export function WeightCard({ clientId, today }: { clientId: string; today: string }) {
  const nutrition = useHomeNutrition(clientId, true, today);
  if (nutrition.isPending) return <StatSkeleton label="Loading weight" />;
  if (nutrition.error) return <Alert title="Weight unavailable">{nutritionError(nutrition.error)}</Alert>;
  const d = nutrition.detail.data;
  if (!d) return null;
  const unit = d.revision.weight_unit;
  const trend = weightTrend(nutritionWeeks(d.revision, d.weights, d.entries, d.today), d.today);
  const format = (value: number) => `${value.toFixed(1)} ${unit}`;
  const since = trend.points[0] ? dayLabel(trend.points[0].from, { month: 'short', day: 'numeric' }) : '';
  return (
    <StatCard id="home-weight" icon={<ProgressIcon />} title="Body weight" to="/progress"
      value={trend.latest ? trend.latest.value.toFixed(1) : null} unit={trend.latest ? unit : undefined}
      caption={!trend.latest ? 'A weekly average shows after 3 weigh-ins in a week.'
        : trend.change === null ? 'weekly average'
        : <>weekly average · <span className="text-text">{trend.change > 0 ? '+' : trend.change < 0 ? '−' : '±'}{Math.abs(trend.change).toFixed(1)} {unit}</span> since week of {since}</>}>
      <Sparkline points={trend.points.map((p) => ({ key: p.from, label: `Week of ${dayLabel(p.from, { month: 'short', day: 'numeric' })}`, value: p.value }))}
        format={format} caption="Weekly average weight" pointHeading="Week" valueHeading="Average weight" />
    </StatCard>
  );
}

// ---------------------------------------------------------------------------------------------
// From your coach

/** The newest shared note from a past meeting (decision 0047), in its own Panel; nothing when there isn't one. */
export function CoachNote({ clientId, timeZone }: { clientId: string; timeZone: string }) {
  const past = usePastMeetings(clientId);
  const meeting = past.data?.pages[0]?.find((m) => m.sharedNotes?.trim());
  const photo = useCoachPhoto(meeting?.coachAvatarPath ?? null);
  const [expanded, setExpanded] = useState(false);
  if (past.error) return <Alert title="Coach notes unavailable">{schedulingError(past.error)}</Alert>;
  if (!meeting) return null;
  const coach = meeting.coachName ?? 'Your coach';
  const note = meeting.sharedNotes!.trim();
  const long = note.length > 240 || note.split('\n').length > 4;
  return (
    <Panel>
      <section aria-labelledby="home-coach-note" className="min-w-0">
        <SectionHeading id="home-coach-note" icon={<NotesIcon />} className="mb-3">From your coach</SectionHeading>
        <div className="flex items-start gap-3">
          <Avatar url={photo.data} name={coach} className="size-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{coach}</p>
            <p className="text-xs text-muted">{meetingLabel(meeting)} · {sessionDay(meeting.startsAt, timeZone)}</p>
            <p id="home-coach-note-text" className={`mt-2 whitespace-pre-wrap break-words text-sm ${long && !expanded ? 'line-clamp-4' : ''}`}>{note}</p>
            {long ? (
              <Button variant="ghost" className="-ml-4 mt-1" aria-expanded={expanded} aria-controls="home-coach-note-text" onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Show less' : 'Show more'}
              </Button>
            ) : null}
          </div>
        </div>
      </section>
    </Panel>
  );
}
