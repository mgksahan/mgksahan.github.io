import { useId, useMemo, useState } from 'react';
import { FoodEntry, useFood, type Burn } from '../../lib/trackStore';
import { Targets, Weigh, addDays, dailyTotals, todayKey, exerciseKcal, dayFraction, KCAL_PER_KG } from '../../lib/food';
import { fmtN, fmtDay, h2Style, useIsDesktop, WEIGHT } from './ui';
import { Card } from './Card';
import { ACC, fade, num as tnum } from '../../components/appkit';

// Three charts (one y-scale each): kcal eaten vs burned per day, protein line vs target, body weight.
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
            <button key={r} onClick={() => setRange(r)} className={`whitespace-nowrap rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors ${range === r ? 'bg-amber-300/15 text-amber-200! shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--acc-food,#fcd34d)_25%,transparent)]' : 'text-zinc-400! hover:text-white!'}`}>{r} days</button>
          ))}
        </div>
        <span className="ml-auto text-[12px] text-zinc-400" style={tnum}>{avg !== null ? <>avg <span className="text-zinc-100">{fmtN(avg)}</span> kcal over {logged.length} logged day{logged.length === 1 ? '' : 's'}</> : 'nothing logged yet'}</span>
      </div>
      <BalanceChart title="Calories · eaten vs burned" days={days} eaten={kcal} targets={targets} glow={ACC.food} {...(desk ? { W: 1400, H: 220 } : {})} />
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
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="color-mix(in srgb, var(--color-white,#fff) 5%, transparent)" />
            <text x={padL - 4} y={y(t) + 3} textAnchor="end" fontSize="8" fill="var(--color-zinc-500,#71717a)" style={tnum}>{decimals ? t.toFixed(1) : fmtN(t)}</text>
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
          {kind === 'line' && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={color} stroke="var(--raise,#111214)" strokeWidth="1.5" />)}
          {target ? <line x1={padL} x2={W - padR} y1={y(target)} y2={y(target)} stroke="var(--color-zinc-200,#e4e4e7)" strokeOpacity="0.4" strokeDasharray="4 3" /> : null}
          {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={padT} y2={H - padB} stroke="color-mix(in srgb, var(--color-white,#fff) 18%, transparent)" />}
          {days.map((d, i) => (n - 1 - i) % tickEvery === 0 && <text key={d} x={x(i)} y={H - 5} textAnchor="middle" fontSize="8" fill="var(--color-zinc-500,#71717a)">{n > 10 ? d.slice(8) : ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(d + 'T00:00').getDay()]}</text>)}
          {days.map((d, i) => <rect key={'h' + d} x={padL + step * i} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
        </svg>
      )}
    </Card>
  );
}

const lastIdx = (vals: (number | null)[]) => { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return i; return null; };

// --- calories in vs out ---

// Estimated kcal burned on a day: base maintenance + the exercise credit for that day (same model as the targets:
// EXERCISE_FACTOR x active kcal from Fitbit / Health Connect). Today only counts exercise so far.
export function burnedFor(day: string, today: string, burn: Record<string, Burn>, t: Targets): number | null {
  if (t.maintenance === null || day > today) return null;
  return t.maintenance + exerciseKcal(burn[day], t.bmr, dayFraction(day, today));
}

const BURN = 'var(--color-zinc-400,#a1a1aa)';
const DEF = ACC.good;    // deficit: ate less than burned
const SUR = ACC.late;   // surplus

// Per day: a wide faint "burned" bar with the "eaten" bar in front (green under, rose over) and the net on top.
export function BalanceChart({ title, days, eaten, targets, W = 320, H = 130, glow }: { title: string; days: string[]; eaten: (number | null)[]; targets: Targets; W?: number; H?: number; glow?: string }) {
  const { burn } = useFood();
  const today = todayKey();
  const burned = days.map(d => burnedFor(d, today, burn, targets));
  const [hover, setHover] = useState<number | null>(null);
  const n = days.length;
  const showNet = n <= 10;
  const padL = 34, padR = 6, padT = showNet ? 16 : 8, padB = 18;
  const nums = [...eaten, ...burned].filter((v): v is number => v !== null);
  const hi = Math.max(1, ...nums) * 1.08;
  const step = (W - padL - padR) / n;
  const x = (i: number) => padL + step * i + step / 2;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / hi);
  const bwOut = Math.max(3, Math.min(26 * W / 320, step - 2));
  const bwIn = Math.max(2, bwOut * 0.55);
  const net = (i: number) => (eaten[i] !== null && burned[i] !== null ? eaten[i]! - burned[i]! : null);
  const sel = hover ?? lastIdx(eaten);
  const nets = days.map((_, i) => net(i)).filter((v): v is number => v !== null);
  const total = nets.reduce((a, b) => a + b, 0);
  const tickEvery = n > 10 ? 7 : 1;
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtN(Math.abs(v))}`;

  return (
    <Card glow={glow} className="p-4 lg:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-2">
        <h2 className="text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500" style={{ ...h2Style, fontSize: 11 }}>{title}</h2>
        <span className="text-[12px] text-zinc-400" style={tnum}>
          {sel !== null ? <>{fmtDay(days[sel])}: <span className="text-zinc-100">{eaten[sel] !== null ? fmtN(eaten[sel]!) : '–'}</span> eaten · <span className="text-zinc-100">{burned[sel] !== null ? fmtN(burned[sel]!) : '–'}</span> burned
            {net(sel) !== null && <> · <span style={{ color: net(sel)! > 0 ? SUR : DEF }}>{fmtN(Math.abs(net(sel)!))} {net(sel)! > 0 ? 'surplus' : 'deficit'}</span></>}</> : ''}
        </span>
      </div>
      {!nums.length ? <div className="my-2 rounded-xl border border-dashed border-white/10 py-6 text-center text-[13px] text-zinc-500">Nothing logged in this range</div> : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={`${title}: eaten vs burned per day`} onMouseLeave={() => setHover(null)}>
          {[0, hi / 2, hi].map((t, i) => <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="color-mix(in srgb, var(--color-white,#fff) 5%, transparent)" />
            <text x={padL - 4} y={y(t) + 3} textAnchor="end" fontSize="8" fill="var(--color-zinc-500,#71717a)" style={tnum}>{fmtN(t)}</text>
          </g>)}
          {burned.map((b, i) => b !== null && (
            <rect key={'b' + i} x={x(i) - bwOut / 2} y={y(b)} width={bwOut} height={Math.max(0, y(0) - y(b))} rx={Math.min(3, bwOut / 2)}
              fill={BURN} opacity={sel === i ? 0.3 : 0.2} stroke={BURN} strokeOpacity={0.5} strokeWidth={0.75} strokeDasharray={days[i] === today ? '2 2' : undefined} />
          ))}
          {eaten.map((v, i) => {
            if (v === null) return null;
            const d = net(i);
            return <rect key={'e' + i} x={x(i) - bwIn / 2} y={y(v)} width={bwIn} height={Math.max(0, y(0) - y(v))} rx={Math.min(3, bwIn / 2)}
              fill={d === null ? ACC.food : d > 0 ? SUR : DEF} opacity={sel === i ? 1 : 0.7} />;
          })}
          {showNet && days.map((_, i) => {
            const d = net(i);
            if (d === null) return null;
            return <text key={'n' + i} x={x(i)} y={Math.min(y(eaten[i]!), y(burned[i]!)) - 4} textAnchor="middle" fontSize={W > 600 ? 13 : 8} fontWeight={600} fill={d > 0 ? SUR : DEF} style={tnum}>{signed(d)}</text>;
          })}
          {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={padT} y2={H - padB} stroke="color-mix(in srgb, var(--color-white,#fff) 12%, transparent)" />}
          {days.map((d, i) => (n - 1 - i) % tickEvery === 0 && <text key={d} x={x(i)} y={H - 5} textAnchor="middle" fontSize="8" fill="var(--color-zinc-500,#71717a)">{n > 10 ? d.slice(8) : ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(d + 'T00:00').getDay()]}</text>)}
          {days.map((d, i) => <rect key={'h' + d} x={padL + step * i} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
        </svg>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-zinc-500" style={tnum}>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border" style={{ background: fade(BURN, 13), borderColor: fade(BURN, 40) }} />burned</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: DEF }} />eaten, deficit</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: SUR }} />eaten, surplus</span>
        {nets.length > 0 && <span className="ml-auto">{nets.length} day{nets.length === 1 ? '' : 's'}: <span style={{ color: total > 0 ? SUR : DEF }}>{signed(total)} kcal</span> ≈ {total > 0 ? '+' : '−'}{Math.abs(total / KCAL_PER_KG).toFixed(2)} kg</span>}
      </div>
    </Card>
  );
}
