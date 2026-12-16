// Desktop (>= 1024px) view of /gym: a read-only overview of training that you drill into.
// Hero stats, strength per main lift, volume and consistency, muscle split, the plan, recent sessions.
// Clicking a lift, session, muscle or plan day opens a detail panel on the right.
// No logging here: workouts are started and logged on the phone layout.
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { X, Smartphone, ChevronRight, Flame, CalendarDays, Activity, Scale, Dumbbell } from 'lucide-react';
import { ExerciseHistory, DRAWER } from './ExerciseHistory';
import { displayName, mediaFor } from '../lib/exerciseMedia';
import { SHORT_NAME, STANDARDS, TIER_BAR, TIER_TEXT, overallRank, rankOf } from '../lib/strengthStandards';
import {
  FitnessRow, MAIN_LIFTS, PLAN_START, Routine, RoutineDay, accessorySets, assignedSessions, localToday,
  parseSets, planAccessoryOptions, planMainLift, workingSets,
} from '../lib/gymPlan';

type Detail =
  | { kind: 'lift'; name: string }
  | { kind: 'session'; date: string }
  | { kind: 'muscle'; muscle: string }
  | { kind: 'day'; day: string };

const DAY_MS = 86400000;
const CYAN = '#22d3ee';
const isDated = (r: FitnessRow) => /^\d{4}-\d{2}-\d{2}/.test(r.workout_date);
const d10 = (r: FitnessRow) => r.workout_date.slice(0, 10);
const tsOf = (iso: string) => new Date(iso + 'T12:00:00').getTime();
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (iso: string) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d); };
const addDays = (iso: string, n: number) => isoOf(new Date(tsOf(iso) + n * DAY_MS));
const shortDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const longDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const weekdayShort = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtK = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(0)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);
const shortDayName = (name: string) => name.replace(/^Day \d+:\s*/, '').replace(/^Powerbuilding\s+/, '').replace(/\s*\(.*\)\s*$/, '');
const focusOf = (name: string) => name.match(/\(([^)]+)\)/)?.[1] ?? '';
const daysAgo = (iso: string) => {
  const n = Math.round((tsOf(localToday()) - tsOf(iso)) / DAY_MS);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
};
const rowVolume = (r: FitnessRow) => Number(r.total_volume_lbs) || parseSets(r).reduce((s, x) => s + x.lb * x.reps, 0);
const muscleOf = (name: string) => mediaFor(name)?.muscle ?? 'other';

const panel = 'rounded-xl border border-white/[0.08] bg-[#141518] p-5';
const label = 'text-xs text-zinc-400';

interface Session { date: string; day: number | null; rows: FitnessRow[]; sets: number; volume: number }

// --- Small pieces ---

// Inline trend line. Hover shows the value at that point; with no hover it shows the latest.
function Spark({ points, fmt, height = 44 }: { points: { t: number; v: number }[]; fmt: (v: number, t: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <div style={{ height }} className="flex items-center text-[11px] text-zinc-600">Not enough data yet</div>;
  const W = 200;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const vs = points.map(p => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = (hi - lo) * 0.15 || 1;
  const x = (t: number) => (t1 === t0 ? W / 2 : ((t - t0) / (t1 - t0)) * W);
  const y = (v: number) => height - 4 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (height - 8);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const i = hover ?? points.length - 1;
  const p = points[i];
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" width="100%" height={height} className="block overflow-visible"
        onMouseMove={e => {
          const r = e.currentTarget.getBoundingClientRect();
          const t = t0 + ((e.clientX - r.left) / r.width) * (t1 - t0);
          let best = 0;
          points.forEach((q, k) => { if (Math.abs(q.t - t) < Math.abs(points[best].t - t)) best = k; });
          setHover(best);
        }}
        onMouseLeave={() => setHover(null)}
      >
        <path d={`${d} L${W},${height} L0,${height} Z`} fill={CYAN} opacity={0.08} />
        <path d={d} fill="none" stroke={CYAN} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {hover !== null && <line x1={x(p.t)} x2={x(p.t)} y1={0} y2={height} stroke="#a1a1aa" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="2 2" />}
      </svg>
      <span
        className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-cyan-300 ring-2 ring-[#141518] pointer-events-none"
        style={{ left: `${(x(p.t) / W) * 100}%`, top: y(p.v) }}
      />
      <div className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums h-4">{fmt(p.v, p.t)}</div>
    </div>
  );
}

function Stat({ icon, title, value, sub, children }: { icon: React.ReactNode; title: string; value: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className={`${panel} flex flex-col gap-1`}>
      <span className={`${label} flex items-center gap-1.5`}>{icon}{title}</span>
      <div className="font-mono text-3xl font-semibold tabular-nums text-white leading-tight">{value}</div>
      {sub && <div className="text-xs text-zinc-400 tabular-nums">{sub}</div>}
      {children && <div className="mt-auto pt-2">{children}</div>}
    </div>
  );
}

const Delta = ({ v, unit = '' }: { v: number; unit?: string }) => (
  <span className={v > 0 ? 'text-emerald-300' : v < 0 ? 'text-rose-300' : 'text-zinc-400'}>
    {v > 0 ? '▲' : v < 0 ? '▼' : '•'} {Math.abs(Math.round(v * 10) / 10)}{unit}
  </span>
);

function PanelShell({ title, kicker, onClose, children }: { title: string; kicker?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="xl:hidden fixed inset-0 z-[45] bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={title}
        className={`${DRAWER} space-y-5`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {kicker && <div className="text-xs text-cyan-300 font-medium">{kicker}</div>}
            <div className="text-xl font-semibold text-white leading-tight">{title}</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ color: '#a1a1aa', background: 'transparent' }} className="p-1 rounded-md hover:bg-white/[0.08] cursor-pointer"><X size={18} /></button>
        </div>
        {children}
      </aside>
    </>
  );
}

function SetChips({ row }: { row: FitnessRow }) {
  const types = row.set_types ? row.set_types.split(',') : [];
  return (
    <div className="flex flex-wrap gap-1.5">
      {parseSets(row).map((s, i) => (
        <span key={i} className={`px-2 py-0.5 rounded-md font-mono text-xs tabular-nums ${types[i] === 'warm-up' ? 'bg-amber-400/10 text-amber-200/80' : 'bg-white/[0.06] text-zinc-100'}`}>
          {Math.round(s.lb)}×{s.reps}
        </span>
      ))}
    </div>
  );
}

// A row-shaped button that keeps global button styles out of the way
function RowButton({ onClick, active, className, children, title }: { onClick: () => void; active?: boolean; className?: string; children: React.ReactNode; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{ background: active ? 'rgba(34,211,238,0.08)' : undefined, color: 'inherit' }}
      className={`w-full text-left cursor-pointer rounded-lg border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
        active ? 'border-cyan-400/60' : 'border-white/[0.08] hover:bg-white/[0.04]'
      } ${className ?? ''}`}
    >
      {children}
    </button>
  );
}

// --- The overview ---

export function GymOverview({ history, planHistory, bodyWeightLb, routine, nextDay, loading }: {
  history: Record<string, FitnessRow[]>;
  planHistory: Record<string, FitnessRow[]>;
  bodyWeightLb: number;
  routine: Routine;
  nextDay: number;
  loading: boolean;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const today = localToday();
  const thisMonday = mondayOf(today);
  const weekNum = Math.round((tsOf(thisMonday) - tsOf(mondayOf(PLAN_START))) / (7 * DAY_MS)) + 1;
  const open = (d: Detail) => setDetail(cur => (cur && JSON.stringify(cur) === JSON.stringify(d) ? null : d));
  const isOpen = (d: Detail) => !!detail && JSON.stringify(detail) === JSON.stringify(d);

  // Every training day: all exercise rows on that date (body weight and markers left out)
  const sessions = useMemo<Session[]>(() => {
    const dayOf = new Map(assignedSessions(history).map(s => [s.date, s.day]));
    const byDate = new Map<string, FitnessRow[]>();
    Object.entries(history).forEach(([name, rows]) => {
      if (name === 'Body Weight' || name.startsWith('__')) return;
      rows.forEach(r => { if (isDated(r) && r.raw_logs) { const k = d10(r); byDate.set(k, [...(byDate.get(k) ?? []), r]); } });
    });
    return [...byDate.entries()].map(([date, rows]) => ({
      date, rows, day: dayOf.get(date) ?? null,
      sets: rows.reduce((s, r) => s + workingSets(r).length, 0),
      volume: rows.reduce((s, r) => s + rowVolume(r), 0),
    })).sort((a, b) => b.date.localeCompare(a.date));
  }, [history]);
  const byDate = useMemo(() => new Map(sessions.map(s => [s.date, s])), [sessions]);

  // Last 12 calendar weeks: sessions and volume
  const weeks = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const start = addDays(thisMonday, -7 * (11 - i));
    const end = addDays(start, 6);
    const inWeek = sessions.filter(s => s.date >= start && s.date <= end);
    return { start, label: shortDate(start), sessions: inWeek.length, volume: Math.round(inWeek.reduce((n, s) => n + s.volume, 0)), sets: inWeek.reduce((n, s) => n + s.sets, 0) };
  }), [sessions, thisMonday]);

  const stats = useMemo(() => {
    const thisWeek = weeks[11];
    const month = today.slice(0, 7);
    const thisMonth = sessions.filter(s => s.date.startsWith(month)).length;
    const lastMonthD = new Date(today + 'T12:00:00'); lastMonthD.setDate(1); lastMonthD.setMonth(lastMonthD.getMonth() - 1);
    const lastMonth = sessions.filter(s => s.date.startsWith(isoOf(lastMonthD).slice(0, 7))).length;
    // Week streak: consecutive calendar weeks with at least one session (this week counts once it has one)
    let streak = 0;
    for (let w = thisWeek.sessions ? thisMonday : addDays(thisMonday, -7); ; w = addDays(w, -7)) {
      const end = addDays(w, 6);
      if (sessions.some(s => s.date >= w && s.date <= end)) streak++; else break;
      if (streak > 520) break;
    }
    const vol4 = weeks.slice(8).reduce((n, w) => n + w.volume, 0);
    const volPrev4 = weeks.slice(4, 8).reduce((n, w) => n + w.volume, 0);
    return { thisWeek: thisWeek.sessions, thisMonth, lastMonth, streak, vol4, volChange: volPrev4 ? ((vol4 - volPrev4) / volPrev4) * 100 : 0 };
  }, [weeks, sessions, today, thisMonday]);

  const bw = useMemo(() => {
    const pts = (history['Body Weight'] || []).filter(r => isDated(r) && Number(r.one_rep_max_lbs) > 0)
      .map(r => ({ t: tsOf(d10(r)), v: Number(r.one_rep_max_lbs) })).sort((a, b) => a.t - b.t);
    const cutoff = tsOf(today) - 120 * DAY_MS;
    const recent = pts.filter(p => p.t >= cutoff);
    const latest = pts[pts.length - 1]?.v ?? bodyWeightLb;
    const monthAgo = [...pts].reverse().find(p => p.t <= tsOf(today) - 30 * DAY_MS)?.v;
    return { pts: recent.length >= 2 ? recent : pts.slice(-20), latest, change: monthAgo ? latest - monthAgo : 0 };
  }, [history, today, bodyWeightLb]);

  // Strength per ranked lift: current estimated max, its rank, and the per-session 1RM trend (6 months)
  const lifts = useMemo(() => Object.keys(STANDARDS).map(name => {
    const rows = (history[name] || []).filter(r => isDated(r) && Number(r.one_rep_max_lbs) > 0).sort((a, b) => a.workout_date.localeCompare(b.workout_date));
    const est = MAIN_LIFTS.includes(name)
      ? planMainLift(name, history[name] || [], bodyWeightLb)?.estMaxLb ?? null
      : rows.length ? Number(rows[rows.length - 1].one_rep_max_lbs) : null;
    const cutoff = tsOf(today) - 182 * DAY_MS;
    const pts = rows.map(r => ({ t: tsOf(d10(r)), v: Number(r.one_rep_max_lbs) })).filter(p => p.t >= cutoff);
    const base = pts.find(p => p.t >= tsOf(today) - 91 * DAY_MS)?.v;
    const best = Math.max(0, ...rows.map(r => Number(r.one_rep_max_lbs)));
    return { name, est, rank: est ? rankOf(name, est / bodyWeightLb) : null, pts, change3m: est && base ? est - base : 0, best, last: rows.length ? d10(rows[rows.length - 1]) : null };
  }), [history, bodyWeightLb, today]);
  const overall = overallRank(lifts.map(l => l.rank));

  // Working sets per muscle over the last 4 weeks
  const muscles = useMemo(() => {
    const from = addDays(today, -27);
    const m = new Map<string, number>();
    sessions.filter(s => s.date >= from).forEach(s => s.rows.forEach(r => m.set(muscleOf(r.exercise_name), (m.get(muscleOf(r.exercise_name)) ?? 0) + workingSets(r).length)));
    return [...m.entries()].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
  }, [sessions, today]);
  const maxMuscle = Math.max(1, ...muscles.map(m => m.sets));

  // Consistency grid: the last 18 weeks, Monday to Sunday
  const grid = useMemo(() => {
    const first = addDays(thisMonday, -7 * 17);
    const vols = sessions.map(s => s.volume).sort((a, b) => a - b);
    const q = (p: number) => vols[Math.floor(p * (vols.length - 1))] ?? 0;
    const cuts = [q(0.25), q(0.5), q(0.75)];
    return Array.from({ length: 18 }, (_, w) => Array.from({ length: 7 }, (_, d) => {
      const date = addDays(first, w * 7 + d);
      const s = byDate.get(date);
      const level = !s ? 0 : 1 + cuts.filter(c => s.volume > c).length;
      return { date, s, level, future: date > today };
    }));
  }, [sessions, byDate, thisMonday, today]);

  const nextDayObj = routine.days.find(d => Number(d.day_index) === nextDay) ?? routine.days[0];
  const lastByDay = useMemo(() => {
    const m = new Map<number, { last: string; count: number }>();
    sessions.forEach(s => { if (s.day && s.date >= mondayOf(PLAN_START)) { const c = m.get(s.day); m.set(s.day, { last: c?.last ?? s.date, count: (c?.count ?? 0) + 1 }); } });
    return m;
  }, [sessions]);

  if (loading) return <p className="px-10 py-10 text-sm text-zinc-500">Loading your history…</p>;

  const LEVEL_BG = ['bg-white/[0.04]', 'bg-cyan-400/25', 'bg-cyan-400/45', 'bg-cyan-400/70', 'bg-cyan-300'];

  return (
    <div className={`px-10 py-8 w-full transition-[padding] duration-300 ${detail ? 'xl:pr-[29.5rem]' : ''}`}>
      <div className="max-w-7xl mx-auto min-w-0 space-y-6">
        {/* Where you are */}
        <div className="flex items-end justify-between gap-6 flex-wrap">
          <div>
            <span className="text-xs font-medium text-cyan-300">Week {weekNum} of the plan · overview</span>
            <div className="text-4xl font-semibold tracking-tight text-white leading-tight mt-1.5">Training overview</div>
            <p className="text-sm text-zinc-400 mt-1.5">
              {sessions[0] ? `Last workout ${daysAgo(sessions[0].date)} · ${sessions.length} sessions logged` : 'No sessions yet'}
              {overall && <> · overall <span className={overall.tier >= 0 ? TIER_TEXT[overall.tier] : ''}>{overall.name}</span></>}
            </p>
          </div>
          <button
            onClick={() => open({ kind: 'day', day: nextDayObj.day_index })}
            style={{ color: 'inherit', background: isOpen({ kind: 'day', day: nextDayObj.day_index }) ? 'rgba(34,211,238,0.08)' : 'transparent' }}
            className="flex items-center gap-3 rounded-xl border border-cyan-400/40 px-4 py-3 text-left cursor-pointer hover:bg-cyan-400/[0.06]"
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400" aria-hidden />
            <span>
              <span className="block text-[11px] text-cyan-300">Up next · Day {nextDayObj.day_index}</span>
              <span className="block text-[15px] font-semibold text-white">{shortDayName(nextDayObj.name)}</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] text-zinc-500 ml-2"><Smartphone size={12} /> log on phone</span>
          </button>
        </div>

        {/* Hero stats */}
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          <Stat icon={<CalendarDays size={13} />} title="This week" value={<>{stats.thisWeek}<span className="text-base text-zinc-500"> / {routine.days.length}</span></>} sub="sessions vs plan">
            <div className="flex gap-1">
              {Array.from({ length: 7 }, (_, d) => {
                const date = addDays(thisMonday, d);
                const s = byDate.get(date);
                return <span key={d} title={`${weekdayShort(date)} ${shortDate(date)}${s ? ' · trained' : ''}`} className={`flex-1 h-2 rounded-sm ${s ? 'bg-cyan-400' : date > today ? 'bg-white/[0.03]' : 'bg-white/[0.08]'}`} />;
              })}
            </div>
          </Stat>
          <Stat icon={<Activity size={13} />} title="This month" value={stats.thisMonth} sub={<>{stats.lastMonth} last month</>} />
          <Stat icon={<Flame size={13} />} title="Week streak" value={stats.streak} sub="weeks in a row with a session" />
          <Stat icon={<Dumbbell size={13} />} title="Volume · 4 weeks" value={fmtK(stats.vol4)} sub={<><Delta v={stats.volChange} unit="%" /> vs 4 weeks before</>}>
            <Spark points={weeks.map(w => ({ t: tsOf(w.start), v: w.volume }))} height={32} fmt={(v, t) => `wk of ${shortDate(isoOf(new Date(t)))} · ${fmtK(v)} lb`} />
          </Stat>
          <Stat icon={<Scale size={13} />} title="Body weight" value={<>{Math.round(bw.latest * 10) / 10}<span className="text-base text-zinc-500"> lb</span></>} sub={<><Delta v={bw.change} unit=" lb" /> in 30 days</>}>
            <Spark points={bw.pts} height={32} fmt={(v, t) => `${shortDate(isoOf(new Date(t)))} · ${v.toFixed(1)} lb`} />
          </Stat>
        </div>

        {/* Strength */}
        <div>
          <div className="flex items-baseline justify-between mb-3">
            <div className="text-sm font-semibold text-zinc-200">Strength · estimated 1RM</div>
            <span className="text-[11px] text-zinc-500">click a lift for its history</span>
          </div>
          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
            {lifts.map(l => (
              <RowButton key={l.name} onClick={() => open({ kind: 'lift', name: l.name })} active={isOpen({ kind: 'lift', name: l.name })} className="bg-[#141518] p-4 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] font-medium text-zinc-200">{SHORT_NAME[l.name] ?? l.name}</span>
                  {l.rank && <span className={`text-xs ${l.rank.tier >= 0 ? TIER_TEXT[l.rank.tier] : 'text-zinc-400'}`}>{l.rank.name}</span>}
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-white leading-none">
                  {l.est ? Math.round(l.est) : '—'}<span className="text-xs font-normal text-zinc-500"> lb</span>
                  {l.change3m !== 0 && <span className="text-xs font-normal ml-2"><Delta v={l.change3m} unit=" · 3 mo" /></span>}
                </div>
                <Spark points={l.pts} height={40} fmt={(v, t) => `${shortDate(isoOf(new Date(t)))} · ${Math.round(v)} lb`} />
                <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div className={`h-full rounded-full ${l.rank && l.rank.tier >= 0 ? TIER_BAR[l.rank.tier] : 'bg-zinc-600'}`} style={{ width: `${Math.round((l.rank?.progress ?? 0) * 100)}%` }} />
                </div>
                <div className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {l.rank ? `${l.rank.ratio.toFixed(2)}× BW` : 'no data'}
                  {l.rank?.next && l.est ? ` · +${Math.max(1, Math.ceil(l.rank.next.ratio * bodyWeightLb - l.est))} lb to ${l.rank.next.name}` : ''}
                </div>
              </RowButton>
            ))}
          </div>
        </div>

        {/* Volume + consistency | muscle split */}
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(24rem,1fr))]">
          <div className={`${panel} space-y-4`}>
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold text-zinc-200">Weekly volume</div>
              <span className="text-[11px] text-zinc-500">lb lifted · last 12 weeks</span>
            </div>
            <div style={{ height: 150 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeks} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} interval={1} />
                  <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={fmtK} width={48} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={{ background: '#0d0e10', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: '#e4e4e7' }}
                    formatter={(v: number, _n, item) => [`${v.toLocaleString()} lb · ${(item.payload as { sessions: number }).sessions} sessions`, 'Volume']}
                    labelFormatter={l => `Week of ${l}`}
                  />
                  <Bar isAnimationActive={false} dataKey="volume" fill={CYAN} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-2">
                <span className={label}>Consistency · 18 weeks</span>
                <span className="flex items-center gap-1 text-[10px] text-zinc-500">less {LEVEL_BG.map((c, i) => <span key={i} className={`w-2.5 h-2.5 rounded-[3px] ${c}`} />)} more volume</span>
              </div>
              <div className="flex gap-[3px]">
                <div className="flex flex-col gap-[3px] pr-1 text-[9px] text-zinc-600 leading-none">
                  {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => <span key={i} className="h-3 flex items-center">{d}</span>)}
                </div>
                {grid.map((col, w) => (
                  <div key={w} className="flex-1 flex flex-col gap-[3px]">
                    {col.map(c => c.s ? (
                      <button
                        key={c.date}
                        onClick={() => open({ kind: 'session', date: c.date })}
                        title={`${longDate(c.date)} · ${c.s.sets} sets · ${fmtK(c.s.volume)} lb`}
                        aria-label={`${longDate(c.date)} session`}
                        style={{ padding: 0 }}
                        className={`h-3 rounded-[3px] cursor-pointer ${LEVEL_BG[c.level]} ${isOpen({ kind: 'session', date: c.date }) ? 'ring-2 ring-white' : 'hover:ring-1 hover:ring-white/60'}`}
                      />
                    ) : (
                      <span key={c.date} title={c.future ? undefined : longDate(c.date)} className={`h-3 rounded-[3px] ${c.future ? '' : LEVEL_BG[0]}`} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={`${panel} space-y-3`}>
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold text-zinc-200">Muscle split</div>
              <span className="text-[11px] text-zinc-500">working sets · last 4 weeks</span>
            </div>
            {muscles.length === 0 && <p className="text-[13px] text-zinc-500">Nothing logged in the last 4 weeks.</p>}
            <ul className="space-y-1">
              {muscles.map(m => (
                <li key={m.muscle}>
                  <RowButton onClick={() => open({ kind: 'muscle', muscle: m.muscle })} active={isOpen({ kind: 'muscle', muscle: m.muscle })} className="px-3 py-2 border-transparent">
                    <div className="flex items-center gap-3">
                      <span className="w-28 shrink-0 text-[13px] text-zinc-200">{cap(m.muscle)}</span>
                      <span className="flex-1 h-2 rounded-full bg-white/[0.05] overflow-hidden">
                        <span className="block h-full rounded-full bg-cyan-400/80" style={{ width: `${(m.sets / maxMuscle) * 100}%` }} />
                      </span>
                      <span className="w-14 text-right font-mono text-xs tabular-nums text-zinc-300">{m.sets} sets</span>
                    </div>
                  </RowButton>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Recent sessions | the plan */}
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(24rem,1fr))]">
          <div className={`${panel} space-y-3`}>
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold text-zinc-200">Recent sessions</div>
              <span className="text-[11px] text-zinc-500">click for sets</span>
            </div>
            <ol className="relative space-y-2 pl-4 before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-white/10">
              {sessions.slice(0, 8).map(s => {
                const day = s.day ? routine.days.find(d => Number(d.day_index) === s.day) : null;
                return (
                  <li key={s.date} className="relative">
                    <span className="absolute -left-4 top-3.5 w-[11px] h-[11px] rounded-full border-2 border-[#141518] bg-cyan-400" aria-hidden />
                    <RowButton onClick={() => open({ kind: 'session', date: s.date })} active={isOpen({ kind: 'session', date: s.date })} className="px-3 py-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-medium text-white">{day ? shortDayName(day.name) : 'Extra session'}</span>
                        <span className="text-[11px] text-zinc-500">{weekdayShort(s.date)} {shortDate(s.date)} · {daysAgo(s.date)}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                        {s.rows.length} exercises · {s.sets} working sets · {fmtK(s.volume)} lb
                      </div>
                    </RowButton>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className={`${panel} space-y-3`}>
            <div className="flex items-baseline justify-between">
              <div className="text-sm font-semibold text-zinc-200">The plan · {routine.days.length}-day cycle</div>
              <span className="text-[11px] text-zinc-500">click a day for its targets</span>
            </div>
            <ul className="space-y-2">
              {routine.days.map(d => {
                const info = lastByDay.get(Number(d.day_index));
                const next = Number(d.day_index) === nextDay;
                return (
                  <li key={d.id}>
                    <RowButton onClick={() => open({ kind: 'day', day: d.day_index })} active={isOpen({ kind: 'day', day: d.day_index })} className="px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <span className={`w-7 h-7 shrink-0 rounded-md flex items-center justify-center font-mono text-xs ${next ? 'bg-cyan-400 text-slate-900 font-semibold' : 'bg-white/[0.06] text-zinc-300'}`}>{d.day_index}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[13px] font-medium text-white">{shortDayName(d.name)}{next && <span className="ml-2 text-[11px] text-cyan-300 font-normal">up next</span>}</span>
                            <span className="text-[11px] text-zinc-500 tabular-nums">{info ? `${info.count}× · last ${shortDate(info.last)}` : 'not done yet'}</span>
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate">{focusOf(d.name)} · {d.exercises.map(e => displayName(e.name)).join(', ')}</div>
                        </div>
                        <ChevronRight size={14} className="text-zinc-600 shrink-0" />
                      </div>
                    </RowButton>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      {detail?.kind === 'lift' && (
        <ExerciseHistory drawer name={detail.name} rows={history[detail.name] || []} bodyWeightRows={history['Body Weight'] || []} onClose={() => setDetail(null)} />
      )}
      {detail?.kind === 'session' && byDate.get(detail.date) && (
        <SessionDetail session={byDate.get(detail.date)!} routine={routine} onClose={() => setDetail(null)} onLift={name => setDetail({ kind: 'lift', name })} />
      )}
      {detail?.kind === 'muscle' && (
        <MuscleDetail muscle={detail.muscle} sessions={sessions} thisMonday={thisMonday} onClose={() => setDetail(null)} onLift={name => setDetail({ kind: 'lift', name })} />
      )}
      {detail?.kind === 'day' && (
        <DayDetail day={routine.days.find(d => d.day_index === detail.day)!} planHistory={planHistory} bodyWeightLb={bodyWeightLb} next={Number(detail.day) === nextDay}
          onClose={() => setDetail(null)} onLift={name => setDetail({ kind: 'lift', name })} />
      )}
    </div>
  );
}

// --- Detail panels ---

function SessionDetail({ session, routine, onClose, onLift }: { session: Session; routine: Routine; onClose: () => void; onLift: (name: string) => void }) {
  const day = session.day ? routine.days.find(d => Number(d.day_index) === session.day) : null;
  const order = day ? day.exercises.map(e => e.name.trim()) : [];
  const rows = [...session.rows].sort((a, b) => {
    const ia = order.indexOf(a.exercise_name.trim()), ib = order.indexOf(b.exercise_name.trim());
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return (
    <PanelShell kicker={longDate(session.date)} title={day ? shortDayName(day.name) : 'Extra session'} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {[['Exercises', session.rows.length], ['Working sets', session.sets], ['Volume', `${fmtK(session.volume)} lb`]].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-black/25 border border-white/[0.08] p-2.5">
            <div className="text-[11px] text-zinc-500">{k}</div>
            <div className="font-mono text-lg font-semibold tabular-nums text-white">{v}</div>
          </div>
        ))}
      </div>
      <ul className="space-y-2">
        {rows.map(r => (
          <li key={r.exercise_name}>
            <RowButton onClick={() => onLift(r.exercise_name)} className="px-3 py-2.5 space-y-2 bg-black/20">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-zinc-100">{displayName(r.exercise_name)}</span>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {Number(r.one_rep_max_lbs) > 0 ? `1RM ${Math.round(Number(r.one_rep_max_lbs))} · ` : ''}vol {fmtK(rowVolume(r))}
                </span>
              </div>
              <SetChips row={r} />
              {r.notes && <p className="text-[12px] text-zinc-400 italic">“{r.notes}”</p>}
            </RowButton>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-zinc-500">Warm-ups in amber. Click an exercise for its full history.</p>
    </PanelShell>
  );
}

function MuscleDetail({ muscle, sessions, thisMonday, onClose, onLift }: {
  muscle: string; sessions: Session[]; thisMonday: string; onClose: () => void; onLift: (name: string) => void;
}) {
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(thisMonday, -7 * (11 - i));
    const end = addDays(start, 6);
    const sets = sessions.filter(s => s.date >= start && s.date <= end)
      .reduce((n, s) => n + s.rows.filter(r => muscleOf(r.exercise_name) === muscle).reduce((k, r) => k + workingSets(r).length, 0), 0);
    return { label: shortDate(start), sets };
  });
  const ex = new Map<string, { last: string; count: number; best: number }>();
  sessions.forEach(s => s.rows.forEach(r => {
    if (muscleOf(r.exercise_name) !== muscle) return;
    const c = ex.get(r.exercise_name);
    ex.set(r.exercise_name, { last: c?.last ?? s.date, count: (c?.count ?? 0) + 1, best: Math.max(c?.best ?? 0, Number(r.one_rep_max_lbs) || 0) });
  }));
  const list = [...ex.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last));
  return (
    <PanelShell kicker="Muscle group" title={cap(muscle)} onClose={onClose}>
      <div>
        <span className={label}>Working sets per week · 12 weeks</span>
        <div style={{ height: 140 }} className="mt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeks} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="label" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} interval={2} />
              <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={{ background: '#0d0e10', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 12 }}
                labelStyle={{ color: '#e4e4e7' }} labelFormatter={l => `Week of ${l}`} formatter={(v: number) => [`${v} sets`, cap(muscle)]} />
              <Bar isAnimationActive={false} dataKey="sets" fill={CYAN} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="space-y-2">
        <span className={label}>Exercises</span>
        <ul className="space-y-2">
          {list.map(([name, v]) => (
            <li key={name}>
              <RowButton onClick={() => onLift(name)} className="px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium text-zinc-100">{displayName(name)}</span>
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">{v.best ? `best 1RM ${Math.round(v.best)} lb` : ''}</span>
                </div>
                <div className="text-[11px] text-zinc-500">{v.count} sessions · last {daysAgo(v.last)}</div>
              </RowButton>
            </li>
          ))}
        </ul>
      </div>
    </PanelShell>
  );
}

function DayDetail({ day, planHistory, bodyWeightLb, next, onClose, onLift }: {
  day: RoutineDay; planHistory: Record<string, FitnessRow[]>; bodyWeightLb: number; next: boolean; onClose: () => void; onLift: (name: string) => void;
}) {
  const plans = useMemo(() => day.exercises.map(ex => MAIN_LIFTS.includes(ex.name)
    ? planMainLift(ex.name, planHistory[ex.name] || [], bodyWeightLb)
    : planAccessoryOptions(ex.name, planHistory, accessorySets(day.day_index, ex.name, ex.setcount), ex.timer, day.exercises.map(e => e.name))), [day, planHistory, bodyWeightLb]);
  const lbl = (lb: number, pull: boolean) => {
    if (!pull) return `${lb} lb`;
    const added = Math.round((lb - bodyWeightLb) / 5) * 5;
    return added <= 0 ? 'BW' : `+${added} lb`;
  };
  return (
    <PanelShell kicker={`Day ${day.day_index}${next ? ' · up next' : ''} · ${focusOf(day.name)}`} title={shortDayName(day.name)} onClose={onClose}>
      <p className="text-[12px] text-zinc-400 flex items-center gap-1.5"><Smartphone size={13} className="shrink-0" /> Current targets. Start and log this workout from /gym on your phone.</p>
      <ul className="space-y-2">
        {plans.map((p, i) => {
          const name = p === null ? day.exercises[i].name : Array.isArray(p) ? (p.reduce((b, o) => ((o.lastDate ?? '') > (b.lastDate ?? '') ? o : b), p[0])).plan.name : p.name;
          return (
            <li key={i}>
              <RowButton onClick={() => onLift(name)} className="px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium text-zinc-100">{displayName(name)}</span>
                  <span className="text-[11px] text-zinc-500">{cap(muscleOf(name))}</span>
                </div>
                <div className="mt-1 font-mono text-[13px] tabular-nums">
                  {p === null ? <span className="text-zinc-500">no history yet</span>
                    : Array.isArray(p) ? (() => { const o = p.reduce((b, x) => ((x.lastDate ?? '') > (b.lastDate ?? '') ? x : b), p[0]); return (
                      <span className="text-zinc-200">{o.plan.lb !== null ? `${o.estimated ? '~' : ''}${o.plan.lb} lb` : '—'} <span className="text-cyan-300">{o.plan.sets}×{o.plan.repLow}–{o.plan.repHigh}</span></span>
                    ); })()
                    : (
                      <span className="text-zinc-200">
                        Top {lbl(p.top.lb, p.isPullUp)} <span className="text-cyan-300">×{p.top.reps}</span>
                        <span className="text-zinc-400"> · {p.backoff.sets}×{p.backoff.reps} @ {lbl(p.backoff.lb, p.isPullUp)}</span>
                        <span className="block text-[11px] text-zinc-500">{p.phase === 'deload' ? 'Deload' : `Wave week ${p.phase} of 4`} · cycle {p.cycle} · est. max {Math.round(p.estMaxLb)} lb</span>
                      </span>
                    )}
                </div>
              </RowButton>
            </li>
          );
        })}
      </ul>
    </PanelShell>
  );
}
