import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CloseIcon, SparkleIcon } from '@/components/icons';
import { IconButton } from '@/components/controls';
import { Panel } from '@/components/ui';
import { parseInline } from '@/domain/assistant/answer';
import { requireSupabase } from '@/lib/supabase';
import { Working } from '@/features/assistant/ArnoldPanel';
import { useClients } from './api';

type Digest = { body: string | null; day: string | null; current: boolean };

/** Asks the `assistant` Edge Function, which writes today's digest once and then serves the saved copy (decision 0109). */
function useDailyDigest() {
  return useQuery({
    queryKey: ['daily-digest'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().functions.invoke<Digest>('assistant', { body: { digest: true } });
      if (error || !data) throw error ?? new Error('No digest');
      return data;
    },
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}

const KEY = 'daily-digest-closed';
// Closing hides that day's briefing in this browser; the next day's shows again.
const closedDay = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

const SEEN_KEY = 'daily-digest-seen';
// The words animate in once per briefing in this browser, so a reload or a return to the page shows it plain.
const seenDay = () => { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } };

const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The briefing is one paragraph. With `animate`, each word enters a beat after the one before it (`.digest-word`). A client's name links to their page. */
function DigestText({ text, animate }: { text: string; animate: boolean }) {
  const clients = useClients().data;
  // Longest names first, so "Maya Chen-Lee" wins over "Maya Chen". The text is matched, not the model's own links.
  const byName = new Map((clients ?? []).map((c) => [c.full_name, c.id]));
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const split = names.length ? new RegExp(`\\b(${names.join('|')})\\b`) : null;
  let n = 0;
  const words = (chunk: string) => chunk.split(/(\s+)/).map((token, j) => !animate || !token.trim()
    ? token
    : <span key={j} className="digest-word" style={{ '--i': n++ } as CSSProperties}>{token}</span>);
  return (
    <p className="text-sm leading-relaxed text-text/60">
      {parseInline(text).map((part, i) => {
        const pieces = (split ? part.text.split(split) : [part.text]).map((chunk, k) => {
          const id = k % 2 ? byName.get(chunk) : undefined;
          return id
            ? <Link key={k} to={`/coach/clients/${id}`} className="transition-colors duration-150 hover:text-gold-fg">{words(chunk)}</Link>
            : <span key={k}>{words(chunk)}</span>;
        });
        const styled = part.bold ? <strong className="font-normal text-text">{pieces}</strong> : pieces;
        return part.href
          ? <Link key={i} to={part.href} className="text-gold-fg underline decoration-1 underline-offset-2 hover:decoration-2">{styled}</Link>
          : <span key={i}>{styled}</span>;
      })}
    </p>
  );
}

/** Arnold's paragraph for today, above the Overview. Before 9am it shows the last one, labelled with its date. */
export function DailyDigest() {
  const digest = useDailyDigest();
  const [closed, setClosed] = useState(closedDay);
  // Closing collapses the card first (the `.reveal` grid-rows transition), then removes it.
  const [closing, setClosing] = useState(false);
  // Read once on mount: the day is saved as seen as soon as the animation starts, and it must finish playing.
  const [seen] = useState(seenDay);
  const day = digest.data?.body ? digest.data.day : null;
  useEffect(() => {
    if (day) try { localStorage.setItem(SEEN_KEY, day); } catch { /* it just animates again next time */ }
  }, [day]);

  // When the waiting line gives way to the text, the box grows from its old height to its new one, once per briefing like the words.
  const box = useRef<HTMLDivElement>(null);
  const height = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const next = el.offsetHeight;
    if (height.current !== null && height.current !== next && day !== seen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.overflow = 'hidden';
      el.animate([{ height: `${height.current}px` }, { height: `${next}px` }], { duration: 400, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
        .onfinish = () => { el.style.overflow = ''; };
    }
    height.current = next;
  });

  if (digest.data && (!digest.data.body || digest.data.day === closed)) return null;
  return (
    <div
      className="reveal"
      data-open={!closing || undefined}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && closing) setClosed(digest.data?.day ?? null); }}
    >
    <div className="min-h-0 overflow-hidden">
    {/* The gap below the card sits inside the collapsing box, so it closes with it. */}
    <div className="pb-6">
    <Panel padding="sm" className="relative">
      {digest.data?.day ? (
        <IconButton
          label="Close daily briefing" size="sm" className="absolute right-1 top-1"
          onClick={() => {
            try { localStorage.setItem(KEY, digest.data!.day!); } catch { /* the briefing just shows again next time */ }
            // With reduced motion there is no transition to wait for.
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setClosed(digest.data!.day);
            else setClosing(true);
          }}
        >
          <CloseIcon />
        </IconButton>
      ) : null}
      <h3 className="-ml-1 mb-1.5 flex items-center gap-1.5 pr-9 text-sm text-gold-fg">
        <span aria-hidden className="inline-flex text-gold-fg"><SparkleIcon /></span>
        {digest.data && !digest.data.current && digest.data.day ? `Daily Briefing · ${shortDate(digest.data.day)}` : 'Daily Briefing'}
      </h3>
      <div ref={box}>
        {digest.isPending ? (
          <Working />
        ) : digest.data?.body ? (
          <DigestText text={digest.data.body} animate={day !== seen} />
        ) : (
          <p className="text-sm text-muted">Today's briefing is unavailable right now.</p>
        )}
      </div>
    </Panel>
    </div>
    </div>
    </div>
  );
}
