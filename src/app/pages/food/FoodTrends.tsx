import { useId, useMemo, useState } from 'react';
import { FoodEntry } from '../../lib/trackStore';
import { Targets, Weigh, addDays, dailyTotals, todayKey } from '../../lib/food';
import { fmtN, fmtDay, h2Style, useIsDesktop, WEIGHT } from './ui';
import { Card } from './Card';
import { ACC, num as tnum } from '../../components/appkit';

// Three single-series charts (one y-scale each): kcal bars vs target, protein line vs target, body weight.
// Tap or hover a day to read its values.

export function TrendsView({ entries, weights, targets }: { entries: FoodEntry[]; weights: Weigh[]; targets: Targets }) {
  const [range, setRange] = useState<7 | 30>(7);
  const today = todayKey();
  const days = useMemo(() => Array.from({ length: range }, (_, i) => addDays(today, i - range + 1)), [range, today]);
  const totals = useMemo(() => dailyTotals(entries), [entries]);
  const wBy = useMemo(() => Object.fromEntries(weights.map(w => [w.date, w.kg])), [weights]);
  const kcal = days.map(d => totals[d]?.kcal ?? null);
  const prot = days.map(d => totals[d]?.protein ?? null);
  const wt = days.map(d => wBy[d] ?? null);
  const logged = kcal.filter((v): v is number => v !== null);
  const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  const desk = useIsDesktop();   // desktop: calories full width, protein + weight side by side, wider viewBoxes

  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 gap-1">
          {([7, 30] as const).map(r => (
            <button key={r} onClick={() => setRange(r)} className={`whitespace-nowrap rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors ${range === r ? 'bg-amber-300/15 text-amber-200! shadow-[inset_0_0_0_1px_rgba(252,211,77,0.25)]' : 'text-zinc-400! hover:text-white!'}`}>{r} days</button>
          ))}
        </div>
        <span className="ml-auto text-[12px] text-zinc-400" style={tnum}>{avg !== null ? <>avg <span className="text-zinc-100">{fmtN(avg)}</span> kcal over {logged.length} logged day{logged.length === 1 ? '' : 's'}</> : 'nothing logged yet'}</span>
      </div>
      <Chart title="Calories" unit="kcal" days={days} vals={kcal} target={targets.baseKcal} kind="bar" color={ACC.food} glow={ACC.food} {...(desk ? { W: 1400, H: 220 } : {})} />
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-5">
        <Chart title="Protein" unit="g" days={days} vals={prot} target={targets.protein} kind="line" color={ACC.protein} glow={ACC.protein} {...(desk ? { W: 700, H: 200 } : {})} />
        <Chart title="Body weight" unit="kg" days={days} vals={wt} target={null} kind="line" color={WEIGHT} glow={WEIGHT} decimals={1} empty="No weigh-ins in this range" {...(desk ? { W: 700, H: 200 } : {})} />
      </div>
    </div>
  );
}

interface ChartProps { title: string; unit: string; days: string[]; vals: (number | null)[]; target: number | null; kind: 'bar' | 'line'; color: string; decimals?: number; empty?: string; W?: number; H?: number; glow?: string }

// W/H set the viewBox: a wider W keeps a wide chart from getting very tall (text scales with the chart)
export function Chart({ title, unit, days, vals, target, kind, color, decimals = 0, empty = 'Nothing logged in this range', W = 320, H = 120, glow }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const padL = 34, padR = 6, padT = 8, padB = 18;
  const nums = vals.filter((v): v is number => v !== null);
  const fmt = (v: number) => (decimals ? v.toFixed(decimals) : fmtN(v));
  let lo = 0, hi = Math.max(1, ...nums, target ?? 0) * 1.08;
  if (kind === 'line' && !target && nums.length) {      // weight: zoom to the data
    const mn = Math.min(...nums), mx = Math.max(...nums), pad = Math.max(0.5, (mx - mn) * 0.2);
    lo = mn - pad; hi = mx + pad;
  }
  const n = days.length, step = (W - padL - padR) / n;
  const x = (i: number) => padL + step * i + step / 2;
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo || 1));
  const bw = Math.max(2, Math.min(18 * W / 320, step - 2));
  const pts = vals.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter(Boolean) as (readonly [number, number])[];
  const ticks = [lo, (lo + hi) / 2, hi];
  const sel = hover ?? lastIdx(vals);
  const tickEvery = n > 10 ? 7 : 1;
  const gid = `fill-${useId().replace(/:/g, '')}`;

  return (
    <Card glow={glow} className="p-4 lg:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2">
        <h2 className="text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500" style={{ ...h2Style, fontSize: 11 }}>{title}</h2>
        <span className="text-[12px] text-zinc-400" style={tnum}>
          {sel !== null ? <>{fmtDay(days[sel])}: <span className="text-zinc-100">{vals[sel] !== null ? `${fmt(vals[sel]!)} ${unit}` : '–'}</span></> : ''}
          {target ? <> · target {fmtN(target)}</> : null}
        </span>
      </div>
      {!nums.length ? <div className="my-2 rounded-xl border border-dashed border-white/10 py-6 text-center text-[13px] text-zinc-500">{empty}</div> : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={`${title} per day`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t, i) => <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.05)" />
            <text x={padL - 4} y={y(t) + 3} textAnchor="end" fontSize="8" fill="#71717a" style={tnum}>{decimals ? t.toFixed(1) : fmtN(t)}</text>
          </g>)}
          {kind === 'bar' && vals.map((v, i) => v !== null && (
            <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, y(lo) - y(v))} rx={Math.min(3, bw / 2)}
              fill={target && v > target ? ACC.late : color} opacity={sel === i ? 1 : 0.55} />
          ))}
          {kind === 'line' && pts.length > 1 && <>
            <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.22} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
            <path d={`M${pts[0][0]},${y(lo)} ${pts.map(p => `L${p[0]},${p[1]}`).join(' ')} L${pts[pts.length - 1][0]},${y(lo)} Z`} fill={`url(#${gid})`} />
          </>}
          {kind === 'line' && pts.length > 1 && <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />}
          {kind === 'line' && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={color} stroke="#111214" strokeWidth="1.5" />)}
          {target ? <line x1={padL} x2={W - padR} y1={y(target)} y2={y(target)} stroke="#e4e4e7" strokeOpacity="0.4" strokeDasharray="4 3" /> : null}
          {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.18)" />}
          {days.map((d, i) => (n - 1 - i) % tickEvery === 0 && <text key={d} x={x(i)} y={H - 5} textAnchor="middle" fontSize="8" fill="#71717a">{n > 10 ? d.slice(8) : ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(d + 'T00:00').getDay()]}</text>)}
          {days.map((d, i) => <rect key={'h' + d} x={padL + step * i} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
        </svg>
      )}
    </Card>
  );
}

const lastIdx = (vals: (number | null)[]) => { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return i; return null; };
