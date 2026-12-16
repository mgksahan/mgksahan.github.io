import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { KanbanSquare, Utensils, Dumbbell, Scale, LayoutGrid, ChevronRight, Check, Footprints, Flame } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiService } from '../../apiService';
import { useTrack, useFood, startSync, toggleTaskDone, earnedPts, type TrackState, type Cat, type Task } from '../lib/trackStore';
import { computeTargets, sum, todayKey, addDays, activeFor, dayFraction, weighInsFromFitness, type Weigh } from '../lib/food';

// Personal "super app" hub at /app (owner only).
// Phone (<1024px): one tile per sub-app with a one-line glance. Desktop: a control center of live panels
// (Organizer, Food, Body, Gym), each linking into its sub-app.

const fmtDur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const fmtClock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const num = { fontVariantNumeric: 'tabular-nums' } as const;

const CATS: Record<Cat, { label: string; bar: string; dot: string }> = {
  work: { label: 'Work', bar: 'bg-sky-400', dot: 'bg-sky-400' },
  learn: { label: 'Learning', bar: 'bg-amber-400', dot: 'bg-amber-400' },
  life: { label: 'Personal', bar: 'bg-emerald-400', dot: 'bg-emerald-400' },
};
const CAT_KEYS = Object.keys(CATS) as Cat[];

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

// Story points earned today: pointed tasks completed today (the Organizer's score)
function ptsToday(s: TrackState, at: number): number {
  const d = new Date(at).toDateString();
  return Object.values(s.tasks).reduce((a, t) => a + (t.doneAt && new Date(t.doneAt).toDateString() === d ? earnedPts(t) : 0), 0);
}

// Renpho weigh-ins (kg by day). Shares the Food app's offline cache.
const W_KEY = 'food_weights_v1';
function useWeights(): Weigh[] {
  const [ws, setWs] = useState<Weigh[]>(() => { try { return JSON.parse(localStorage.getItem(W_KEY) || '[]'); } catch { return []; } });
  useEffect(() => {
    let live = true;
    apiService.fetchFitnessHistory('Body Weight').then((rows: unknown) => {
      const next = weighInsFromFitness(rows);
      if (!live || !next.length) return;
      setWs(next);
      try { localStorage.setItem(W_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    }).catch(() => { /* offline: keep the cached copy */ });
    return () => { live = false; };
  }, []);
  return ws;
}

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
    return { targets, eaten, recent, left, burnToday: burn[today] };
  }, [entries, goal, burn, weights, today]);
}

function useNow() {
  const s = useTrack();
  const [now, setNow] = useState(Date.now());
  const running = !!s.timer.timer?.since;
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), running ? 1000 : 30000); return () => clearInterval(id); }, [running]);
  return now;
}

// --- desktop panels ---

function Panel({ to, title, icon, accent, className = '', children, extra }: { to: string; title: string; icon: ReactNode; accent: string; className?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-[#141518] p-5 flex flex-col gap-4 min-w-0 ${className}`}>
      <Link to={to} className="group flex items-center gap-2 no-underline text-white! hover:text-white!">
        <span className={accent}>{icon}</span>
        <span className="font-semibold text-[16px]">{title}</span>
        {extra}
        <ChevronRight size={16} className="ml-auto text-zinc-500 group-hover:text-white transition-colors" />
      </Link>
      {children}
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">{children}</div>;

function TimePanel({ now }: { now: number }) {
  const s = useTrack();
  const t = s.timer.timer;
  const running = !!t?.since;
  const byCat = todayByCat(s, now);
  const total = CAT_KEYS.reduce((a, c) => a + byCat[c], 0);
  const today = todayKey();
  const due = Object.values(s.tasks).filter(x => !x.done && x.due && x.due <= today).sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  const title = t ? (t.taskId && s.tasks[t.taskId]?.title) || t.note || CATS[t.cat].label : null;

  return (
    <Panel to="/app/time" title="Organizer" icon={<KanbanSquare size={20} />} accent="text-cyan-300" className="lg:col-span-2"
      extra={<>{running && <span className="h-2 w-2 rounded-full bg-cyan-300 animate-pulse" title="Timer running" />}<span className="ml-2 rounded-full border border-cyan-300/40 px-2 py-px text-[12px] text-cyan-300" style={num} title="Story points from tasks completed today">{ptsToday(s, now)} pts today</span></>}>
      <div className="grid grid-cols-2 gap-5">
        <div className="flex flex-col gap-2 min-w-0">
          <Label>Timer</Label>
          {t ? (
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-white text-[15px] truncate flex items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${CATS[t.cat].dot}`} />{title}</span>
              <span className={`text-[34px] font-semibold leading-none ${running ? 'text-cyan-300' : 'text-zinc-400'}`} style={num}>{fmtClock(t.acc + (t.since ? now - t.since : 0))}</span>
              {!running && <span className="text-[12px] text-zinc-500">Paused</span>}
            </div>
          ) : <span className="text-zinc-500 text-[14px]">Not running</span>}
        </div>
        <div className="flex flex-col gap-2 min-w-0">
          <Label>Today · <span style={num}>{fmtDur(total)}</span></Label>
          <div className="flex h-2 rounded-full overflow-hidden bg-white/10">{total > 0 && CAT_KEYS.map(c => <div key={c} className={CATS[c].bar} style={{ width: `${byCat[c] / total * 100}%` }} />)}</div>
          <div className="flex flex-col gap-1 text-[13px]">
            {CAT_KEYS.map(c => (
              <div key={c} className="flex items-center gap-2 text-zinc-300"><span className={`h-2 w-2 rounded-full ${CATS[c].dot}`} />{CATS[c].label}<span className="ml-auto text-zinc-400" style={num}>{byCat[c] ? fmtDur(byCat[c]) : '–'}</span></div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Due today{due.some(x => x.due < today) ? ' & overdue' : ''} · {due.length}</Label>
        {due.length === 0 && <span className="text-zinc-500 text-[13px]">Nothing due. Nice.</span>}
        <ul className="flex flex-col gap-0.5 m-0 p-0 list-none max-h-[220px] overflow-y-auto">
          {due.map(x => <DueRow key={x.id} t={x} today={today} />)}
        </ul>
      </div>
    </Panel>
  );
}

function DueRow({ t, today }: { t: Task; today: string }) {
  const late = t.due < today;
  return (
    <li className="flex items-center gap-2.5 py-1 text-[13.5px] min-w-0">
      <button type="button" onClick={() => toggleTaskDone(t)} aria-label={`Complete ${t.title}`}
        className="group h-[18px] w-[18px] shrink-0 rounded-[5px] border border-zinc-500 bg-transparent p-0 hover:border-cyan-300 hover:bg-cyan-300/15 flex items-center justify-center transition-colors">
        <Check size={12} strokeWidth={3} className="text-cyan-300 opacity-0 group-hover:opacity-100" />
      </button>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATS[t.cat].dot}`} />
      <span className="text-zinc-200 truncate">{t.title}</span>
      {late && <span className="ml-auto shrink-0 text-[11.5px] text-rose-300" style={num}>{t.due.slice(5)}</span>}
    </li>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${Math.min(100, max > 0 ? value / max * 100 : 0)}%` }} /></div>;
}

function FoodPanel({ food }: { food: ReturnType<typeof useFoodToday> }) {
  const { targets, eaten, recent, left } = food;
  const over = left !== null && left < 0;
  return (
    <Panel to="/app/food" title="Food" icon={<Utensils size={20} />} accent="text-amber-300">
      <div className="flex flex-col gap-1">
        <Label>Kcal left</Label>
        <span className={`text-[34px] font-semibold leading-none ${over ? 'text-rose-300' : 'text-amber-300'}`} style={num}>{left === null ? '–' : left.toLocaleString()}</span>
        {targets.baseKcal !== null && (
          <span className="text-[12px] text-zinc-500" style={num}>
            {targets.baseKcal.toLocaleString()} base − {Math.round(eaten.kcal).toLocaleString()} food{targets.exercise ? ` + ${targets.exercise} exercise` : ''}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex text-[13px] text-zinc-300">Protein<span className="ml-auto text-zinc-400" style={num}>{Math.round(eaten.protein)}{targets.protein ? ` / ${targets.protein}` : ''} g</span></div>
        <Bar value={eaten.protein} max={targets.protein || 0} color="bg-rose-400" />
      </div>
      <div className="flex flex-col gap-1">
        <Label>Latest today</Label>
        {recent.length === 0 && <span className="text-zinc-500 text-[13px]">Nothing logged yet</span>}
        {recent.map(e => (
          <div key={e.id} className="flex items-center gap-2 text-[13px] min-w-0">
            <span className="text-zinc-200 truncate">{e.name}</span>
            <span className="ml-auto shrink-0 text-zinc-400" style={num}>{Math.round(e.kcal)} kcal</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Sparkline({ points }: { points: Weigh[] }) {
  if (points.length < 2) return <div className="h-[72px] flex items-center text-zinc-500 text-[13px]">Not enough weigh-ins in the last 30 days</div>;
  const W = 400, H = 72, P = 4;
  const xs = points.map(p => new Date(p.date).getTime()), ys = points.map(p => p.kg);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 0.3, y1 = Math.max(...ys) + 0.3;
  const px = (x: number) => P + (x - x0) / Math.max(1, x1 - x0) * (W - 2 * P);
  const py = (y: number) => P + (1 - (y - y0) / Math.max(0.1, y1 - y0)) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(p.kg).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[72px]" role="img" aria-label="Body weight, last 30 days">
      <path d={`${d} L${px(x1)},${H} L${px(x0)},${H} Z`} className="fill-violet-400/10" />
      <path d={d} className="stroke-violet-300 fill-none" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={px(new Date(last.date).getTime())} cy={py(last.kg)} r={3.5} className="fill-violet-300" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function BodyPanel({ weights, food }: { weights: Weigh[]; food: ReturnType<typeof useFoodToday> }) {
  const today = todayKey();
  const recent = weights.filter(w => w.date >= addDays(today, -30));
  const latest = weights[weights.length - 1];
  const delta = recent.length >= 2 ? latest.kg - recent[0].kg : null;
  const b = food.burnToday;
  const active = b ? Math.round(activeFor(b, food.targets.bmr, dayFraction(today, today))) : null;
  return (
    <Panel to="/fitness" title="Body" icon={<Scale size={20} />} accent="text-violet-300" className="lg:col-span-2">
      <div className="grid grid-cols-[1fr_2fr] gap-5 items-end">
        <div className="flex flex-col gap-1">
          <Label>Weight</Label>
          <span className="text-[34px] font-semibold leading-none text-violet-300" style={num}>{latest ? latest.kg.toFixed(1) : '–'}<span className="text-[15px] text-zinc-400 font-normal"> kg</span></span>
          <span className="text-[12px] text-zinc-500" style={num}>
            {latest ? `${latest.date === today ? 'today' : latest.date}` : 'No weigh-ins'}{delta !== null ? ` · ${delta > 0 ? '+' : ''}${delta.toFixed(1)} kg / 30d` : ''}
          </span>
        </div>
        <Sparkline points={recent} />
      </div>
      <div className="flex gap-6 text-[13px] text-zinc-300">
        {b ? (
          <>
            <span className="inline-flex items-center gap-1.5"><Footprints size={15} className="text-zinc-400" /><span style={num}>{b.steps != null ? b.steps.toLocaleString() : '–'}</span> steps</span>
            <span className="inline-flex items-center gap-1.5"><Flame size={15} className="text-zinc-400" /><span style={num}>{active ?? '–'}</span> active kcal</span>
            <span className="ml-auto text-zinc-500 text-[12px]">Fitbit · synced {new Date(b.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          </>
        ) : <span className="text-zinc-500">No Fitbit data today</span>}
      </div>
    </Panel>
  );
}

function GymPanel() {
  return (
    <Panel to="/gym" title="Gym" icon={<Dumbbell size={20} />} accent="text-emerald-300">
      <div className="flex flex-col gap-2 text-[13px]">
        <Link to="/gym" className="text-zinc-300! hover:text-white! no-underline">Today's plan →</Link>
        <Link to="/gym/tracker" className="text-zinc-300! hover:text-white! no-underline">Log a workout →</Link>
        <Link to="/fitness" className="text-zinc-300! hover:text-white! no-underline">Lifts & body history →</Link>
      </div>
    </Panel>
  );
}

// --- phone tiles ---

interface Tile { to: string; title: string; icon: ReactNode; accent: string; glance: string; live?: boolean }

function PhoneTiles({ now, food }: { now: number; food: ReturnType<typeof useFoodToday> }) {
  const s = useTrack();
  const running = !!s.timer.timer?.since;
  const byCat = todayByCat(s, now);
  const tracked = CAT_KEYS.reduce((a, c) => a + byCat[c], 0);
  const tiles: Tile[] = [
    { to: '/app/time', title: 'Organizer', icon: <KanbanSquare size={22} />, accent: 'text-cyan-300', glance: `${ptsToday(s, now)} pts · ${tracked ? fmtDur(tracked) : 'nothing'} tracked${!running && s.timer.timer ? ' · paused' : ''}`, live: running },
    { to: '/app/food', title: 'Food', icon: <Utensils size={22} />, accent: 'text-amber-300', glance: food.left !== null ? `${food.left.toLocaleString()} kcal left` : 'Meals & macros' },
    { to: '/gym', title: 'Gym', icon: <Dumbbell size={22} />, accent: 'text-emerald-300', glance: 'Workouts' },
    { to: '/fitness', title: 'Fitness', icon: <Scale size={22} />, accent: 'text-violet-300', glance: 'Weight & body' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map(t => (
        <Link key={t.to} to={t.to} className="rounded-xl border border-white/10 bg-[#141518] p-4 flex flex-col gap-3 no-underline hover:border-white/25 hover:bg-[#1a1c20] transition-colors min-h-[120px]">
          <span className={t.accent}>{t.icon}</span>
          <span className="mt-auto flex flex-col gap-0.5 min-w-0">
            <span className="text-white font-semibold text-[16px] flex items-center gap-2">{t.title}{t.live && <span className="h-2 w-2 rounded-full bg-cyan-300 animate-pulse" title="Timer running" />}</span>
            <span className="text-zinc-400 text-[12.5px] truncate" style={num}>{t.glance}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

export function Hub() {
  const now = useNow();
  const weights = useWeights();
  const food = useFoodToday(weights);
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  return (
    <div className={`w-full mx-auto px-4 py-6 sm:py-10 flex flex-col gap-5 ${desktop ? 'max-w-[1200px] lg:px-8' : 'max-w-xl'}`} style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <h1 className="font-semibold text-white flex items-center gap-2" style={{ margin: 0, fontSize: 22, lineHeight: 1.25, letterSpacing: 'normal', maxWidth: 'none' }}>
        <LayoutGrid size={20} className="text-cyan-300" aria-hidden />{desktop ? 'Control center' : 'Apps'}
        {desktop && <span className="ml-auto text-[13px] font-normal text-zinc-500" style={num}>{new Date(now).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
      </h1>
      {desktop ? (
        <div className="grid grid-cols-3 gap-4 items-start">
          <TimePanel now={now} />
          <FoodPanel food={food} />
          <BodyPanel weights={weights} food={food} />
          <GymPanel />
        </div>
      ) : <PhoneTiles now={now} food={food} />}
    </div>
  );
}

export function HubPage() {
  const { isAdmin, isLoading } = useAuth();
  useEffect(() => { if (isAdmin) return startSync(); }, [isAdmin]);

  if (isLoading) return <div className="flex-1 flex items-center justify-center text-zinc-400">Loading...</div>;
  if (!isAdmin) return <Navigate to="/login?next=/app" replace />;
  return <Hub />;
}
