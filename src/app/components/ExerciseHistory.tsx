import { useEffect, useMemo, useState } from 'react';
import { localToday } from '../lib/gymPlan';
import { X } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EffortCheck, FitnessRow, MAIN_LIFTS, PLAN_START, effortCheck, effortTrend, epley, parseSets, planMainLift, toKg, workingSets } from '../lib/gymPlan';
import { displayName } from '../lib/exerciseMedia';
import { STANDARDS, TIERS, TIER_BAR, TIER_TEXT, rankOf } from '../lib/strengthStandards';
import { Label, num } from './appkit';
import { GYM, INSET, SHEET, SetMark, chipCls, pillCls, setTone } from './gymkit';
import { EditButton, RowEditing, SetEditor } from './SetEditor';

type Metric = 'oneRm' | 'volume' | 'multiplier' | 'added' | 'addedMult';
type Range = '1M' | '3M' | '6M' | '1Y' | 'ALL' | 'CUSTOM';

const METRICS: { id: Metric; label: string; hint: string }[] = [
  { id: 'oneRm', label: 'Est. 1RM', hint: 'Estimated one-rep max' },
  { id: 'volume', label: 'Volume', hint: 'Total weight lifted per session (sets × reps × weight)' },
  { id: 'multiplier', label: '× Bodyweight', hint: 'Estimated 1RM divided by your body weight that day' },
];
// Weighted pull-ups only: the weight hanging from the belt, alone and relative to body weight
const ADDED_METRICS: { id: Metric; label: string; hint: string }[] = [
  { id: 'added', label: 'Added weight', hint: 'Estimated 1RM minus your body weight that day' },
  { id: 'addedMult', label: 'Added ÷ BW', hint: 'Added weight divided by your body weight that day' },
];
const isRatio = (m: Metric) => m === 'multiplier' || m === 'addedMult';
const RANGES: { id: Range; label: string }[] = [
  { id: '1M', label: '1M' }, { id: '3M', label: '3M' }, { id: '6M', label: '6M' }, { id: '1Y', label: '1Y' }, { id: 'ALL', label: 'All' },
];
const DAYS: Record<string, number> = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365 };

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}/.test(d);
const ts = (d: string) => new Date(d.slice(0, 10) + 'T12:00:00').getTime();
const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const fmtDay = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function fmtValue(metric: Metric, v: number) {
  if (isRatio(metric)) return `${v.toFixed(2)}×`;
  return `${Math.round(v).toLocaleString()} lb`;
}

const sessionDate = (d: string) => {
  const dt = new Date(d.slice(0, 10) + 'T12:00:00');
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: dt.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
};

// Every logged session for this exercise, newest first: sets, est. 1RM, volume and any note
function SessionList({ name, rows, pullUpBw, bodyWeightLb, editing }: { editing: RowEditing; name: string; rows: FitnessRow[]; pullUpBw?: (date: string) => number; bodyWeightLb: number }) {
  const [shown, setShown] = useState(8);
  const [open, setOpen] = useState<string | null>(null);   // date of the session being edited
  const sessions = useMemo(() => rows.filter(r => isDate(r.workout_date) && r.raw_logs)
    .sort((a, b) => b.workout_date.localeCompare(a.workout_date)), [rows]);
  // Main lifts: what the plan prescribed before each session (replayed from the history before it) vs what was done
  const targets = useMemo(() => {
    const out = new Map<string, { lb: number; reps: number; wave: string; did: { lb: number; reps: number }; hit: boolean; effort: EffortCheck | null }>();
    if (!MAIN_LIFTS.includes(name)) return out;
    for (const r of sessions) {
      if (r.workout_date < PLAN_START) continue;
      const bw = pullUpBw ? pullUpBw(r.workout_date) || bodyWeightLb : bodyWeightLb;
      const plan = planMainLift(name, rows.filter(x => x.workout_date < r.workout_date), bw);
      const sets = workingSets(r).map(x => ({ ...x, lb: pullUpBw && x.lb < bw * 0.6 ? x.lb + bw : x.lb }));
      const top = sets.reduce<{ lb: number; reps: number } | null>((b, x) => (!b || x.lb > b.lb || (x.lb === b.lb && x.reps > b.reps) ? x : b), null);
      if (!plan || !top) continue;
      out.set(r.workout_date, { ...plan.top, wave: plan.phase === 'deload' ? 'Deload' : `Wave ${plan.phase}`, did: top, hit: epley(top.lb, top.reps) >= epley(plan.top.lb, plan.top.reps) * 0.995,
        effort: effortCheck(plan.backoff, sets) });
    }
    return out;
  }, [sessions, rows, name, pullUpBw, bodyWeightLb]);
  // Last 6 judged sessions (newest first): of those with the top set tagged F (last rep), how often did the back-offs fall short?
  const trend = useMemo(() => effortTrend(sessions.filter(r => targets.has(r.workout_date)).slice(0, 6).map(r => targets.get(r.workout_date)!.effort)), [sessions, targets]);
  if (!sessions.length) return null;
  const today = localToday();
  return (
    <div className="space-y-2">
      <Label>Sessions · {sessions.length}</Label>
      {trend && (
        <div className={`rounded-xl border px-3 py-2 text-[12px] leading-relaxed ${trend.costly * 2 >= trend.lastReps ? 'border-gold-300/25 bg-gold-300/[0.05] text-gold-100' : 'border-emerald-300/20 bg-emerald-300/[0.04] text-zinc-300'}`}>
          <span className="font-semibold text-white">Effort · </span>{trend.text}
        </div>
      )}
      <ul className="space-y-2">
        {sessions.slice(0, shown).map(r => {
          // Weighted pull-ups are stored as total load (body + added): show the added weight, with the total beside it.
          // Older rows logged added weight only (well under body weight): those show as added, no total.
          const bw = pullUpBw ? pullUpBw(r.workout_date) : 0;
          const sets = parseSets(r).map(s => {
            const total = s.lb;
            const hasTotal = bw > 0 && total >= bw * 0.6;
            return { ...s, added: pullUpBw ? (hasTotal ? Math.max(0, total - bw) : total) : null, total: hasTotal ? total : null };
          });
          const vol = Number(r.total_volume_lbs) || sets.reduce((n, s) => n + s.lb * s.reps, 0);
          return (
            <li key={r.workout_date} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-medium text-zinc-200">{r.workout_date.slice(0, 10) === today ? 'Today' : sessionDate(r.workout_date)}</span>
                <span className="text-[11.5px] text-zinc-500" style={num}>
                  {Number(r.one_rep_max_lbs) > 0 ? `1RM ${Math.round(Number(r.one_rep_max_lbs))} lb · ` : ''}vol {Math.round(vol).toLocaleString()}
                </span>
              </div>
              {targets.get(r.workout_date) && (() => {
                const t = targets.get(r.workout_date)!;
                return (<>
                  <div className="mt-1.5 flex items-center gap-2 text-[11.5px]" style={num}>
                    <span className={pillCls(t.hit ? 'gym' : 'rose')}>{t.hit ? 'Hit' : 'Missed'}</span>
                    <span className="text-zinc-400">Target {Math.round(t.lb)}×{t.reps} · did {Math.round(t.did.lb)}×{t.did.reps} · {t.wave}</span>
                  </div>
                  {t.effort && (
                    <div className={`mt-1 text-[11.5px] ${t.effort.verdict === 'cost' ? 'text-gold-300' : 'text-emerald-300/90'}`} style={num}>
                      Effort: {t.effort.text}
                    </div>
                  )}
                </>);
              })()}
              {open === r.workout_date ? (
                <div className="mt-2"><SetEditor row={r} bodyWeightLb={bw} editing={editing} onClose={() => setOpen(null)} /></div>
              ) : (<>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {sets.map((s, i) => (
                  <span key={i} className={`${pillCls(setTone(s.type))} text-xs ${s.type === 'default' ? 'text-zinc-100' : ''}`} style={num}>
                    {s.added === null ? `${Math.round(s.lb * 10) / 10}×${s.reps}` : `+${Math.round(s.added * 10) / 10}×${s.reps}`}
                    {s.total !== null && <span className="text-zinc-500"> ({Math.round(s.total)})</span>}
                    <SetMark type={s.type} />
                  </span>
                ))}
                <span className="ml-auto"><EditButton row={r} editing={editing} onClick={() => setOpen(r.workout_date)} label={`Edit ${sessionDate(r.workout_date)}`} /></span>
              </div>
              {r.notes && r.notes.trim() && <p className="mt-2 text-[12px] text-zinc-400 whitespace-pre-wrap break-words">{r.notes.trim()}</p>}
              </>)}
            </li>
          );
        })}
      </ul>
      {sessions.length > shown && (
        <button onClick={() => setShown(n => n + 10)} className="w-full py-2 rounded-full border border-white/10 bg-white/[0.03] text-xs font-medium text-zinc-300! hover:bg-white/[0.07] cursor-pointer">
          Show older sessions ({sessions.length - shown} more)
        </button>
      )}
      <p className="text-[11px] text-zinc-600">Amber sets are warm-ups, F went to failure, D is a drop set.{pullUpBw ? ' Pull-ups show added weight, with total load (body + added) in brackets.' : ''}</p>
    </div>
  );
}

// Desktop overview (GymOverview): a right-hand drawer, fixed to the viewport, instead of the phone's bottom sheet
export const DRAWER = `panel-in fixed inset-y-0 right-0 z-50 w-[27rem] max-w-full overflow-y-auto border-l ${SHEET} p-5`;

export function ExerciseHistory({ name, rows, bodyWeightRows, onClose, editing, drawer = false }: {
  editing: RowEditing;
  drawer?: boolean;
  name: string;
  rows: FitnessRow[];
  bodyWeightRows: FitnessRow[];
  onClose: () => void;
}) {
  const [metric, setMetric] = useState<Metric>('oneRm');
  const [range, setRange] = useState<Range>('1M');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // One point per session: est. 1RM, volume, and 1RM relative to body weight on that day
  const bwSeries = useMemo(() => bodyWeightRows.filter(r => isDate(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
    .map(r => ({ t: ts(r.workout_date), lb: Number(r.one_rep_max_lbs) })).sort((a, b) => a.t - b.t), [bodyWeightRows]);
  // body weight on a given day (the latest weigh-in on or before it)
  const bwAt = (date: string | number) => {
    const t = typeof date === 'number' ? date : ts(date);
    let w = bwSeries[0]?.lb ?? 0;
    for (const b of bwSeries) { if (b.t <= t) w = b.lb; else break; }
    return w;
  };
  const points = useMemo(() => {
    return rows.filter(r => isDate(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
      .map(r => {
        const t = ts(r.workout_date);
        const oneRm = Number(r.one_rep_max_lbs);
        const volume = Number(r.total_volume_lbs) || parseSets(r).reduce((s, x) => s + x.lb * x.reps, 0);
        const w = bwAt(t);
        // Weighted pull-ups are stored as total load; older rows logged added weight only
        const added = name === 'Weighted Pull-Up' ? (w > 0 && oneRm >= w * 0.6 ? Math.max(0, oneRm - w) : oneRm) : 0;
        return { t, oneRm, volume, multiplier: w > 0 ? oneRm / w : 0, added, addedMult: w > 0 ? added / w : 0 };
      })
      .sort((a, b) => a.t - b.t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, bwSeries, name]);

  const visible = useMemo(() => {
    if (range === 'ALL') return points;
    if (range === 'CUSTOM') {
      const a = from ? ts(from) : -Infinity;
      const b = to ? ts(to) : Infinity;
      return points.filter(p => p.t >= a && p.t <= b);
    }
    const cutoff = Date.now() - DAYS[range] * 86400000;
    return points.filter(p => p.t >= cutoff);
  }, [points, range, from, to]);

  // Strength rank uses the latest session overall (not just the visible range)
  const bwLatest = [...bodyWeightRows].filter(r => isDate(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
    .sort((a, b) => a.workout_date.localeCompare(b.workout_date)).pop();
  const bwNow = bwLatest ? Number(bwLatest.one_rep_max_lbs) : 0;
  let estNow = points.length ? points[points.length - 1].oneRm : 0;
  if (name === 'Weighted Pull-Up' && bwNow > 0 && estNow < bwNow * 0.6) estNow += bwNow; // older rows logged added weight only
  const rank = STANDARDS[name] && bwNow > 0 && estNow > 0 ? rankOf(name, estNow / bwNow) : null;

  const values = visible.map(p => p[metric]);
  const latest = values[values.length - 1];
  const first = values[0];
  const best = values.length ? Math.max(...values) : 0;
  const change = values.length > 1 && first > 0 ? ((latest - first) / first) * 100 : null;
  const firstT = points[0]?.t;
  const lastT = points[points.length - 1]?.t;

  const pill = chipCls;

  return (
    <>
      <div className="xl:hidden fixed inset-0 z-[45] bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        role="region"
        key={name}
        aria-label={`${displayName(name)} history`}
        className={drawer ? `${DRAWER} space-y-4` : `panel-in fixed inset-x-0 bottom-0 z-50 max-h-[88vh] overflow-y-auto rounded-t-3xl border ${SHEET} p-5 space-y-4
                   xl:static xl:z-auto xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto xl:rounded-2xl xl:border-white/[0.08] xl:sticky xl:top-24 xl:self-start`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] uppercase tracking-[0.1em] font-medium text-emerald-300">History</span>
            <h2 style={{ margin: '0.2rem 0 0' }} className="text-lg font-semibold text-white leading-tight">{displayName(name)}</h2>
          </div>
          <button onClick={onClose} aria-label="Close history" className="p-1.5 rounded-full border border-white/10 text-zinc-400! hover:text-white! hover:bg-white/10 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        {points.length === 0 ? (
          <p className="text-sm text-zinc-400">No logged sessions yet. Log it in Jefit and sync.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {(name === 'Weighted Pull-Up' ? [...METRICS, ...ADDED_METRICS] : METRICS).map(m => (
                <button key={m.id} title={m.hint} onClick={() => setMetric(m.id)} className={pill(metric === m.id)}>{m.label}</button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Latest', value: latest !== undefined ? fmtValue(metric, latest) : '–' },
                { label: 'Best', value: values.length ? fmtValue(metric, best) : '–' },
                { label: 'Change', value: change === null ? '–' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`, tone: change === null ? '' : change >= 0 ? 'text-emerald-300' : 'text-gold-300' },
              ].map(s => (
                <div key={s.label} className={`${INSET} px-3 py-2.5`}>
                  <Label>{s.label}</Label>
                  <span className={`block mt-1 text-[17px] font-semibold tracking-tight ${s.tone || 'text-white'}`} style={num}>{s.value}</span>
                </div>
              ))}
            </div>

            {rank && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label>Strength rank</Label>
                  <span className={`text-sm font-semibold ${rank.tier >= 0 ? TIER_TEXT[rank.tier] : 'text-zinc-400'}`}>{rank.name}</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {TIERS.map((t, i) => (
                    <div key={t} title={`${t}: ${STANDARDS[name][i]}× bodyweight`}>
                      <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                        <div className={`h-full ${TIER_BAR[i]}`} style={{ width: i < rank.tier ? '100%' : i === rank.tier ? `${Math.round(rank.progress * 100)}%` : '0%' }} />
                      </div>
                      <div className={`text-[10px] mt-1 truncate ${i === rank.tier ? TIER_TEXT[i] : 'text-zinc-600'}`}>{t}</div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-zinc-400" style={num}>
                  {rank.ratio.toFixed(2)}× bodyweight
                  {rank.next && ` · +${Math.max(1, Math.ceil(rank.next.ratio * bwNow - estNow))} lb to ${rank.next.name}`}
                </p>
              </div>
            )}

            <div className="h-56 -mx-2">
              {visible.length < 2 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-zinc-500 px-6 text-center">
                  {visible.length === 1 ? 'Only one session in this range. Widen it to see a trend.' : 'No sessions in this range.'}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={visible} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="hist-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={GYM} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={GYM} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="color-mix(in srgb, var(--color-white,#fff) 5%, transparent)" vertical={false} />
                    <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtDate}
                      tick={{ fill: 'var(--color-zinc-500,#71717a)', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={32} />
                    <YAxis domain={['auto', 'auto']} width={44} tick={{ fill: 'var(--color-zinc-500,#71717a)', fontSize: 10 }} axisLine={false} tickLine={false}
                      tickFormatter={v => (isRatio(metric) ? Number(v).toFixed(2) : Math.round(Number(v)).toLocaleString())} />
                    <Tooltip
                      cursor={{ stroke: 'color-mix(in srgb, var(--acc-gym,#6ee7b7) 40%, transparent)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const p = payload[0].payload as { t: number; oneRm: number; volume: number; multiplier: number; added: number; addedMult: number };
                        return (
                          <div className="rounded-xl border border-white/10 bg-[var(--raise,#0f1012)]/95 backdrop-blur-xl px-3 py-2 text-[11px] text-zinc-300 shadow-xl" style={num}>
                            <div className="font-bold text-white mb-1">{fmtDay(p.t)}</div>
                            <div>1RM <b className="text-white tabular-nums">{Math.round(p.oneRm)} lb</b> <span className="text-zinc-500">({toKg(p.oneRm).toFixed(1)} kg)</span></div>
                            <div>Volume <b className="text-white tabular-nums">{Math.round(p.volume).toLocaleString()} lb</b></div>
                            {name === 'Weighted Pull-Up' && <div>Added <b className="text-white tabular-nums">+{Math.round(p.added)} lb</b>{p.addedMult > 0 && <span className="text-zinc-500"> ({p.addedMult.toFixed(2)}× BW)</span>}</div>}
                            {p.multiplier > 0 && <div>× BW <b className="text-white tabular-nums">{p.multiplier.toFixed(2)}×</b></div>}
                          </div>
                        );
                      }}
                    />
                    <Area type="monotone" dataKey={metric} stroke={GYM} strokeWidth={2.5} fill="url(#hist-fill)"
                      dot={{ r: 3, fill: GYM, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive animationDuration={700} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {RANGES.map(r => (
                  <button key={r.id} onClick={() => setRange(r.id)} className={pill(range === r.id)}>{r.label}</button>
                ))}
                <button
                  onClick={() => {
                    setRange('CUSTOM');
                    if (!from && firstT) setFrom(iso(firstT));
                    if (!to && lastT) setTo(iso(lastT));
                  }}
                  className={pill(range === 'CUSTOM')}
                >
                  Custom
                </button>
              </div>
              {range === 'CUSTOM' && (
                <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                  <input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}
                    className="bg-white/[0.04] border border-white/10 rounded-full px-3 py-1 text-zinc-200 [color-scheme:dark]" />
                  <span>to</span>
                  <input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}
                    className="bg-white/[0.04] border border-white/10 rounded-full px-3 py-1 text-zinc-200 [color-scheme:dark]" />
                </div>
              )}
              <p className="text-[11px] text-zinc-500">{visible.length} session{visible.length === 1 ? '' : 's'} shown</p>
            </div>

            <SessionList name={name} rows={rows} pullUpBw={name === 'Weighted Pull-Up' ? bwAt : undefined} bodyWeightLb={bwNow || 160} editing={editing} />
          </>
        )}
      </div>
    </>
  );
}
