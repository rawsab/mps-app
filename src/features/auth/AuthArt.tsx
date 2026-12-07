import { useEffect, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';
import { ArrowUpRightIcon, BellIcon, CalendarIcon, CheckCircleIcon, MesocycleIcon, NutritionIcon, ProgressIcon, ServicesIcon, TodoIcon, TrainingIcon } from '@/components/icons';
import { Sparkline } from '@/components/Sparkline';
import { Badge, SectionTitle } from '@/components/ui';
import { ChangeLabel, DateTile, Meter, Ring, StatCard } from '@/components/widgets';
import { DaySegment } from '@/features/training/DaySegments';

const WEIGHTS = [83.6, 83.3, 83.4, 83.0, 82.8, 82.4].map((value, i) => ({ key: `w${i}`, label: `Week ${i + 1}`, value }));

// The mockup's design width (the window plus the pop-ups that overhang it) and the zoom that fits it in a narrower panel.
const WINDOW_WIDTH = 576;
const STAGE_WIDTH = WINDOW_WIDTH + 64;
// Vertical room the corner pop-ups take above and below the window, and the panel padding, for fitting a short panel.
const STAGE_OVERHANG = 152;
const STAGE_PADDING_Y = 64;
// The card row (a 128px card plus its 12px float) is zoomed so it leaves about 16px above and below it in the band, between 65 and 85% of full size.
const BAND_ROW_HEIGHT = 140;
const BAND_PADDING = 32;

// The sample meeting is always two days from the visitor's own today, in their locale.
function inTwoDays() {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options).format(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { iso: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, weekday: part({ weekday: 'short' }), day: part({ day: 'numeric' }), month: part({ month: 'short' }) };
}

// Phones: one row of small landscape widgets drifts left forever. Each is a miniature of a real client Home widget.
const MOBILE_ROWS = [['week', 'training', 'calories', 'todos', 'meeting', 'weight', 'services']] as const;
// The row is drawn twice, and the track slides by one copy (about 1,900px, wider than any phone or tablet), so the loop never shows a gap or a jump.
const COPIES = 2;
const CARD_BASE = 'art-m-card mr-4 flex h-32 shrink-0 items-center gap-3 rounded-2xl bg-ink/60 p-4 shadow-md shadow-black/20 backdrop-blur-lg';
// Cards are 16rem wide; the weight card is wider so its chart (plus the value labels the Sparkline draws) has room.
const CARD_WIDTH: Partial<Record<(typeof MOBILE_ROWS)[number][number], string>> = { weight: 'w-80', calories: 'w-72' };
const M_TITLE = 'flex items-center gap-1.5 text-xs font-semibold [&_svg]:size-4';

// This week's day columns: done counts for Mon to Sun, with Wednesday as today; later days are dashed outlines.
const WEEK_DONE = [2, 3, 2];
const WEEK_DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function MobileCard({ kind }: { kind: (typeof MOBILE_ROWS)[number][number] }): ReactNode {
  switch (kind) {
    case 'week':
      return (
        <>
          <div className="shrink-0">
            <p className={M_TITLE}><SectionTitle icon={<ProgressIcon />}>This week</SectionTitle></p>
            <p className="mt-1.5 text-4xl font-medium leading-none tabular-nums">62%</p>
            <p className="mt-1 text-xs text-muted">of the plan done</p>
          </div>
          <div className="min-w-0 flex-1 self-end">
            <div className="flex h-10 items-end gap-1">
              {WEEK_DAYS.map((_, i) => (
                <span key={i} className="flex h-full flex-1 items-end">
                  {i < WEEK_DONE.length
                    ? <span className="w-full rounded-t-[3px] bg-chart-bar" style={{ height: `${(WEEK_DONE[i]! / 3) * 100}%`, opacity: i === 2 ? 1 : 0.75 }} />
                    : <span className="h-2 w-full rounded-t-[3px] border border-b-0 border-dashed border-line" />}
                </span>
              ))}
            </div>
            <span className="mt-0.5 block h-px bg-line" />
            <div className="mt-1 flex gap-1">
              {WEEK_DAYS.map((d, i) => <span key={i} className={`flex-1 text-center text-[10px] ${i === 2 ? 'font-semibold text-gold-fg' : 'text-muted'}`}>{d}</span>)}
            </div>
          </div>
        </>
      );
    case 'training':
      return (
        <div className="min-w-0 flex-1">
          <p className={M_TITLE}><SectionTitle icon={<MesocycleIcon />}>Training</SectionTitle></p>
          <p className="mt-1 text-3xl font-medium leading-none tabular-nums">3<span className="text-xl text-muted"> / 4</span></p>
          <p className="mt-1 text-xs text-muted">workouts this week</p>
          <ul className="mt-2 flex gap-1.5">
            {(['completed', 'completed', 'completed', 'next'] as const).map((state, i) => <li key={i} className="flex-1"><DaySegment state={state} /></li>)}
          </ul>
        </div>
      );
    case 'calories':
      return (
        <>
          <div className="min-w-0 flex-1">
            <p className={M_TITLE}><SectionTitle icon={<NutritionIcon />}>Calories</SectionTitle></p>
            <p className="mt-1 text-2xl font-medium leading-none tabular-nums">2,140<span className="ml-1 text-sm text-muted">kcal</span></p>
            <p className="mt-1 text-xs text-muted">daily average this week</p>
          </div>
          <Ring value={2140} max={2400} label="2,140 of 2,400 calories" size="md">
            <span className="block text-base font-medium tabular-nums">89%</span>
            <span className="block text-[0.625rem] text-muted">of 2,400</span>
          </Ring>
        </>
      );
    case 'todos':
      return (
        <div className="min-w-0 flex-1">
          <p className={M_TITLE}><SectionTitle icon={<TodoIcon />}>Your to-dos</SectionTitle></p>
          <ul className="mt-2 grid gap-2.5">
            <li className="flex items-center gap-2.5">
              <span className="text-success [&_svg]:size-4"><CheckCircleIcon /></span>
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-muted">Daily nutrition entry</span></span>
            </li>
            <li className="flex items-center gap-2.5">
              <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4 shrink-0 text-muted/60"><circle cx="12" cy="12" r="9" /></svg>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">Lower body A</span>
                <span className="block truncate text-xs text-muted">Next workout · Week 3</span>
              </span>
            </li>
          </ul>
        </div>
      );
    case 'meeting': {
      const meeting = inTwoDays();
      return (
        <>
          {/* DateTile's corners are fixed at 12px; inside a 16px card with 12px padding the inner corner should be about 4px, so draw a smaller one here. */}
          <div aria-hidden className="flex w-16 shrink-0 flex-col items-center rounded-lg bg-text/5 py-2 leading-tight">
            <span className="text-xs uppercase text-muted">{meeting.weekday}</span>
            <span className="text-2xl font-semibold tabular-nums">{meeting.day}</span>
            <span className="text-xs uppercase text-muted">{meeting.month}</span>
          </div>
          <div className="min-w-0">
            <p className={M_TITLE}><SectionTitle icon={<CalendarIcon />}>Upcoming meeting</SectionTitle></p>
            <p className="mt-1 text-sm font-medium">Weekly check-in</p>
            <p className="text-xs text-muted">9:00 am · in 2 days</p>
          </div>
        </>
      );
    }
    case 'weight':
      return (
        <>
          <div className="shrink-0">
            <p className={M_TITLE}><SectionTitle icon={<ProgressIcon />}>Body weight</SectionTitle></p>
            <p className="mt-1 text-3xl font-medium leading-none tabular-nums">82.4<span className="ml-1 text-base font-medium text-muted">kg</span></p>
            <p className="mt-1.5 flex items-center gap-1.5 whitespace-nowrap text-xs text-muted"><ChangeLabel change={-0.6} label="kg" /> weekly avg</p>
          </div>
          <div className="min-w-0 flex-1">
            <Sparkline points={WEIGHTS} format={(v) => `${v.toFixed(1)} kg`} caption="Weekly average weight" pointHeading="Week" valueHeading="Average weight" labelClassName="w-10 text-[10px]" />
          </div>
        </>
      );
    case 'services':
      return (
        <div className="min-w-0 flex-1">
          <p className={M_TITLE}><SectionTitle icon={<ServicesIcon />}>Your services</SectionTitle></p>
          <ul className="mt-2 grid gap-1.5">
            {['Mesocycle', 'Nutrition'].map((name) => (
              <li key={name} className="flex items-center gap-2 rounded-full bg-text/8 px-3 py-1.5 text-xs font-medium">
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className="text-muted [&_svg]:size-3.5"><ArrowUpRightIcon /></span>
              </li>
            ))}
          </ul>
        </div>
      );
  }
}

// The pop-ups share one look: dark glass over the gold glow.
const POP = 'art-card invisible col-start-1 row-start-1 self-start rounded-card bg-surface/40 p-4 shadow-2xl shadow-black/70 backdrop-blur-2xl';
const POP_TITLE = 'flex items-center gap-2 text-sm font-semibold';

const ROWS = [
  ['Back squat', '4 × 6', '102.5 kg'],
  ['Romanian deadlift', '3 × 8', '90 kg'],
  ['Walking lunge', '3 × 12', '24 kg'],
];

/*
 * Sign-in art panel: black and gold with grain, a product window, and two pop-ups that sit half outside it.
 * Always dark (the .auth-art scope re-applies the dark tokens), whatever theme the form side uses.
 * Fictional data only.
 */
export function AuthArt() {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  // Desktop: the mockup is laid out at one size and zoomed down to fit a narrower or shorter panel.
  const [zoom, setZoom] = useState(1);
  // Phones and tablets: the card row is zoomed to the band's height (the band fills what the form leaves of the screen).
  const [bandZoom, setBandZoom] = useState(1);
  useEffect(() => {
    const el = box.current!;
    const panel = root.current!;
    const float = el.firstElementChild as HTMLElement;
    const fit = () => {
      const current = Number(float.style.zoom) || 1;
      const natural = float.getBoundingClientRect().height / current; // the window's height before zooming
      const headline = panel.querySelector<HTMLElement>('[data-headline]')?.offsetHeight ?? 0;
      const room = panel.clientHeight - headline - STAGE_PADDING_Y;
      setZoom(Math.min(1, el.clientWidth / STAGE_WIDTH, natural ? room / (natural + STAGE_OVERHANG) : 1));
    };
    const fitBand = () => setBandZoom(Math.min(0.85, Math.max(0.65, (band.current!.clientHeight - BAND_PADDING) / BAND_ROW_HEIGHT)));
    fit();
    fitBand();
    const observer = new ResizeObserver(() => {
      fit();
      fitBand();
    });
    observer.observe(panel);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still) return void gsap.set(['.art-window', '.art-row', '.art-card:first-child'], { autoAlpha: 1 });

      // Phones: slide the track by one of its two copies, then repeat.
      gsap.utils.toArray<HTMLElement>('.art-m-row').forEach((row, r) => {
        gsap.to(row, { xPercent: -50, duration: 52, ease: 'none', repeat: -1 });
        // The same index in every copy bobs together, so the loop seam never jumps.
        MOBILE_ROWS[r]!.forEach((_, i) => {
          gsap.to(`.art-m-${r}-${i}`, { y: (i + r) % 2 ? 6 : -6, duration: 2.6 + i * 0.5 + r * 0.4, ease: 'sine.inOut', repeat: -1, yoyo: true });
        });
      });

      gsap.to('.art-blob', { x: 'random(-40, 40)', y: 'random(-40, 40)', duration: 9, ease: 'sine.inOut', repeat: -1, yoyo: true, repeatRefresh: true, stagger: 2 });

      // Everything floats on one beat. The pop-ups sit closer to the viewer, so they travel further (parallax).
      // The float rises for HALF seconds, then falls for HALF. Pop-ups enter and leave only while it falls, so it never lifts them.
      const HALF = 3.4;
      const PERIOD = HALF * 2;
      const float = { duration: HALF, ease: 'sine.inOut', repeat: -1, yoyo: true };
      gsap.to('.art-float', { y: -6, ...float });
      gsap.to('.art-slot', { y: -2, ...float });
      // The first time at or after `t` that a move lasting `d` seconds fits inside a falling half.
      const inFall = (t: number, d: number) => {
        const k = Math.floor(t / PERIOD);
        const start = Math.max(t, k * PERIOD + HALF);
        return start + d > (k + 1) * PERIOD ? (k + 1) * PERIOD + HALF : start;
      };

      // The window enters once and stays. Every part builds in: cards, icons, the ring's arc, counting numbers, day segments, rows.
      const counts = gsap.utils.toArray<HTMLElement>('[data-count]');
      const format = (n: number) => Math.round(n).toLocaleString('en-US');
      counts.forEach((el) => void (el.textContent = format(0)));
      const arc = root.current!.querySelector<SVGCircleElement>('.art-ring circle:last-child')!;
      const [filled, circumference] = arc.getAttribute('stroke-dasharray')!.match(/[\d.]+/g)!; // an attribute set by Ring, as "<filled> <circumference>"
      const arcEnd = `${filled} ${circumference}`;
      gsap.set(arc, { transition: 'none' }); // Ring eases its own arc with CSS; GSAP drives it here

      const tl = gsap
        .timeline()
        .fromTo('.art-window', { autoAlpha: 0, y: 48 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out' })
        .fromTo('.art-head > *', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.1 }, '<0.05')
        .fromTo('.art-window section', { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.6, stagger: 0.14, ease: 'power2.out' }, '<0.1')
        .addLabel('fill', '<0.2')
        .fromTo('.art-window section h2 > span:first-child', { scale: 0 }, { scale: 1, duration: 0.5, stagger: 0.14, ease: 'back.out(2)' }, 'fill')
        .fromTo('.art-window section li', { scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 0.5, stagger: 0.12, ease: 'power2.out' }, 'fill+=0.2')
        .fromTo(arc, { strokeDasharray: `0 ${circumference}` }, { strokeDasharray: arcEnd, duration: 1.5, ease: 'power2.out' }, 'fill+=0.2');
      counts.forEach((el) => {
        const n = { v: 0 };
        tl.to(n, { v: Number(el.dataset.count), duration: 1.5, ease: 'power2.out', onUpdate: () => void (el.textContent = format(n.v)) }, 'fill+=0.2');
      });
      tl.fromTo('.art-lift-head > *', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.1 }, 'fill+=0.5')
        .fromTo('.art-row', { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.12 }, '<0.3');

      // Each corner slot shows one widget at a time, with an empty pause (2 to 4 s) between them.
      // shortcut: gaps are random per build, not per loop; the slots still drift apart because their periods differ.
      gsap.utils.toArray<HTMLElement>('.art-slot').forEach((slot, n) => {
        const tl = gsap.timeline({ repeat: -1 });
        let t = 1.2 + n * 2.1;
        gsap.utils.toArray<HTMLElement>('.art-card', slot).forEach((card) => {
          t = inFall(t + gsap.utils.random(2, 4), 0.7);
          tl.fromTo(card, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'back.out(1.5)' }, t);
          t = inFall(t + 0.7 + gsap.utils.random(2.5, 3.5), 0.4);
          tl.to(card, { autoAlpha: 0, scale: 0.97, duration: 0.4, ease: 'power2.in' }, t);
          t += 0.4;
        });
        // End on a whole float period, so each loop restarts in step with the float.
        tl.set({}, {}, Math.ceil(t / PERIOD) * PERIOD);
      });
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="auth-art absolute inset-0 flex flex-col overflow-hidden px-6 text-text lg:relative lg:h-full lg:justify-center lg:rounded-card lg:px-12 lg:py-8 lg:[@media(min-height:42rem)]:pt-[4.25rem] lg:[@media(min-height:42rem)]:pb-12">
      <div aria-hidden className="art-blob absolute -top-16 -left-16 size-44 rounded-full bg-gold opacity-25 blur-[56px] lg:-top-24 lg:-left-24 lg:size-96 lg:opacity-35 lg:blur-[110px]" />
      <div aria-hidden className="art-blob absolute right-[-3rem] bottom-0 size-52 rounded-full bg-help-gold opacity-30 blur-[64px] lg:right-[-6rem] lg:bottom-1/4 lg:size-[28rem] lg:opacity-40 lg:blur-[120px]" />
      <div aria-hidden className="art-blob absolute bottom-[-4rem] left-1/4 size-40 rounded-full bg-gold opacity-15 blur-[56px] lg:bottom-[-8rem] lg:size-80 lg:opacity-20 lg:blur-[100px]" />

      <div ref={band} aria-hidden className="absolute inset-0 flex flex-col justify-center overflow-hidden lg:hidden">
        <div style={{ zoom: bandZoom }}>
        {MOBILE_ROWS.map((kinds, r) => (
          <div key={r} className={`art-m-row flex w-max ${r ? 'mt-4' : ''}`}>
            {Array.from({ length: COPIES }, (_, copy) =>
              kinds.map((kind, i) => (
                <div key={`${copy}-${kind}`} className={`${CARD_BASE} ${CARD_WIDTH[kind] ?? 'w-64'} art-m-${r}-${i}`}>
                  <MobileCard kind={kind} />
                </div>
              )),
            )}
          </div>
        ))}
        </div>
      </div>

      <div data-headline className="@container relative mx-auto hidden w-full lg:[@media(min-height:42rem)]:block" style={{ maxWidth: WINDOW_WIDTH * zoom }}>
        <h2 className="text-[min(1.875rem,8.2cqw)] font-medium leading-[1.1] tracking-tighter whitespace-nowrap">Your training, nutrition<br />and progress in one place.</h2>
        <p className="mt-4 text-base text-text/70">Your coach's plan, ready when you are.</p>
      </div>

      <div ref={box} className="relative hidden items-start justify-center lg:flex lg:pt-24 lg:pb-14 lg:[@media(min-height:42rem)]:pb-24" aria-hidden>
        <div className="art-float relative shrink-0" style={{ width: WINDOW_WIDTH, zoom }}>
          <div className="art-window invisible rounded-2xl bg-ink/78 p-5 shadow-2xl shadow-black/60 backdrop-blur-xl">
            <div className="art-head flex items-center justify-between">
              <p className="text-base font-semibold">Good morning, Alex</p>
              <Badge size="sm">Week 3 of 8</Badge>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <StatCard id="art-training" icon={<MesocycleIcon />} title="Training" size="sm" value={<><span data-count="3">3</span><span className="text-xl text-muted"> / 4</span></>} caption="workouts this week">
                <ul className="flex gap-2">
                  {(['completed', 'completed', 'completed', 'next'] as const).map((state, i) => <li key={i} className="flex-1"><DaySegment state={state} /></li>)}
                </ul>
              </StatCard>
              <StatCard id="art-calories" icon={<NutritionIcon />} title="Calories" size="sm" aside value={<span data-count="2140">2,140</span>} unit="kcal" caption="daily average">
                <div className="art-ring">
                  <Ring value={2140} max={2400} label="2,140 of 2,400 calories" size="sm">
                    <span className="block text-sm font-semibold tabular-nums"><span data-count="89">89</span>%</span>
                  </Ring>
                </div>
              </StatCard>
            </div>
            <div className="art-lift-head mt-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><SectionTitle icon={<TrainingIcon />}>Lower body A</SectionTitle></h3>
              <Badge size="sm">Today</Badge>
            </div>
            <div className="mt-2 grid gap-1">
              {ROWS.map(([name, sets, load]) => (
                <div key={name} className="art-row invisible grid grid-cols-[1fr_auto_auto] gap-4 rounded-lg bg-surface-raised/40 px-3 py-2 text-sm">
                  <span>{name}</span>
                  <span className="text-muted">{sets}</span>
                  <span className="w-16 text-right tabular-nums">{load}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="art-slot absolute -top-14 -right-8 hidden w-64 lg:grid">
            <div className={POP}>
              <p className={POP_TITLE}><SectionTitle icon={<CheckCircleIcon />}>Session logged</SectionTitle></p>
              <p className="mt-2 text-xs text-muted">Lower body A · 3 of 3 exercises</p>
              <Meter value={3} max={3} label="3 of 3 exercises" className="mt-2" />
              <p className="mt-3 flex items-center gap-2 text-xs text-muted"><ChangeLabel change={2.5} label="kg" /> kg on back squat</p>
            </div>
            <div className={POP}>
              <p className={POP_TITLE}><SectionTitle icon={<BellIcon />}>New from your coach</SectionTitle></p>
              <p className="mt-2 text-xs text-muted">Weigh-in moved to Friday morning. Keep calories steady this week.</p>
              <p className="mt-2 text-xs text-muted/60">2 min ago</p>
            </div>
          </div>

          <div className="art-slot absolute -bottom-24 -left-8 hidden w-64 lg:grid">
            <div className={POP}>
              <p className={POP_TITLE}><SectionTitle icon={<ProgressIcon />}>Body weight</SectionTitle></p>
              <p className="mt-2 text-2xl font-medium tabular-nums">82.4<span className="ml-1 text-base font-medium text-muted">kg</span></p>
              <p className="mb-2 flex items-center gap-2 text-xs text-muted"><ChangeLabel change={-0.6} label="kg" /> since week 1</p>
              <Sparkline points={WEIGHTS} format={(v) => `${v.toFixed(1)} kg`} caption="Weekly average weight" pointHeading="Week" valueHeading="Average weight" />
            </div>
            <div className={POP}>
              <p className={POP_TITLE}><SectionTitle icon={<CalendarIcon />}>Next meeting</SectionTitle></p>
              <div className="mt-3 flex items-center gap-3">
                <DateTile date={inTwoDays().iso} />
                <div className="min-w-0">
                  <p className="text-sm font-medium">Weekly check-in</p>
                  <p className="mt-0.5 text-xs text-muted">9:00 am · Video call</p>
                  <Badge size="sm" className="mt-2">In 2 days</Badge>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
