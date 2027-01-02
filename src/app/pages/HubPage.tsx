import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { KanbanSquare, Utensils, Dumbbell, Scale, Check, Footprints, Flame, Timer, Pause, Sparkles, TrendingUp, TrendingDown, Minus, Users } from 'lucide-react';
import { useAuth, type Section } from '../context/AuthContext';
import { apiService } from '../../apiService';
import { useTrack, useFood, startSync, toggleTaskDone, earnedPts, taskPts, type TrackState, type Cat, type Task, type Burn } from '../lib/trackStore';
import { Glass, Label, Big, PanelHead, Ring, Spark, Bars, Meter, Delta, Empty, ACC, fade, num } from '../components/appkit';
import { ShoppingStrip, TripLink } from '../components/shopkit';
import { ThemeLink } from '../components/ThemeLink';
import { useStrengthTrend, TREND_SESSIONS, type Dir, type LiftTrend, type StrengthTrend } from '../lib/liftTrend';
import { computeTargets, sum, todayKey, addDays, ymd, parseYmd, activeFor, dayFraction, weighInsFromFitness, type Weigh } from '../lib/food';

// Personal "super app" hub at /app. Shows the sections the person has; with just one, /app goes straight to it.
// Phone (<1024px): greeting, live timer, a compact hero strip, one tile per sub-app with a mini chart, and the next tasks.
// Desktop: a control center: greeting header, hero row (points, kcal ring, weight, focus time), then live panels
// (Organizer timer + up next, Food macros, Body activity, Gym sessions + strength trend), each linking into its sub-app.
// Panels are 3 columns at lg and 4 at 2xl (Organizer + Food, then Body + Gym, each half width with an inner split).

const fmtDur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const fmtClock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };


const CATS: Record<Cat, { label: string; bar: string; dot: string }> = {
  work: { label: 'Work', bar: 'bg-sky-400', dot: 'bg-sky-400' },
  learn: { label: 'Learning', bar: 'bg-gold-400', dot: 'bg-gold-400' },
  life: { label: 'Personal', bar: 'bg-mint-400', dot: 'bg-mint-400' },
};
const CAT_KEYS = Object.keys(CATS) as Cat[];

const lastDays = (n: number, today = todayKey()) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
const daysAgo = (day: string, today: string) => Math.round((parseYmd(today).getTime() - parseYmd(day).getTime()) / 86400000);
const agoText = (n: number) => (n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`);

// Time tracked today per category: saved entries clipped to today, plus the running (or paused) timer stretch.
function todayByCat(s: TrackState, at: number): Record<Cat, number> {
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  const from = d.getTime(), to = from + 86400000;
  const out: Record<Cat, number> = { work: 0, learn: 0, life: 0 };
  for (const e of Object.values(s.entries)) out[e.cat] = (out[e.cat] || 0) + Math.max(0, Math.min(e.end, to) - Math.max(e.start, from));
  const t = s.timer.timer;
  if (t) out[t.cat] = (out[t.cat] || 0) + t.acc + (t.since ? at - t.since : 0);
  return out;
}

// Story points earned per day (pointed tasks completed that day) for the last n days, oldest first.
function ptsByDay(s: TrackState, n: number): { day: string; pts: number }[] {
  const by: Record<string, number> = {};
  for (const t of Object.values(s.tasks)) { const p = earnedPts(t); if (p && t.doneAt) { const k = ymd(new Date(t.doneAt)); by[k] = (by[k] || 0) + p; } }
  return lastDays(n).map(day => ({ day, pts: by[day] || 0 }));
}

// Open tasks worth showing next: overdue and today first, then the coming week.
function upNext(s: TrackState, today: string, limit: number): Task[] {
  const horizon = addDays(today, 7);
  return Object.values(s.tasks).filter(x => !x.done && x.due && x.due <= horizon)
    .sort((a, b) => a.due.localeCompare(b.due) || taskPts(b) - taskPts(a) || a.title.localeCompare(b.title)).slice(0, limit);
}

// Cloud rows by day, cached offline in localStorage. Body weight and the gym's per-day session marker are both one row per date.
function useFitnessRows<T>(exercise: string, key: string, parse: (rows: unknown) => T[]): T[] {
  const [v, setV] = useState<T[]>(() => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } });
  useEffect(() => {
    let live = true;
    apiService.fetchFitnessHistory(exercise).then((rows: unknown) => {
      const next = parse(rows);
      if (!live || !next.length) return;
      setV(next);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
    }).catch(() => { /* offline: keep the cached copy */ });
    return () => { live = false; };
  }, [exercise, key, parse]);
  return v;
}
// Renpho weigh-ins (kg by day). Shares the Food app's offline cache.
const useWeights = () => useFitnessRows<Weigh>('Body Weight', 'food_weights_v1', weighInsFromFitness);
// Gym session days: Peak writes a __SESSION_STATE__ row (open/finished) for each workout day (see docs/gym-app.md).
const gymDaysFrom = (rows: unknown): string[] => Array.isArray(rows)
  ? [...new Set((rows as { workout_date?: string }[]).map(r => (r.workout_date || '').slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort() : [];
const useGymDays = () => useFitnessRows<string>('__SESSION_STATE__', 'hub_gym_days_v1', gymDaysFrom);

// Food numbers for today: Base - Food + Exercise = left (same math as the Food app).
function useFoodToday(weights: Weigh[]) {
  const { entries, goal, burn } = useFood();
  const today = todayKey();
  return useMemo(() => {
    const list = Object.values(entries);
    const targets = computeTargets(list, weights, goal, today, burn);
    const todays = list.filter(e => e.date === today);
    const eaten = sum(todays);
    const recent = [...todays].sort((a, b) => (b.time || '').localeCompare(a.time || '') || b.updatedAt - a.updatedAt).slice(0, 4);
    const left = targets.kcal !== null ? Math.round(targets.kcal - eaten.kcal) : null;
    return { targets, eaten, recent, left, burn, goal, burnToday: burn[today] as Burn | undefined };
  }, [entries, goal, burn, weights, today]);
}
type FoodToday = ReturnType<typeof useFoodToday>;

function useNow() {
  const s = useTrack();
  const [now, setNow] = useState(Date.now());
  const running = !!s.timer.timer?.since;
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), running ? 1000 : 30000); return () => clearInterval(id); }, [running]);
  return now;
}


const PtsBadge = ({ pts }: { pts: number }) => pts > 0
  ? <span className="shrink-0 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-1.5 text-[11px] font-medium leading-[18px] text-cyan-200" style={num}>{pts} pt{pts === 1 ? '' : 's'}</span>
  : null;

function TaskRow({ t, today }: { t: Task; today: string }) {
  const late = t.due < today, isToday = t.due === today;
  const when = late ? `${daysAgo(t.due, today)}d late` : isToday ? 'Today' : parseYmd(t.due).toLocaleDateString([], { weekday: 'short' });
  return (
    <li className="group/row flex items-center gap-3 rounded-lg px-2 py-[7px] -mx-2 text-[13.5px] min-w-0 hover:bg-white/[0.04] transition-colors">
      <button type="button" onClick={() => toggleTaskDone(t)} aria-label={`Complete ${t.title}`}
        className="group h-[18px] w-[18px] shrink-0 rounded-full border-[1.5px] border-zinc-500 bg-transparent p-0 hover:border-cyan-300 hover:bg-cyan-300/15 flex items-center justify-center transition-colors">
        <Check size={11} strokeWidth={3} className="text-cyan-300 opacity-0 group-hover:opacity-100" />
      </button>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATS[t.cat].dot}`} />
      <span className="text-zinc-200 truncate">{t.title}</span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        <TripLink t={t} />
        <PtsBadge pts={taskPts(t)} />
        <span className={`w-[52px] text-right text-[11.5px] ${late ? 'text-rose-300' : isToday ? 'text-zinc-300' : 'text-zinc-500'}`} style={num}>{when}</span>
      </span>
    </li>
  );
}

// --- derived data shared by both layouts ---

function useHubData(now: number) {
  const s = useTrack();
  const weights = useWeights();
  const gymDays = useGymDays();
  const strength = useStrengthTrend(weights);
  const food = useFoodToday(weights);
  const today = todayKey();
  const pts = ptsByDay(s, 14);
  const ptsToday = pts[pts.length - 1].pts;
  const prev7 = pts.slice(-8, -1);
  const avg7 = prev7.reduce((a, x) => a + x.pts, 0) / 7;
  const byCat = todayByCat(s, now);
  const tracked = CAT_KEYS.reduce((a, c) => a + byCat[c], 0);
  const w30 = weights.filter(w => w.date >= addDays(today, -30));
  const latest = weights[weights.length - 1];
  const wDelta = w30.length >= 2 ? latest.kg - w30[0].kg : null;
  const next = upNext(s, today, 7);
  const dueToday = Object.values(s.tasks).filter(x => !x.done && x.due && x.due <= today);
  const ptsOnTable = dueToday.reduce((a, x) => a + taskPts(x), 0);
  return { s, today, food, weights, w30, latest, wDelta, gymDays, strength, pts, ptsToday, avg7, byCat, tracked, next, dueToday, ptsOnTable };
}
type HubData = ReturnType<typeof useHubData>;

function greeting(at: number) { const h = new Date(at).getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

type Can = (s: Section) => boolean;

function Header({ now, name, d, compact, can, owner }: { now: number; name?: string; d: HubData; compact?: boolean; can: Can; owner?: boolean }) {
  const due = d.dueToday.length;
  return (
    <div className="flex items-end gap-4">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-[12px] uppercase tracking-[0.12em] text-zinc-500 font-medium" style={num}>{new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <h1 className="font-semibold text-white" style={{ margin: 0, fontSize: compact ? 26 : 30, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          {greeting(now)}{name ? `, ${name}` : ''}
        </h1>
        <span className="text-[13.5px] text-zinc-400">
          {!can('organizer') ? null : due ? <>{due} task{due === 1 ? '' : 's'} due{d.ptsOnTable ? <> · <span className="text-cyan-200" style={num}>{d.ptsOnTable} pts</span> on the table</> : ''}</> : 'Nothing due today.'}
          {can('food') && d.food.left !== null && <>{can('organizer') && ' · '}<span className="text-amber-200" style={num}>{d.food.left.toLocaleString()}</span> kcal left</>}
        </span>
      </div>
      <span className="ml-auto flex shrink-0 gap-2">
        <ThemeLink className="h-10 w-10" />
        {owner && <Link to="/app/people" title="People" aria-label="People" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300! hover:text-white! hover:bg-white/10"><Users size={17} /></Link>}
      </span>
    </div>
  );
}

// --- desktop: hero row ---

function PointsHero({ d }: { d: HubData }) {
  return (
    <Glass glow={ACC.org} className="p-5">
      <div className="flex flex-col gap-3 h-full">
        <Label>Points today</Label>
        <div className="flex items-baseline gap-2">
          <Big color={ACC.org}>{d.ptsToday}</Big>
          <span className="text-[12.5px] text-zinc-500" style={num}>vs {d.avg7.toFixed(1)} avg</span>
        </div>
        <div className="mt-auto flex flex-col gap-1.5">
          <Bars values={d.pts.map(x => x.pts)} color={ACC.org} titles={d.pts.map(x => `${x.day}: ${x.pts} pts`)} />
          <div className="flex text-[10.5px] text-zinc-600"><span>14 days</span><span className="ml-auto">today</span></div>
        </div>
      </div>
    </Glass>
  );
}

function FuelHero({ d }: { d: HubData }) {
  const { targets, eaten, left } = d.food;
  const over = left !== null && left < 0;
  return (
    <Link to="/app/food" className="no-underline block min-w-0">
      <Glass glow={ACC.food} className="p-5 h-full hover:border-white/15 transition-colors">
        <div className="flex items-center gap-4 h-full">
          <Ring value={eaten.kcal} max={targets.kcal || 0} color={over ? ACC.late : ACC.food}>
            <span className="text-[19px] font-semibold text-white leading-none" style={num}>{left === null ? '–' : Math.abs(left).toLocaleString()}</span>
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 mt-1">{over ? 'over' : 'left'}</span>
          </Ring>
          <div className="flex flex-col gap-1.5 min-w-0">
            <Label>Fuel</Label>
            <span className="text-[13px] text-zinc-300" style={num}><span className="text-white font-medium">{Math.round(eaten.kcal).toLocaleString()}</span> / {targets.kcal?.toLocaleString() ?? '–'} kcal</span>
            {targets.exercise > 0 && <span className="text-[12px] text-zinc-500" style={num}>incl. +{targets.exercise} exercise</span>}
            <span className="text-[12px] text-zinc-500" style={num}>{Math.round(eaten.protein)}{targets.protein ? `/${targets.protein}` : ''} g protein</span>
          </div>
        </div>
      </Glass>
    </Link>
  );
}

function WeightHero({ d }: { d: HubData }) {
  return (
    <Link to="/fitness" className="no-underline block min-w-0">
      <Glass glow={ACC.body} className="p-5 h-full hover:border-white/15 transition-colors">
        <div className="flex flex-col gap-3 h-full">
          <div className="flex items-center gap-2"><Label>Weight</Label><span className="ml-auto"><Delta v={d.wDelta} unit=" kg" goodDown={!(d.food.goal && d.food.goal.ratePerWeek > 0)} /></span></div>
          <div className="flex items-baseline gap-1.5">
            <Big color={ACC.body}>{d.latest ? d.latest.kg.toFixed(1) : '–'}</Big><span className="text-[14px] text-zinc-500">kg</span>
          </div>
          <div className="mt-auto">
            {d.w30.length >= 2 ? <Spark id="hero-w" values={d.w30.map(w => w.kg)} color={ACC.body} height={36} />
              : <span className="text-[12px] text-zinc-500">{d.latest ? `Last weigh-in ${d.latest.date}` : 'No weigh-ins yet'}</span>}
          </div>
        </div>
      </Glass>
    </Link>
  );
}

function FocusHero({ d }: { d: HubData }) {
  return (
    <Link to="/app/time" className="no-underline block min-w-0">
      <Glass glow="var(--color-sky-400,#38bdf8)" className="p-5 h-full hover:border-white/15 transition-colors">
        <div className="flex flex-col gap-3 h-full">
          <Label>Focus today</Label>
          <Big className="text-white">{d.tracked ? fmtDur(d.tracked) : '0m'}</Big>
          <div className="mt-auto flex flex-col gap-2">
            <div className="flex h-1.5 rounded-full overflow-hidden bg-white/[0.07] gap-px">{d.tracked > 0 && CAT_KEYS.map(c => d.byCat[c] > 0 && <div key={c} className={CATS[c].bar} style={{ width: `${d.byCat[c] / d.tracked * 100}%` }} />)}</div>
            <div className="flex gap-3 text-[11.5px] text-zinc-400">
              {CAT_KEYS.map(c => <span key={c} className="inline-flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${CATS[c].dot}`} /><span style={num}>{d.byCat[c] ? fmtDur(d.byCat[c]) : '–'}</span></span>)}
            </div>
          </div>
        </div>
      </Glass>
    </Link>
  );
}

// --- desktop: panels ---

function TimerCard({ s, now }: { s: TrackState; now: number }) {
  const t = s.timer.timer;
  if (!t) {
    return (
      <Link to="/app/time" className="no-underline flex flex-col gap-2 rounded-xl border border-dashed border-white/10 p-4 hover:border-cyan-300/40 transition-colors">
        <span className="flex items-center gap-2 text-zinc-400 text-[13px]"><Timer size={15} />No timer running</span>
        <span className="text-[12px] text-zinc-500">Start one from a task in the Organizer.</span>
      </Link>
    );
  }
  const running = !!t.since;
  const title = (t.taskId && s.tasks[t.taskId]?.title) || t.note || CATS[t.cat].label;
  return (
    <div className={`relative overflow-hidden rounded-xl border p-4 flex flex-col gap-2 ${running ? 'border-cyan-300/30' : 'border-white/10'}`}
      style={{ background: running ? 'linear-gradient(135deg, color-mix(in srgb, var(--acc-org,#67e8f9) 16%, transparent), color-mix(in srgb, var(--color-sky-400,#38bdf8) 4%, transparent) 60%)' : 'color-mix(in srgb, var(--color-white,#fff) 3%, transparent)' }}>
      <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-medium" style={{ color: running ? ACC.org : 'var(--color-zinc-400,#a1a1aa)' }}>
        {running ? <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-300 opacity-60" /><span className="relative h-2 w-2 rounded-full bg-cyan-300" /></span> : <Pause size={12} />}
        {running ? 'Tracking now' : 'Paused'}
      </span>
      <span className={`text-[40px] font-semibold leading-none tracking-tight ${running ? 'text-white' : 'text-zinc-400'}`} style={num}>{fmtClock(t.acc + (t.since ? now - t.since : 0))}</span>
      <span className="text-zinc-300 text-[13.5px] truncate flex items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${CATS[t.cat].dot}`} />{title}</span>
    </div>
  );
}

function OrganizerPanel({ d, now }: { d: HubData; now: number }) {
  return (
    <Glass glow={ACC.org} className="p-5 lg:col-span-2">
      <div className="flex flex-col gap-4">
        <PanelHead to="/app/time" title="Organizer" icon={<KanbanSquare size={17} />} color={ACC.org}
          extra={d.s.timer.timer?.since ? <span className="h-2 w-2 rounded-full bg-cyan-300 animate-pulse" title="Timer running" /> : undefined} />
        <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-5">
          <div className="flex flex-col gap-3 min-w-0">
            <TimerCard s={d.s} now={now} />
            <div className="flex flex-col gap-2 rounded-xl bg-white/[0.03] p-4">
              <Label>Today by category</Label>
              {CAT_KEYS.map(c => (
                <div key={c} className="flex items-center gap-2 text-[12.5px] text-zinc-300">
                  <span className={`h-2 w-2 rounded-full ${CATS[c].dot}`} />{CATS[c].label}
                  <span className="ml-auto text-zinc-400" style={num}>{d.byCat[c] ? fmtDur(d.byCat[c]) : '–'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center"><Label>Up next</Label><span className="ml-auto text-[11.5px] text-zinc-500" style={num}>{d.dueToday.length} due</span></div>
            {d.next.length === 0
              ? <div className="mt-1"><Empty icon={<Sparkles size={15} />}>All clear for the week. Nice.</Empty></div>
              : <ul className="m-0 mt-1 p-0 list-none flex flex-col">{d.next.map(x => <TaskRow key={x.id} t={x} today={d.today} />)}</ul>}
          </div>
        </div>
      </div>
    </Glass>
  );
}

function FoodPanel({ d }: { d: HubData }) {
  const { targets, eaten, recent } = d.food;
  return (
    <Glass glow={ACC.food} className="p-5 2xl:col-span-2">
      <div className="flex flex-col gap-4">
        <PanelHead to="/app/food" title="Food" icon={<Utensils size={17} />} color={ACC.food} />
        <div className="grid gap-4 2xl:grid-cols-2 2xl:gap-6">
        <div className="flex flex-col gap-3">
          <Meter label="Protein" value={eaten.protein} max={targets.protein} color={ACC.protein} />
          <Meter label="Carbs" value={eaten.carbs} max={targets.carbs} color={ACC.carbs} />
          <Meter label="Fat" value={eaten.fat} max={targets.fat} color={ACC.fat} />
        </div>
        <div className="flex flex-col gap-1">
          <Label>Latest today</Label>
          {recent.length === 0 ? <div className="mt-1"><Empty icon={<Utensils size={15} />}>Nothing logged yet</Empty></div> : recent.map(e => (
            <div key={e.id} className="flex items-center gap-2 py-1 text-[13px] min-w-0 border-b border-white/[0.05] last:border-0">
              <span className="text-zinc-200 truncate">{e.name}</span>
              <span className="ml-auto shrink-0 text-zinc-400" style={num}>{Math.round(e.kcal)}<span className="text-zinc-600"> kcal</span></span>
            </div>
          ))}
        </div>
        </div>
      </div>
    </Glass>
  );
}

function BodyPanel({ d }: { d: HubData }) {
  const b = d.food.burnToday;
  const active = b ? Math.round(activeFor(b, d.food.targets.bmr, dayFraction(d.today, d.today))) : null;
  const week = lastDays(7, d.today);
  const steps = week.map(k => d.food.burn[k]?.steps ?? 0);
  const w90 = d.weights.filter(w => w.date >= addDays(d.today, -90));
  const lo = w90.length ? Math.min(...w90.map(w => w.kg)) : 0, hi = w90.length ? Math.max(...w90.map(w => w.kg)) : 0;
  return (
    <Glass glow={ACC.body} className="p-5 lg:col-span-2">
      <div className="flex flex-col gap-4">
        <PanelHead to="/fitness" title="Body" icon={<Scale size={17} />} color={ACC.body}
          extra={b ? <span className="text-[11.5px] text-zinc-500 font-normal">{b.source === 'apple-health' ? 'Apple Health' : 'Fitbit'} · synced {new Date(b.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span> : undefined} />
        <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-5">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center"><Label>Weight · 90 days</Label>{w90.length >= 2 && <span className="ml-auto text-[11.5px] text-zinc-500" style={num}>{lo.toFixed(1)}–{hi.toFixed(1)} kg</span>}</div>
            {w90.length >= 2 ? <Spark id="body-w" values={w90.map(w => w.kg)} color={ACC.body} height={92} />
              : <Empty icon={<Scale size={15} />}>Not enough weigh-ins yet. Renpho syncs nightly, or tap Sync now on the Body page.</Empty>}
          </div>
          <div className="flex flex-col gap-3 min-w-0">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/[0.03] p-3 flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-[11.5px] text-zinc-500"><Footprints size={13} />Steps</span>
                <span className="text-[20px] font-semibold text-white leading-tight" style={num}>{b?.steps != null ? b.steps.toLocaleString() : '–'}</span>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-3 flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-[11.5px] text-zinc-500"><Flame size={13} />Active</span>
                <span className="text-[20px] font-semibold text-white leading-tight" style={num}>{active ?? '–'}<span className="text-[12px] font-normal text-zinc-500"> kcal</span></span>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Steps · 7 days</Label>
              {steps.some(Boolean) ? <Bars values={steps} color={ACC.body} height={34} titles={week.map((k, i) => `${k}: ${steps[i].toLocaleString()} steps`)} />
                : <span className="text-[12px] text-zinc-500">No steps this week</span>}
            </div>
          </div>
        </div>
      </div>
    </Glass>
  );
}

function GymDots({ days, today, n }: { days: Set<string>; today: string; n: number }) {
  return (
    <div className="flex gap-1.5" aria-label={`Workouts in the last ${n} days`}>
      {lastDays(n, today).map(k => (
        <span key={k} title={k} className={`h-2.5 flex-1 rounded-full ${days.has(k) ? '' : 'bg-white/[0.07]'} ${k === today ? 'ring-1 ring-white/30 ring-offset-1 ring-offset-[var(--raise,#17181b)]' : ''}`}
          style={days.has(k) ? { background: ACC.gym } : undefined} />
      ))}
    </div>
  );
}

function gymStats(d: HubData) {
  const set = new Set(d.gymDays);
  const last = d.gymDays[d.gymDays.length - 1];
  const mon = addDays(d.today, -((parseYmd(d.today).getDay() + 6) % 7));
  const week = d.gymDays.filter(x => x >= mon).length;
  return { set, last, ago: last ? daysAgo(last, d.today) : null, week };
}

const DIR_COLOR: Record<Dir, string> = { up: ACC.good, flat: 'var(--color-zinc-400,#a1a1aa)', down: ACC.late };
function TrendIcon({ dir, size = 14 }: { dir: Dir | null; size?: number }) {
  const Icon = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : Minus;
  return <Icon size={size} style={{ color: dir ? DIR_COLOR[dir] : 'var(--color-zinc-600,#52525b)' }} aria-hidden className="shrink-0" />;
}

// One dot per session (oldest left): size = e1RM within this lift's 5-session range, colour = up/down vs the session before.
function LiftDots({ l, small }: { l: LiftTrend; small?: boolean }) {
  const vals = l.sessions.map(x => x.e1rm);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const [min, max] = small ? [4, 7] : [6, 12];
  const pad = Math.max(0, TREND_SESSIONS - l.sessions.length);
  return (
    <span className={`flex items-center shrink-0 ${small ? 'gap-[3px]' : 'gap-1.5'}`} style={{ height: max }} aria-label={`${l.short}: last ${l.sessions.length} sessions`}>
      {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} className="rounded-full bg-white/[0.07]" style={{ width: min, height: min }} />)}
      {l.sessions.map((x, i) => {
        const f = hi > lo ? (x.e1rm - lo) / (hi - lo) : 0.5;
        const sz = Math.round(min + f * (max - min));
        const prev = i ? l.sessions[i - 1].e1rm : null;
        const ch = prev === null ? 0 : (x.e1rm - prev) / prev;
        const color = prev === null || Math.abs(ch) < 0.005 ? 'var(--color-zinc-500,#71717a)' : ch > 0 ? ACC.good : ACC.late;
        return <span key={x.date} title={`${x.date}: ~${Math.round(x.e1rm)} lb est. 1RM`} className="rounded-full shrink-0" style={{ width: sz, height: sz, background: color }} />;
      })}
    </span>
  );
}

const verdictText = (t: StrengthTrend) => t.dir === 'up' ? 'Strength up' : t.dir === 'down' ? 'Strength down' : t.dir === 'flat' ? 'Strength holding' : 'Strength';

function StrengthTrendCard({ t }: { t: StrengthTrend }) {
  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <Label>Strength · last {TREND_SESSIONS} sessions</Label>
      {t.rated === 0 ? <Empty icon={<Dumbbell size={15} />}>Not enough lift history yet</Empty> : (
        <>
          <div className="flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: t.dir ? fade(DIR_COLOR[t.dir], 8) : 'color-mix(in srgb, var(--color-white,#fff) 3%, transparent)' }}>
            <TrendIcon dir={t.dir} size={18} />
            <span className="text-[15px] font-semibold" style={{ color: t.dir ? DIR_COLOR[t.dir] : undefined }}>{verdictText(t)}</span>
            <span className="ml-auto text-[12px] text-zinc-400" style={num}>{t.up} of {t.rated} lifts up</span>
          </div>
          <ul className="m-0 p-0 list-none flex flex-col">
            {t.lifts.map(l => {
              const last = l.sessions[l.sessions.length - 1];
              return (
                <li key={l.name} className="grid grid-cols-[56px_1fr_auto_68px] items-center gap-3 py-[7px] border-b border-white/[0.05] last:border-0 text-[13px]">
                  <span className="text-zinc-200 truncate">{l.short}</span>
                  {l.sessions.length ? <LiftDots l={l} /> : <span className="text-[12px] text-zinc-600">no data</span>}
                  <span className="text-zinc-400 text-right" style={num}>{last ? <>{Math.round(last.e1rm)}<span className="text-zinc-600"> lb</span></> : ''}</span>
                  <span className="flex items-center justify-end gap-1 text-[12px]" style={{ ...num, color: l.dir ? DIR_COLOR[l.dir] : 'var(--color-zinc-600,#52525b)' }}>
                    <TrendIcon dir={l.dir} size={13} />{l.pct === null ? '–' : `${l.pct > 0 ? '+' : ''}${l.pct.toFixed(1)}%`}
                  </span>
                </li>
              );
            })}
          </ul>
          <span className="text-[10.5px] text-zinc-600">Est. 1RM per session (best set). Dot size = level, colour = vs previous session.</span>
        </>
      )}
    </div>
  );
}

function GymPanel({ d }: { d: HubData }) {
  const g = gymStats(d);
  return (
    <Glass glow={ACC.gym} className="p-5 2xl:col-span-2">
      <div className="flex flex-col gap-4">
        <PanelHead to="/gym" title="Gym" icon={<Dumbbell size={17} />} color={ACC.gym} />
        <div className="grid gap-5 2xl:grid-cols-2 2xl:gap-6">
          <div className="flex flex-col gap-4 min-w-0">
            <div className="flex items-end gap-4">
              <div className="flex flex-col gap-1">
                <Label>Last workout</Label>
                <span className="text-[22px] font-semibold text-white leading-tight">{g.ago === null ? '–' : agoText(g.ago)}</span>
              </div>
              <div className="ml-auto flex flex-col items-end gap-1">
                <Label>This week</Label>
                <span className="text-[22px] font-semibold leading-tight" style={{ ...num, color: ACC.gym }}>{g.week}</span>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <GymDots days={g.set} today={d.today} n={14} />
              <div className="flex text-[10.5px] text-zinc-600"><span>14 days</span><span className="ml-auto">today</span></div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[12.5px]">
              <Link to="/gym" className="rounded-lg bg-emerald-300/10 px-3 py-2 text-emerald-200! hover:bg-emerald-300/20 no-underline text-center transition-colors">Today's plan</Link>
              <Link to="/fitness" className="rounded-lg bg-white/[0.05] px-3 py-2 text-zinc-300! hover:bg-white/10 no-underline text-center transition-colors">Lift history</Link>
            </div>
          </div>
          <StrengthTrendCard t={d.strength} />
        </div>
      </div>
    </Glass>
  );
}

// --- phone ---

function PhoneTimer({ s, now }: { s: TrackState; now: number }) {
  const t = s.timer.timer;
  if (!t) return null;
  const running = !!t.since;
  const title = (t.taskId && s.tasks[t.taskId]?.title) || t.note || CATS[t.cat].label;
  return (
    <Link to="/app/time" className={`no-underline flex items-center gap-3 rounded-2xl border px-4 py-3 ${running ? 'border-cyan-300/30' : 'border-white/10'}`}
      style={{ background: running ? 'linear-gradient(135deg, color-mix(in srgb, var(--acc-org,#67e8f9) 18%, transparent), color-mix(in srgb, var(--color-sky-400,#38bdf8) 4%, transparent) 70%)' : 'color-mix(in srgb, var(--color-white,#fff) 4%, transparent)' }}>
      {running ? <span className="relative flex h-2.5 w-2.5 shrink-0"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-300 opacity-60" /><span className="relative h-2.5 w-2.5 rounded-full bg-cyan-300" /></span> : <Pause size={14} className="text-zinc-400 shrink-0" />}
      <span className="text-zinc-200 text-[14px] truncate">{title}</span>
      <span className={`ml-auto text-[20px] font-semibold ${running ? 'text-white' : 'text-zinc-400'}`} style={num}>{fmtClock(t.acc + (t.since ? now - t.since : 0))}</span>
    </Link>
  );
}

function PhoneHero({ d, can }: { d: HubData; can: Can }) {
  const { targets, eaten, left } = d.food;
  const over = left !== null && left < 0;
  return (
    <Glass className="p-4">
      <div className="grid grid-flow-col auto-cols-fr gap-2 items-center">
        {can('organizer') && <div className="flex flex-col items-center gap-1">
          <Ring value={d.ptsToday} max={Math.max(1, Math.ceil(d.avg7))} color={ACC.org} size={72} stroke={7}>
            <span className="text-[18px] font-semibold text-white leading-none" style={num}>{d.ptsToday}</span>
          </Ring>
          <span className="text-[11px] text-zinc-500" style={num}>pts · avg {d.avg7.toFixed(1)}</span>
        </div>}
        {can('food') && <div className="flex flex-col items-center gap-1">
          <Ring value={eaten.kcal} max={targets.kcal || 0} color={over ? ACC.late : ACC.food} size={72} stroke={7}>
            <span className="text-[15px] font-semibold text-white leading-none" style={num}>{left === null ? '–' : Math.abs(left).toLocaleString()}</span>
          </Ring>
          <span className="text-[11px] text-zinc-500">kcal {over ? 'over' : 'left'}</span>
        </div>}
        <div className="flex flex-col items-center gap-1">
          <div className="h-[72px] w-full flex flex-col justify-center items-center gap-1">
            <span className="text-[20px] font-semibold leading-none" style={{ ...num, color: ACC.body }}>{d.latest ? d.latest.kg.toFixed(1) : '–'}</span>
            <div className="w-full px-1">{d.w30.length >= 2 && <Spark id="ph-w" values={d.w30.map(w => w.kg)} color={ACC.body} height={24} />}</div>
          </div>
          <span className="text-[11px] text-zinc-500" style={num}>kg{d.wDelta !== null ? ` · ${d.wDelta > 0 ? '+' : ''}${d.wDelta.toFixed(1)}` : ''}</span>
        </div>
      </div>
    </Glass>
  );
}

function Tile({ to, title, icon, color, glance, children }: { to: string; title: string; icon: ReactNode; color: string; glance: ReactNode; children?: ReactNode }) {
  return (
    <Link to={to} className="no-underline block min-w-0">
      <Glass glow={color} className="p-4 min-h-[132px] active:scale-[0.98] transition-transform">
        <div className="flex flex-col gap-2.5 h-full">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: fade(color, 12), color }}>{icon}</span>
          <div className="mt-auto flex flex-col gap-1.5 min-w-0">
            {children}
            <span className="text-white font-semibold text-[15px]">{title}</span>
            <span className="text-zinc-400 text-[12px] truncate" style={num}>{glance}</span>
          </div>
        </div>
      </Glass>
    </Link>
  );
}

function PhoneView({ d, now, can }: { d: HubData; now: number; can: Can }) {
  const g = gymStats(d);
  const b = d.food.burnToday;
  return (
    <>
      {can('organizer') && <PhoneTimer s={d.s} now={now} />}
      <PhoneHero d={d} can={can} />
      <div className="grid grid-cols-2 gap-3">
        {can('organizer') && <Tile to="/app/time" title="Organizer" icon={<KanbanSquare size={17} />} color={ACC.org}
          glance={`${d.dueToday.length} due · ${d.tracked ? fmtDur(d.tracked) : 'no time'} today`}>
          <Bars values={d.pts.slice(-7).map(x => x.pts)} color={ACC.org} height={20} />
        </Tile>}
        {can('food') && <Tile to="/app/food" title="Food" icon={<Utensils size={17} />} color={ACC.food}
          glance={`${Math.round(d.food.eaten.protein)}${d.food.targets.protein ? `/${d.food.targets.protein}` : ''} g protein`}>
          <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${d.food.targets.kcal ? Math.min(100, d.food.eaten.kcal / d.food.targets.kcal * 100) : 0}%`, background: ACC.food }} /></div>
        </Tile>}
        {can('gym') && <Tile to="/gym" title="Gym" icon={<Dumbbell size={17} />} color={ACC.gym}
          glance={g.ago === null ? 'Workouts' : `${agoText(g.ago)} · ${g.week} this week`}>
          {d.strength.rated > 0 ? (
            <div className="flex items-center gap-2 min-w-0" title={`${verdictText(d.strength)}: ${d.strength.up} of ${d.strength.rated} lifts up`}>
              <TrendIcon dir={d.strength.dir} size={16} />
              <div className="flex flex-wrap gap-x-2 gap-y-1 min-w-0">{d.strength.lifts.filter(l => l.sessions.length).map(l => <LiftDots key={l.name} l={l} small />)}</div>
            </div>
          ) : <GymDots days={g.set} today={d.today} n={7} />}
        </Tile>}
        <Tile to="/fitness" title="Body" icon={<Scale size={17} />} color={ACC.body}
          glance={b?.steps != null ? `${b.steps.toLocaleString()} steps today` : 'Weight & body'}>
          <Bars values={lastDays(7, d.today).map(k => d.food.burn[k]?.steps ?? 0)} color={ACC.body} height={20} />
        </Tile>
      </div>
      {can('shopping') && <ShoppingStrip />}
      {can('organizer') && <Glass className="px-4 py-3">
        <div className="flex items-center"><Label>Up next</Label><Link to="/app/time" className="ml-auto text-[12px] text-zinc-500! no-underline">All tasks</Link></div>
        {d.next.length === 0
          ? <div className="mt-2"><Empty icon={<Sparkles size={15} />}>All clear for the week.</Empty></div>
          : <ul className="m-0 mt-1 p-0 list-none flex flex-col">{d.next.slice(0, 4).map(x => <TaskRow key={x.id} t={x} today={d.today} />)}</ul>}
      </Glass>}
    </>
  );
}

export function Hub({ name, can = () => true, owner }: { name?: string; can?: Can; owner?: boolean } = {}) {
  const now = useNow();
  const d = useHubData(now);
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  return (
    <div className={`w-full mx-auto px-4 py-6 sm:py-10 flex flex-col ${desktop ? 'max-w-[1760px] lg:px-8 2xl:px-12 gap-5' : 'max-w-xl gap-4'}`} style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <Header now={now} name={name} d={d} compact={!desktop} can={can} owner={owner} />
      {desktop ? (
        <>
          <div className="grid grid-flow-col auto-cols-fr gap-4">
            {can('organizer') && <PointsHero d={d} />}
            {can('food') && <FuelHero d={d} />}
            <WeightHero d={d} />
            {can('organizer') && <FocusHero d={d} />}
          </div>
          {can('shopping') && <ShoppingStrip />}
          <div className="grid grid-cols-3 2xl:grid-cols-4 gap-4 items-stretch">
            {can('organizer') && <OrganizerPanel d={d} now={now} />}
            {can('food') && <FoodPanel d={d} />}
            <BodyPanel d={d} />
            {can('gym') && <GymPanel d={d} />}
          </div>
        </>
      ) : <PhoneView d={d} now={now} can={can} />}
    </div>
  );
}

const HOME: Record<Section, string> = { food: '/app/food', organizer: '/app/time', gym: '/gym', shopping: '/app/shopping' };

export function HubPage() {
  const { isAdmin, user, can, sections, logout } = useAuth();
  const only = sections.length === 1 ? sections[0] : null;
  const hasOrganizer = can('organizer'), syncs = !only && (hasOrganizer || can('food') || can('shopping'));
  useEffect(() => { if (syncs) return startSync({ hasOrganizer }); }, [syncs, hasOrganizer]);

  if (only) return <Navigate to={HOME[only]} replace />;
  return (
    <>
      <Hub name={user?.name?.split(' ')[0] || undefined} can={can} owner={isAdmin} />
      {!isAdmin && <div className="px-4 pb-8 text-center text-[12.5px] text-zinc-500">Signed in as {user?.email} · <button onClick={logout} className="text-[12.5px]! font-semibold text-zinc-300! hover:text-white!">Sign out</button></div>}
    </>
  );
}
