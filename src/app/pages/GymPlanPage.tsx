import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Play, Dumbbell, RefreshCw, AlertTriangle, ChevronDown, Check, TrendingUp, History, LineChart } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../apiService';
import { useAuth } from '../context/AuthContext';
import { mediaFor, displayName, EXERCISE_MEDIA } from '../lib/exerciseMedia';
import { ExerciseHistory } from '../components/ExerciseHistory';
import { WorkoutSession, SyncPill } from '../components/WorkoutSession';
import { RestBar } from '../components/RestBar';
import { GymOverview } from '../components/GymOverview';
import { setRest } from '../lib/restTimer';
import { SESSION_STATE, markSession } from '../lib/offlineLog';
import { SHORT_NAME, STANDARDS, TIER_BAR, TIER_TEXT, overallRank, rankOf } from '../lib/strengthStandards';
import {
  FitnessRow, MainLiftPlan, AccessoryOption, LoggedSet, MAIN_LIFTS, PLAN_START,
  getPowerbuildingRoutine, planMainLift, planAccessoryOptions, accessorySets, alternativesFor, restLabel,
  nextDayIndex, lastAssignedDay, assignedSessions, missedDays, SESSIONS_PER_WEEK, roundTo, toKg, localToday, workingSets,
} from '../lib/gymPlan';

// Layout rule: left column = where you are (day, week, rank); right column = the session, in order.
// Each exercise shows its picture, its name, and ONE big number. Everything else is smaller or folded away.

const shortDate = (d: string) =>
  new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const weekday = (d: string) =>
  new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

// "Day 2: Powerbuilding Pull + Squats A (Squat & Pull-Up Focus)" -> "Pull + Squats A"
const shortDayName = (name: string) =>
  name.replace(/^Day \d+:\s*/, '').replace(/^Powerbuilding\s+/, '').replace(/\s*\(.*\)\s*$/, '');
const focusOf = (name: string) => name.match(/\(([^)]+)\)/)?.[1] ?? '';

const daysAgo = (d: string | null) => {
  if (!d) return 'never logged';
  const n = Math.round((Date.now() - new Date(d + 'T12:00:00').getTime()) / 86400000);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
};

function weightLabel(plan: MainLiftPlan, lb: number) {
  if (!plan.isPullUp) return `${lb} lb`;
  const added = roundTo(lb - plan.bodyWeightLb, 5);
  return added <= 0 ? 'Bodyweight' : `+${added} lb`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// --- weeks: calendar weeks (Mon-Sun), week 1 = the week the plan started ---
const DAY_MS = 86400000;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (iso: string) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
};
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
const MAX_OFFSET = 1; // one week ahead is projected; further out isn't predicted

function weekOf(monday: Date) {
  const planMonday = mondayOf(PLAN_START);
  const end = addDays(monday, 6);
  const range = monday.getMonth() === end.getMonth()
    ? `${shortDate(isoOf(monday))} – ${end.getDate()}`
    : `${shortDate(isoOf(monday))} – ${shortDate(isoOf(end))}`;
  return { num: Math.round((monday.getTime() - planMonday.getTime()) / (7 * DAY_MS)) + 1, range };
}

function weekInfo(offset: number) {
  const thisMonday = mondayOf(localToday());
  const planMonday = mondayOf(PLAN_START);
  const thisNum = Math.round((thisMonday.getTime() - planMonday.getTime()) / (7 * DAY_MS)) + 1;
  const start = addDays(thisMonday, offset * 7);
  const end = addDays(start, 6);
  const range = start.getMonth() === end.getMonth()
    ? `${shortDate(isoOf(start))} – ${end.getDate()}`
    : `${shortDate(isoOf(start))} – ${shortDate(isoOf(end))}`;
  return { num: thisNum + offset, start: isoOf(start), end: isoOf(end), range, minOffset: -(thisNum - 1) };
}

// Two frames of the movement, cross-faded. Falls back to a dumbbell icon when there is no picture.
function Thumb({ name, size }: { name: string; size: number }) {
  const m = mediaFor(name);
  const box = { width: size, height: size };
  if (!m || !m.dir) {
    return (
      <div style={box} className="shrink-0 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500">
        <Dumbbell size={size / 2.5} />
      </div>
    );
  }
  return (
    <div style={box} className="relative shrink-0 rounded-lg overflow-hidden bg-white border border-white/10">
      <img src={`/exercises/${m.dir}/0.jpg`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover saturate-[.8]" />
      <img src={`/exercises/${m.dir}/1.jpg`} alt={`${name.trim()} movement`} loading="lazy" className="ex-flip absolute inset-0 w-full h-full object-cover saturate-[.8]" />
    </div>
  );
}

// Whole header area is the click target that opens the history panel
function Clickable({ onClick, label, className, children }: { onClick: () => void; label: string; className?: string; children: React.ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      className={`cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 rounded-lg ${className ?? ''}`}
    >
      {children}
    </div>
  );
}

function Details({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group border-t border-white/[0.08] pt-2.5">
      <summary className="list-none cursor-pointer flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 select-none">
        <ChevronDown size={14} className="transition-transform group-open:rotate-180" /> {label}
      </summary>
      <div className="mt-2 space-y-1 text-[13px] text-zinc-400">{children}</div>
    </details>
  );
}

const card = 'rounded-xl border bg-[#141518] p-4 space-y-3 transition-colors';

function MainLiftRow({ plan, selected, onSelect }: { plan: MainLiftPlan; selected: string | null; onSelect: (name: string) => void }) {
  const deload = plan.phase === 'deload';
  const warmups = plan.warmups.map(w => `${!plan.isPullUp && w.lb === 45 ? 'Bar' : weightLabel(plan, w.lb).replace(' lb', '')}×${w.reps}`);
  const mm = mediaFor(plan.name);
  return (
    <li className={`${card} sm:p-5 sm:space-y-4 ${selected === plan.name ? 'border-cyan-400/70' : 'border-cyan-400/25'}`}>
      <Clickable onClick={() => onSelect(plan.name)} label={`Show ${plan.name} history`} className="flex items-center gap-3">
        <Thumb name={plan.name} size={80} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-cyan-300 font-medium">Main lift</div>
          <h3 className="text-lg font-semibold text-white leading-tight" style={{ margin: 0 }}>{displayName(plan.name)}</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            {mm ? `${cap(mm.muscle)} · ` : ''}
            {plan.projected ? 'Projected · ' : ''}
            {deload ? `Deload · cycle ${plan.cycle}` : `Week ${plan.phase} of 4 · cycle ${plan.cycle}`}
          </p>
        </div>
        <LineChart size={18} className={`shrink-0 ${selected === plan.name ? 'text-cyan-300' : 'text-zinc-600'}`} aria-hidden />
      </Clickable>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-black/25 border border-white/[0.08] p-3">
          <span className="text-xs text-zinc-400">Top set</span>
          <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-white leading-none mt-1.5">
            {weightLabel(plan, plan.top.lb)} <span className="text-cyan-300">×{plan.top.reps}</span>
          </div>
          {!plan.isPullUp && <span className="font-mono text-xs text-zinc-500 tabular-nums">{toKg(plan.top.lb).toFixed(1)} kg</span>}
        </div>
        <div className="rounded-lg border border-white/[0.08] p-3">
          <span className="text-xs text-zinc-400">Then back-offs</span>
          <div className="font-mono text-lg sm:text-xl font-semibold tabular-nums text-zinc-100 leading-none mt-2">
            {plan.backoff.sets}×{plan.backoff.reps}
            <span className="text-zinc-400 text-sm"> @ {weightLabel(plan, plan.backoff.lb)}</span>
          </div>
          {!plan.isPullUp && <span className="font-mono text-xs text-zinc-500 tabular-nums">{toKg(plan.backoff.lb).toFixed(1)} kg</span>}
        </div>
      </div>

      <div>
        <span className="text-xs text-zinc-400">Warm up first</span>
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {warmups.map((w, i) => (
            <span key={i} className="px-2 py-1 rounded-md bg-white/[0.05] font-mono text-xs text-zinc-200 tabular-nums">{w}</span>
          ))}
        </div>
      </div>

      <p className="text-[13px] text-zinc-300">
        {deload
          ? 'Deload week: keep every rep fast and easy.'
          : `Leave about 1 rep in the tank. Miss the top set? Do ${plan.backoff.sets - 1} back-offs instead of ${plan.backoff.sets}.`}
      </p>

      <Details label="Rest times and notes">
        <div>Between warm-ups <b className="text-zinc-200 font-medium">{plan.rest.warmups}</b></div>
        <div>Last warm-up → top set <b className="text-zinc-200 font-medium">{plan.rest.toTop}</b></div>
        <div>Top set → first back-off <b className="text-zinc-200 font-medium">{plan.rest.toBackoff}</b></div>
        <div>Between back-offs <b className="text-zinc-200 font-medium">{plan.rest.backoffs}</b></div>
        <div className="pt-1 tabular-nums">
          Est. max {Math.round(plan.estMaxLb)} lb
          {plan.isPullUp && ` (incl. ${Math.round(plan.bodyWeightLb)} lb bodyweight)`}
          {plan.lastTop && ` · last top set ${Math.round(plan.lastTop.lb)}×${plan.lastTop.reps} (${shortDate(plan.lastTop.date)})`}
        </div>
        <div>{plan.reason}</div>
        <div className="text-zinc-500">Mark warm-ups as warm-up sets in Jefit.</div>
      </Details>
    </li>
  );
}

function AccessoryRow({ options, selected, onSelect }: { options: AccessoryOption[]; selected: string | null; onSelect: (name: string) => void }) {
  // Opens on the option done most recently; tap another to swap
  const start = options.reduce((best, o, i) => ((o.lastDate ?? '') > (options[best].lastDate ?? '') ? i : best), 0);
  const [index, setIndex] = useState(start);
  const o = options[Math.min(index, options.length - 1)];
  const p = o.plan;
  const mm = mediaFor(p.name);
  const active = selected !== null && options.some(x => x.plan.name === selected);
  return (
    <li className={`${card} ${active ? 'border-cyan-400/60' : 'border-white/[0.08]'}`}>
      <Clickable onClick={() => onSelect(p.name)} label={`Show ${displayName(p.name)} history`} className="flex items-center gap-3">
        <Thumb name={p.name} size={64} />
        <div className="min-w-0 flex-1">
          {mm && <div className="text-xs text-zinc-400">{cap(mm.muscle)}</div>}
          <h3 className="text-[15px] font-semibold text-white leading-snug" style={{ margin: 0 }}>{displayName(p.name)}</h3>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-xl font-semibold tabular-nums text-white leading-none">
            {p.lb !== null ? `${o.estimated ? '~' : ''}${p.lb}` : '—'}
            <span className="text-xs font-normal text-zinc-400"> lb</span>
          </div>
          <div className="font-mono text-[13px] text-cyan-300 tabular-nums mt-1">{p.sets}×{p.repLow}–{p.repHigh}</div>
        </div>
      </Clickable>

      <p className="text-[13px] text-zinc-300">{p.note}</p>

      {options.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500 mr-1">Swap for</span>
          {options.map((opt, i) => (
            <button
              key={opt.plan.name}
              onClick={() => { setIndex(i); if (active) onSelect(opt.plan.name); }}
              className={`px-2.5 py-1 rounded-md text-xs border cursor-pointer transition-colors ${
                i === index ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200' : 'border-white/10 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {displayName(opt.plan.name)}
            </button>
          ))}
        </div>
      )}

      <Details label="Rest and last session">
        <div>Rest <b className="text-zinc-200 font-medium">{restLabel(p.restSec)}</b> between sets</div>
        <div className="tabular-nums">
          Last done {daysAgo(o.lastDate)}
          {p.last && ` · ${p.last.sets.map(s => `${Math.round(s.lb)}×${s.reps}`).join(', ')}`}
        </div>
      </Details>
    </li>
  );
}

// Past weeks: show what was actually logged, not what was prescribed
interface Logged { name: string; date: string; sets: LoggedSet[] }

function ReviewRow({ exercise, entry, selected, onSelect }: {
  exercise: string; entry: Logged | null; selected: string | null; onSelect: (name: string) => void;
}) {
  const name = entry?.name ?? exercise;
  const top = entry ? entry.sets.reduce((b, s) => (s.lb > b.lb || (s.lb === b.lb && s.reps > b.reps) ? s : b), entry.sets[0]) : null;
  const mm = mediaFor(name);
  return (
    <li className={`${card} ${selected === name ? 'border-cyan-400/60' : 'border-white/[0.08]'}`}>
      <Clickable onClick={() => onSelect(name)} label={`Show ${displayName(name)} history`} className="flex items-center gap-3">
        <Thumb name={name} size={64} />
        <div className="min-w-0 flex-1">
          {mm && <div className="text-xs text-zinc-400">{cap(mm.muscle)}</div>}
          <h3 className="text-[15px] font-semibold text-white leading-snug" style={{ margin: 0 }}>{displayName(name)}</h3>
          <div className="text-xs text-zinc-500">{entry ? weekday(entry.date) : 'Not logged this week'}</div>
        </div>
        {top && (
          <div className="shrink-0 text-right">
            <div className="font-mono text-xl font-semibold tabular-nums text-white leading-none">
              {Math.round(top.lb)}<span className="text-xs font-normal text-zinc-400"> lb</span>
            </div>
            <div className="font-mono text-[13px] text-cyan-300 tabular-nums mt-1">×{top.reps} top</div>
          </div>
        )}
      </Clickable>
      {entry && (
        <div className="flex flex-wrap gap-1.5">
          {entry.sets.map((s, i) => (
            <span key={i} className="px-2 py-1 rounded-md bg-white/[0.05] font-mono text-xs text-zinc-200 tabular-nums">{Math.round(s.lb)}×{s.reps}</span>
          ))}
        </div>
      )}
    </li>
  );
}

const RANK_LIFTS = Object.keys(STANDARDS);

function RankCard({ ranks, bodyWeightLb }: { ranks: { name: string; est: number | null }[]; bodyWeightLb: number }) {
  const rows = ranks.map(r => ({ ...r, rank: r.est ? rankOf(r.name, r.est / bodyWeightLb) : null }));
  const overall = overallRank(rows.map(r => r.rank));
  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#141518] p-4 space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-zinc-400">Strength rank</span>
        {overall && <span className={`text-sm font-semibold ${overall.tier >= 0 ? TIER_TEXT[overall.tier] : 'text-zinc-400'}`}>{overall.name}</span>}
      </div>
      <div className="space-y-3">
        {rows.map(r => (
          <div key={r.name}>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-zinc-200">{SHORT_NAME[r.name]}</span>
              {r.rank ? (
                <span className="font-mono text-xs tabular-nums text-zinc-400">
                  <span className={r.rank.tier >= 0 ? TIER_TEXT[r.rank.tier] : ''}>{r.rank.name}</span> · {r.rank.ratio.toFixed(2)}×
                </span>
              ) : <span className="text-xs text-zinc-600">no data</span>}
            </div>
            <div className="h-1.5 rounded-full bg-white/[0.07] mt-1.5 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-700 ${r.rank && r.rank.tier >= 0 ? TIER_BAR[r.rank.tier] : 'bg-zinc-600'}`}
                style={{ width: `${Math.round((r.rank?.progress ?? 0) * 100)}%` }}
              />
            </div>
            {r.rank?.next && r.est && (
              <div className="font-mono text-[11px] text-zinc-500 tabular-nums mt-1">
                +{Math.max(1, Math.ceil(r.rank.next.ratio * bodyWeightLb - r.est))} lb to {r.rank.next.name}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// One perpetual timeline instead of a week toggle + day list: every session you have done (with its date),
// then what is coming. Pick any card to see what you did, or the plan for it.
interface StripItem { key: string; kind: 'done' | 'upcoming' | 'missed'; day: number; date?: string; offset: 0 | 1; k: number; weekNum: number; weekRange: string }

function SessionStrip({ items, selectedKey, onSelect }: { items: StripItem[]; selectedKey: string; onSelect: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const centre = (key: string, smooth: boolean) => {
    const c = box.current;
    const el = c?.querySelector<HTMLElement>(`[data-key="${key}"]`);
    if (c && el) c.scrollTo({ left: el.offsetLeft - c.clientWidth / 2 + el.clientWidth / 2, behavior: smooth ? 'smooth' : 'auto' });
  };
  // open centred on what is next
  const first = useRef(true);
  useEffect(() => {
    if (first.current && items.length) { first.current = false; centre(selectedKey, false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const thisWeekNum = weekInfo(0).num;
  const today = localToday();
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-zinc-500">Your sessions · swipe through time</span>
        {selectedKey !== 'f:0' && (
          <button onClick={() => { onSelect('f:0'); centre('f:0', true); }} className="text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer">Jump to next up</button>
        )}
      </div>
      <div ref={box} className="flex items-stretch gap-2 overflow-x-auto pb-2 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((it, i) => {
          const newWeek = i === 0 || items[i - 1].weekNum !== it.weekNum;
          const done = it.kind === 'done';
          const isNext = it.kind === 'upcoming' && it.k === 0;
          const active = it.key === selectedKey;
          const label = done ? (it.date === today ? 'Today' : weekday(it.date!)) : isNext ? 'Up next' : it.offset > 0 ? 'Next week' : 'Later this week';
          const projected = it.kind === 'upcoming' && it.offset > 0;
          const day = routine.days.find(d => Number(d.day_index) === it.day)!;
          return (
            <div key={it.key} className="contents">
              {newWeek && (
                <div className="shrink-0 flex flex-col justify-center pl-2 pr-1 text-[11px] text-zinc-500 whitespace-nowrap">
                  <span className={`font-medium ${it.weekNum === thisWeekNum ? 'text-cyan-300' : 'text-zinc-300'}`}>Week {it.weekNum}</span>
                  <span>{it.weekRange}</span>
                  {it.weekNum === thisWeekNum && <span className="text-cyan-300/80">this week</span>}
                </div>
              )}
              {it.kind === 'missed' ? (
                <div data-key={it.key} className="shrink-0 w-[8.25rem] rounded-xl border border-dashed border-red-400/50 bg-red-500/[0.07] p-3 text-left">
                  <span className="text-[11px] text-red-300 font-medium">Missed</span>
                  <div className="mt-1.5 text-[13px] font-semibold text-red-200/90 leading-tight">{shortDayName(day.name)}</div>
                  <div className="mt-1 text-[11px] text-red-300/70">Day {it.day}</div>
                </div>
              ) : (
              <button
                data-key={it.key}
                onClick={() => { onSelect(it.key); centre(it.key, true); }}
                aria-current={active}
                className={`snap-center shrink-0 w-[8.25rem] rounded-xl border p-3 text-left cursor-pointer transition-colors ${
                  active ? 'border-cyan-400/60 bg-cyan-400/[0.08]' : 'border-white/[0.08] bg-[#141518] hover:bg-white/[0.04]'
                } ${projected ? 'border-dashed' : ''}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-[11px] whitespace-nowrap ${isNext ? 'text-cyan-300 font-medium' : 'text-zinc-500'}`}>{label}</span>
                  {done && <Check size={13} className="text-emerald-300 shrink-0" />}
                  {isNext && <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" aria-hidden />}
                </div>
                <div className="mt-1.5 text-[13px] font-semibold text-white leading-tight">{shortDayName(day.name)}</div>
                <div className="mt-1 text-[11px] text-zinc-500">Day {it.day}{projected ? ' · projected' : ''}</div>
              </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// The routine lives in code only (gymPlan.ts); the old tracker's saved copy is ignored
const routine = getPowerbuildingRoutine();

// Desktop (>= 1024px) gets the read-only overview (GymOverview); phones keep the plan + logging view
const DESKTOP_QUERY = '(min-width: 1024px)';
function useIsDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const on = () => setDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desktop;
}

export function GymPlanPage() {
  const { isAdmin, isLoading: authLoading } = useAuth();
  const desktop = useIsDesktop();
  const [history, setHistory] = useState<Record<string, FitnessRow[]>>({});
  const [bodyWeightLb, setBodyWeightLb] = useState(160);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // The workout screen is its own history entry, so the phone's Back goes to the plan view (and the rest timer
  // and unfinished workout stay) instead of leaving /gym. It also survives a reload.
  const navigate = useNavigate();
  const location = useLocation();
  const logging = (location.state as { peakLogging?: boolean } | null)?.peakLogging === true;
  const setLogging = (on: boolean) => {
    if (on) navigate(location.pathname + location.search, { state: { peakLogging: true } });
    else if (logging) navigate(-1);
  };
  const toggleSelected = (name: string) => setSelected(cur => (cur === name ? null : name));

  const load = async () => {
    setLoading(true);
    try {
      const names = new Set<string>([...MAIN_LIFTS, ...RANK_LIFTS, 'Body Weight', SESSION_STATE]);
      routine.days.forEach(d => d.exercises.forEach(e => { names.add(e.name); alternativesFor(e.name).forEach(a => names.add(a)); }));
      // Last good copy of each exercise's history, so the plan still opens with no signal
      let cache: Record<string, FitnessRow[]> = {};
      try { cache = JSON.parse(localStorage.getItem('peak_history_cache') || '{}'); } catch { /* ignore */ }
      const fresh: Record<string, FitnessRow[]> = {};
      const entries = await Promise.all([...names].map(async name => {
        try {
          const rows = (await apiService.fetchFitnessHistory(name)) as FitnessRow[];
          fresh[name] = rows;
          return [name, rows] as const;
        } catch {
          return [name, cache[name] ?? ([] as FitnessRow[])] as const;
        }
      }));
      try { localStorage.setItem('peak_history_cache', JSON.stringify({ ...cache, ...fresh })); } catch { /* storage full */ }
      const map = Object.fromEntries(entries);
      const weights = (map['Body Weight'] || []).filter(r => /^\d{4}-/.test(r.workout_date))
        .sort((a, b) => a.workout_date.localeCompare(b.workout_date));
      const lastWeight = Number(weights[weights.length - 1]?.one_rep_max_lbs);
      if (lastWeight > 0) setBodyWeightLb(lastWeight);
      setHistory(map);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // "Resume" only when today's session has at least one ticked set; an opened-but-empty one is just a fresh start
  const [, bumpSession] = useState(0);
  // The cloud marker (__SESSION_STATE__, written by Finish and by the first ticked set) is the source of truth, so
  // every device agrees. Without a marker (older days): this device's saved draft, then the fallback that today
  // already has sets in the cloud from this app and Finish was not pressed on this device.
  const hasActiveSession = (() => {
    try {
      const today = localToday();
      const marker = (history[SESSION_STATE] || []).find(r => r.workout_date.slice(0, 10) === today)?.raw_logs;
      if (marker === 'finished') return false;
      if (marker === 'open') return true;
      const a = JSON.parse(localStorage.getItem('peak_active_session') || 'null');
      if (a && a.v === 2 && a.date === today && Object.values<any>(a.drafts || {}).some(d => d.sets?.some((x: any) => x.done))) return true;
      if (localStorage.getItem('peak_finished_date') === today) return false;
      return Object.values(history).some(rows => rows.some(r => r.workout_date.slice(0, 10) === today && (r as any).source !== 'jefit' && r.exercise_name !== 'Body Weight' && !r.exercise_name.startsWith('__') && !!r.raw_logs));
    } catch { return false; }
  })();
  // Ticked sets are saved to the cloud straight away, so today would look like a finished session and the page
  // would jump to the next day (and re-plan from today's partial sets). While a workout is unfinished, plan as if
  // today has not happened yet; the session itself still gets the full history.
  const planHistory = useMemo(() => {
    if (!hasActiveSession) return history;
    const today = localToday();
    return Object.fromEntries(Object.entries(history).map(([n, rows]) => [n, rows.filter(r => r.workout_date.slice(0, 10) !== today)]));
  }, [history, hasActiveSession]);

  const nextDay = useMemo(() => nextDayIndex(planHistory), [planHistory]);
  const lastDay = useMemo(() => lastAssignedDay(planHistory), [planHistory]);
  const sessions = useMemo(() => {
    const planStart = isoOf(mondayOf(PLAN_START));
    return assignedSessions(planHistory).filter(x => x.date >= planStart);
  }, [planHistory]);

  // The timeline: sessions done so far (by date), then the next ones. Sessions still due this calendar week use
  // this week's numbers; the ones after that use next week's projection.
  const thisWeek = weekInfo(0);
  const strip = useMemo<StripItem[]>(() => {
    // A skipped day takes its slot in the week: it shows as missed and is not due again this week
    const missed = missedDays(sessions, routine.days.length);
    const items: StripItem[] = [];
    sessions.forEach((x, i) => {
      const w = weekOf(mondayOf(x.date));
      missed.filter(m => m.date === x.date && i > 0).forEach(m => items.push({ key: `m:${m.date}:${m.day}`, kind: 'missed', day: m.day, date: m.date, offset: 0, k: -1, weekNum: w.num, weekRange: w.range }));
      items.push({ key: `p:${x.date}:${x.day}`, kind: 'done', day: x.day, date: x.date, offset: 0, k: -1, weekNum: w.num, weekRange: w.range });
    });
    const inThisWeek = (d: string) => d >= thisWeek.start && d <= thisWeek.end;
    const usedThisWeek = sessions.filter(x => inThisWeek(x.date)).length + missed.filter(m => inThisWeek(m.date)).length;
    const remaining = Math.max(0, routine.days.length - usedThisWeek);
    for (let k = 0; k < remaining + routine.days.length; k++) {
      const offset: 0 | 1 = k < remaining ? 0 : 1;
      const w = weekInfo(offset);
      items.push({ key: `f:${k}`, kind: 'upcoming', day: ((nextDay - 1 + k) % routine.days.length) + 1, offset, k, weekNum: w.num, weekRange: w.range });
    }
    return items;
  }, [sessions, nextDay, thisWeek.start, thisWeek.end]);

  const cur = strip.find(x => x.key === selectedKey) ?? strip.find(x => x.key === 'f:0')!;
  const dayIndex = cur.day;
  const weekOffset = cur.kind === 'upcoming' ? cur.offset : 0;
  const day = routine.days.find(d => d.day_index === String(dayIndex)) ?? routine.days[0];
  const doneSession = cur.kind === 'done' ? { date: cur.date!, day: cur.day } : null;
  const showDone = !!doneSession;
  const reviewing = showDone;
  const range = doneSession ? { start: doneSession.date, end: doneSession.date } : { start: '', end: '' };

  const plans = useMemo(() => reviewing ? [] : day.exercises.map(ex =>
    MAIN_LIFTS.includes(ex.name)
      ? planMainLift(ex.name, planHistory[ex.name] || [], bodyWeightLb,
          // The plan already moves on to the next week once this lift's sessions for this week are logged,
          // so next week's numbers need projecting only while this week is still open for the lift
          weekOffset > 0 && (planHistory[ex.name] || []).filter(r => r.workout_date.slice(0, 10) >= thisWeek.start && r.workout_date.slice(0, 10) <= thisWeek.end).length < SESSIONS_PER_WEEK)
      : planAccessoryOptions(ex.name, planHistory, accessorySets(day.day_index, ex.name, ex.setcount), ex.timer, day.exercises.map(e => e.name))
  ), [day, planHistory, bodyWeightLb, weekOffset, reviewing, thisWeek.start, thisWeek.end]);

  // What was logged for each of this day's exercises (or its swaps) during the viewed week
  const logged = useMemo<(Logged | null)[]>(() => !reviewing ? [] : day.exercises.map(ex => {
    const found: Logged[] = [];
    [ex.name, ...alternativesFor(ex.name)].forEach(n => {
      (history[n] || []).forEach(r => {
        const d = r.workout_date.slice(0, 10);
        if (d >= range.start && d <= range.end) {
          const sets = workingSets(r);
          if (sets.length) found.push({ name: n, date: d, sets });
        }
      });
    });
    return found.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  }), [day, history, range.start, range.end, reviewing]);

  const rankInputs = useMemo(() => RANK_LIFTS.map(name => {
    const rows = history[name] || [];
    let est: number | null = null;
    if (MAIN_LIFTS.includes(name)) {
      est = planMainLift(name, rows, bodyWeightLb)?.estMaxLb ?? null;
    } else {
      const latest = rows.filter(r => /^\d{4}-/.test(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
        .sort((a, b) => a.workout_date.localeCompare(b.workout_date)).pop();
      est = latest ? Number(latest.one_rep_max_lbs) : null;
    }
    return { name, est };
  }), [history, bodyWeightLb]);

  const totalSets = reviewing
    ? logged.reduce((s, l) => s + (l?.sets.length ?? 0), 0)
    : plans.reduce((sum, p) => (p === null ? sum : sum + (Array.isArray(p) ? p[0].plan.sets : 1 + p.backoff.sets)), 0);
  const doneCount = logged.filter(Boolean).length;

  // Everything you could add to a workout on top of the plan
  const extraNames = useMemo(() => {
    const all = new Set<string>(Object.keys(EXERCISE_MEDIA));
    routine.days.forEach(d => d.exercises.forEach(e => { all.add(e.name.trim()); alternativesFor(e.name).forEach(a => all.add(a.trim())); }));
    return [...all].filter(n => !n.startsWith('__')).sort();
  }, []);
  const canLog = !desktop && isAdmin && cur.kind === 'upcoming' && (cur.k === 0 || cur.offset === 0) && !loading;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await apiService.syncJefit();
      toast.success(res.message || 'Synced from Jefit.');
      await load();
    } catch (e: any) {
      toast.error(e.message || 'Jefit sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const ghost = 'text-xs text-zinc-300 border border-white/10 rounded-lg px-2.5 sm:px-3 py-1.5 hover:bg-white/[0.06] flex items-center gap-1.5 cursor-pointer whitespace-nowrap';

  return (
    <div className={`flex-1 flex flex-col text-white animate-fade-in bg-[#0d0e10] ${canLog && !logging ? 'pb-32' : 'pb-10'}`}>
      <style>{`
        @keyframes exflip { 0%, 35% { opacity: 0 } 50%, 85% { opacity: 1 } 100% { opacity: 0 } }
        .ex-flip { animation: exflip 2s ease-in-out infinite }
        details > summary::-webkit-details-marker { display: none }
        @keyframes panelIn { from { opacity: 0; transform: translateX(24px) } to { opacity: 1; transform: none } }
        @keyframes sheetIn { from { opacity: 0; transform: translateY(40px) } to { opacity: 1; transform: none } }
        .panel-in { animation: sheetIn 240ms cubic-bezier(.2,.8,.2,1) }
        @media (min-width: 1280px) { .panel-in { animation: panelIn 280ms cubic-bezier(.2,.8,.2,1) } }
        @media (prefers-reduced-motion: reduce) { .ex-flip { animation: none; opacity: 0 } .panel-in { animation: none } }
      `}</style>

      <header className="sticky top-0 z-30 bg-[#0d0e10]/95 border-b border-white/[0.08] px-5 lg:px-10 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-sm bg-cyan-400" aria-hidden />
          <span className="text-[15px] font-semibold tracking-tight">Peak</span>
          <span className="hidden sm:inline text-xs text-zinc-500">Powerbuilding plan</span>
        </div>
        <nav className="flex items-center gap-2">
          {isAdmin && !logging && <span className="hidden sm:block"><SyncPill /></span>}
          {isAdmin && (
            <button onClick={handleSync} disabled={syncing} className={`${ghost} disabled:opacity-50`}>
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} /> <span className="hidden sm:inline">Sync Jefit</span>
            </button>
          )}
          <Link to="/fitness" className={ghost}><TrendingUp size={13} /> <span className="hidden sm:inline">Progress</span></Link>
          <Link to="/gym/tracker" className={ghost}><History size={13} /> <span className="hidden sm:inline">Classic tracker</span></Link>
        </nav>
      </header>

      {desktop ? (
        <GymOverview history={history} planHistory={planHistory} bodyWeightLb={bodyWeightLb} routine={routine} nextDay={nextDay} loading={loading} />
      ) : (<>
      <div className={`px-5 lg:px-10 py-6 lg:py-10 w-full mx-auto flex flex-col lg:grid lg:grid-cols-[19rem_1fr] gap-6 lg:gap-12 lg:items-start transition-[max-width] duration-300 ${
        selected ? 'max-w-6xl xl:max-w-[96rem] xl:grid-cols-[17rem_minmax(0,1fr)_27rem] xl:gap-8' : 'max-w-6xl'
      }`}>
        {!loading && !logging && (
          <div className="lg:col-span-full min-w-0">
            <SessionStrip items={strip} selectedKey={cur.key} onSelect={key => { setSelectedKey(key); setSelected(null); }} />
          </div>
        )}

        {/* LEFT: where am I */}
        <aside className={`space-y-6 lg:sticky lg:top-20 ${logging ? 'hidden lg:block' : ''}`}>
          <div>
            <span className="text-xs font-medium text-cyan-300">
              {showDone && doneSession ? `Done ${daysAgo(doneSession.date)}` : cur.k === 0 ? 'Up next' : cur.offset > 0 ? 'Next week · projected' : 'Coming up'} · Day {day.day_index} of {routine.days.length}
            </span>
            <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight leading-[1.1] text-white" style={{ margin: '0.5rem 0 0' }}>{shortDayName(day.name)}</h1>
            <p className="text-sm text-zinc-300 mt-2">{focusOf(day.name)}</p>
            {!loading && (
              <p className="text-[13px] text-zinc-400 mt-3 tabular-nums">
                {reviewing
                  ? `${doneCount} of ${day.exercises.length} exercises logged · ${totalSets} working sets`
                  : `${day.exercises.length} exercises · ${totalSets} working sets`}
              </p>
            )}
            {lastDay.date && !showDone && cur.k === 0 && (
              <p className="text-xs text-zinc-500 mt-1">Last workout {shortDate(lastDay.date)} (Day {lastDay.day})</p>
            )}
          </div>

          {!loading && <div className="hidden lg:block"><RankCard ranks={rankInputs} bodyWeightLb={bodyWeightLb} /></div>}

          {!authLoading && !isAdmin && (
            <a href="/login?next=/gym" className="flex items-center gap-2 text-xs text-amber-200/90 hover:text-amber-100">
              <AlertTriangle size={14} className="shrink-0" /> Log in to sync from Jefit
            </a>
          )}
        </aside>

        {/* RIGHT: what to do (or what you did), in order */}
        <main className="min-w-0">
          {loading ? (
            <p className="text-sm text-zinc-500">Loading your history…</p>
          ) : logging && canLog ? (
            <WorkoutSession
              key={day.id}
              dayId={day.id}
              dayName={shortDayName(day.name)}
              plans={plans}
              extraNames={extraNames}
              history={history}
              bodyWeightLb={bodyWeightLb}
              onExit={() => setLogging(false)}
              onFinished={() => { void load(); }}
              historyOpen={selected}
              onHistory={setSelected}
            />
          ) : reviewing ? (
            <ol className="space-y-3">
              {day.exercises.map((ex, i) => (
                <ReviewRow key={`${day.id}-${range.start}-${i}`} exercise={ex.name} entry={logged[i]} selected={selected} onSelect={toggleSelected} />
              ))}
            </ol>
          ) : (
            <ol className="space-y-3">
              {plans.map((p, i) =>
                p === null ? (
                  <li key={i} className="rounded-xl border border-white/[0.08] px-4 py-3 text-[13px] text-zinc-400">
                    <span className="font-medium text-zinc-200">{day.exercises[i].name}</span>: no history yet. Log a session in Jefit and sync.
                  </li>
                ) : Array.isArray(p) ? (
                  <AccessoryRow key={`${day.id}-${i}`} options={p} selected={selected} onSelect={toggleSelected} />
                ) : (
                  <MainLiftRow key={`${day.id}-${i}`} plan={p} selected={selected} onSelect={toggleSelected} />
                )
              )}
            </ol>
          )}
        </main>

        {!loading && <div className="lg:hidden"><RankCard ranks={rankInputs} bodyWeightLb={bodyWeightLb} /></div>}

        {selected && (
          <ExerciseHistory
            name={selected}
            rows={history[selected] || []}
            bodyWeightRows={history['Body Weight'] || []}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
      {canLog && !logging && hasActiveSession && <RestBar raised />}
      {canLog && !logging && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0d0e10]/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-md flex flex-col items-stretch gap-1.5">
            <button
              onClick={() => { setSelected(null); setLogging(true); }}
              style={{ color: '#0f172a' }}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-400 py-3.5 text-base font-semibold cursor-pointer hover:bg-cyan-300"
            >
              <Play size={17} /> {hasActiveSession ? 'Resume workout' : 'Start workout'} · {shortDayName(day.name)}
            </button>
            {hasActiveSession && (
              <button
                onClick={() => { if (window.confirm('Discard the unfinished workout? Sets you already ticked stay saved.')) { markSession(localToday(), 'finished'); setHistory(h => ({ ...h, [SESSION_STATE]: [{ exercise_name: SESSION_STATE, workout_date: localToday(), raw_logs: 'finished' }] })); try { localStorage.removeItem('peak_active_session'); localStorage.setItem('peak_finished_date', localToday()); } catch { /* ignore */ } setRest(null); bumpSession(n => n + 1); } }}
                className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer py-1"
              >
                Discard unfinished workout
              </button>
            )}
          </div>
        </div>
      )}
      </>)}
    </div>
  );
}
