import { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { apiService } from '../../apiService';
import { Search, ChevronDown, Dumbbell, Scale, X, Droplet, Info, BarChart3, RefreshCw } from 'lucide-react';
import { Glass, Label, Big, Spark, Delta, Empty, ACC, fade, num } from '../components/appkit';
import { useAuth } from '../context/AuthContext';
import { weighInsFromFitness, slopeKgPerDay, todayKey, addDays, type Weigh } from '../lib/food';
import { getWeighTags, subscribeWeighTags, setWeighTag, refreshWeighTags, getDrinkKg, setDrinkKg, adjustedKg, hasTag, type WeighTag } from '../lib/weighTags';

// Body (/fitness): body weight with weigh-in tags, and per-exercise progress charts.
// Same look as the /app hub (components/appkit.tsx), violet accent. Public page: tag editing is owner only.

const V = ACC.body;
const POOP = 'var(--color-gold-300,#fcd34d)';  // tag marker colours
const DRINK = ACC.carbs;
const LB = 2.20462;
const BW = 'Body Weight';

type Unit = 'kg' | 'lbs';
type Period = '1M' | '3M' | '6M' | '1Y' | 'All';
type Metric = '1rem' | 'volume' | 'multiplier';
type Compare = 'all' | 'poop' | 'nopoop';
const PERIOD_DAYS: Record<Period, number> = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, All: 100000 };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: string) => { const [, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}`; };
const longDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const dayNum = (d: string) => Math.round(new Date(d + 'T00:00:00').getTime() / 86400000);
const conv = (kg: number, u: Unit) => u === 'kg' ? kg : kg * LB;
const fmt = (v: number, digits = 1) => v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

function useSignedIn() { try { return !!useAuth().user; } catch { return false; } }   // harness has no AuthProvider
const useTags = () => useSyncExternalStore(subscribeWeighTags, getWeighTags, getWeighTags);
function useStored<T extends string>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { return (localStorage.getItem(key) as T) || init; } catch { return init; } });
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, n); } catch { /* ignore */ } }];
}

// --- small controls ---------------------------------------------------------------------------------

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5 gap-0.5">
      {options.map(o => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)}
          className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-semibold transition-colors ${value === o.v ? 'text-[var(--on-accent,#000)]!' : 'text-zinc-400! hover:text-zinc-100!'}`}
          style={value === o.v ? { background: V } : undefined}>{o.label}</button>
      ))}
    </div>
  );
}

function Chip({ on, color, onClick, children, small, disabled }: { on: boolean; color: string; onClick?: () => void; children: ReactNode; small?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors select-none ${small ? 'px-2 py-0.5 text-[11.5px]' : 'px-3.5 py-2 text-[13.5px]'} ${disabled ? 'cursor-default' : 'cursor-pointer'}`}
      style={on ? { background: fade(color, 15), borderColor: fade(color, 50), color } : { background: 'color-mix(in srgb, var(--color-white,#fff) 3%, transparent)', borderColor: 'color-mix(in srgb, var(--color-white,#fff) 10%, transparent)', color: 'var(--color-zinc-400,#a1a1aa)' }}>
      {children}
    </button>
  );
}

function ExercisePicker({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const list = options.filter(o => o !== BW && o.toLowerCase().includes(q.toLowerCase().trim()));
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(''); };
  return (
    <div className="relative w-full sm:w-64" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] px-3 py-2 text-[13px] text-zinc-100! transition-colors">
        <Search size={14} className="text-zinc-500" />
        <span className="truncate">{value === BW ? 'Pick an exercise…' : value || 'Pick an exercise…'}</span>
        <ChevronDown size={14} className={`ml-auto text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 left-0 mt-1.5 z-50 rounded-xl border border-white/10 bg-[var(--raise,#121317)] shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2">
            <Search size={13} className="text-zinc-500" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search exercises"
              className="w-full bg-transparent border-0 outline-none text-[13px] text-zinc-100 placeholder:text-zinc-600" />
          </div>
          <div className="max-h-72 overflow-y-auto py-1">
            {list.length === 0 ? <div className="px-3 py-3 text-[12.5px] text-zinc-500">No exercises found</div> : list.map(ex => (
              <button key={ex} type="button" onClick={() => pick(ex)}
                className={`w-full text-left px-3 py-2 text-[13px] hover:bg-white/[0.05] ${ex === value ? 'text-violet-300!' : 'text-zinc-300!'}`}>{ex}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// --- chart -----------------------------------------------------------------------------------------

interface Pt { date: string; value: number; ghost?: number; tag?: WeighTag | null }

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Line chart in real pixels (labels stay readable on a phone). Dots = readings, line = moving average.
 *  ghost = the scale reading when the dot is an adjusted weight. Tags draw small markers under the dot. */
function LineChart({ points, selected, onSelect, yFmt, smooth }: { points: Pt[]; selected: string | null; onSelect: (d: string | null) => void; yFmt: (v: number) => string; smooth: number }) {
  const [ref, W] = useWidth();
  const H = W < 640 ? 230 : 340;
  const P = { t: 14, r: 12, b: 26, l: W < 640 ? 40 : 52 };
  const xs = points.map(p => dayNum(p.date));
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const vals = points.flatMap(p => p.ghost !== undefined ? [p.value, p.ghost] : [p.value]);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.12 || 1;
  const y0 = lo - pad, y1 = hi + pad;
  const px = (d: number) => x1 > x0 ? P.l + (d - x0) / (x1 - x0) * (W - P.l - P.r) : (W + P.l - P.r) / 2;
  const py = (v: number) => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const half = Math.floor(smooth / 2);
  const trend = points.map((_, i) => { const s = points.slice(Math.max(0, i - half), i + half + 1); return s.reduce((a, b) => a + b.value, 0) / s.length; });
  const line = trend.map((v, i) => `${i ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  const yTicks = Array.from({ length: 4 }, (_, i) => y0 + (i + 0.5) * (y1 - y0) / 4);
  const nx = Math.min(points.length, W < 640 ? 3 : 6);
  const xTicks = [...new Set(Array.from({ length: nx }, (_, i) => Math.round(i * (points.length - 1) / Math.max(1, nx - 1))))].map(i => points[i]);
  const dense = points.length > 120;

  // Tap/hover picks the nearest point by x
  const pick = (clientX: number, el: SVGSVGElement) => {
    const x = clientX - el.getBoundingClientRect().left;
    let best = 0, bd = Infinity;
    xs.forEach((d, i) => { const dd = Math.abs(px(d) - x); if (dd < bd) { bd = dd; best = i; } });
    return points[best]?.date ?? null;
  };

  return (
    <div ref={ref} className="w-full">
      {W > 0 && (
        <svg width={W} height={H} className="block select-none touch-pan-y"
          onClick={e => { const d = pick(e.clientX, e.currentTarget); onSelect(d === selected ? null : d); }}
          onMouseMove={e => { if (e.buttons === 0 && window.matchMedia('(hover: hover)').matches) onSelect(pick(e.clientX, e.currentTarget)); }}>
          <defs>
            <linearGradient id="bodyArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={V} stopOpacity={0.22} /><stop offset="1" stopColor={V} stopOpacity={0} /></linearGradient>
          </defs>
          {yTicks.map((v, i) => (
            <g key={i}>
              <line x1={P.l} x2={W - P.r} y1={py(v)} y2={py(v)} stroke="color-mix(in srgb, var(--color-white,#fff) 6%, transparent)" />
              <text x={P.l - 8} y={py(v) + 4} textAnchor="end" fontSize={11} fill="var(--color-zinc-500,#71717a)" style={num}>{yFmt(v)}</text>
            </g>
          ))}
          {xTicks.map((p, i) => <text key={p.date} x={px(dayNum(p.date))} y={H - 6} textAnchor={xTicks.length > 1 && i === 0 ? 'start' : i === xTicks.length - 1 && xTicks.length > 1 ? 'end' : 'middle'} fontSize={11} fill="var(--color-zinc-500,#71717a)">{x1 - x0 > 300 ? `${shortDate(p.date)} '${p.date.slice(2, 4)}` : shortDate(p.date)}</text>)}
          {points.length > 1 && <path d={`${line} L${px(xs[xs.length - 1])},${H - P.b} L${px(xs[0])},${H - P.b} Z`} fill="url(#bodyArea)" />}
          {points.length > 1 && <path d={line} fill="none" stroke={V} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />}
          {points.map((p, i) => {
            const cx = px(xs[i]), cy = py(p.value), sel = p.date === selected;
            return (
              <g key={p.date}>
                {p.ghost !== undefined && <><line x1={cx} x2={cx} y1={py(p.ghost)} y2={cy} stroke={DRINK} strokeOpacity={0.5} strokeDasharray="2 2" /><circle cx={cx} cy={py(p.ghost)} r={2} fill="none" stroke={DRINK} strokeOpacity={0.7} /></>}
                {!dense || sel ? <circle cx={cx} cy={cy} r={sel ? 5 : 2.6} fill={sel ? 'var(--color-white,#fff)' : 'color-mix(in srgb, var(--color-zinc-200,#e4e4e7) 55%, transparent)'} stroke={sel ? V : 'none'} strokeWidth={2} /> : null}
                {p.tag?.poop && <circle cx={cx} cy={cy + 8} r={2.2} fill={POOP} />}
                {p.tag && !p.tag.poop && <circle cx={cx} cy={cy + 8} r={2} fill="none" stroke={POOP} strokeOpacity={0.6} />}
              </g>
            );
          })}
          {selected && points.some(p => p.date === selected) && <line x1={px(dayNum(selected))} x2={px(dayNum(selected))} y1={P.t} y2={H - P.b} stroke="color-mix(in srgb, var(--color-white,#fff) 15%, transparent)" />}
        </svg>
      )}
    </div>
  );
}

function PeriodBar({ period, setPeriod, unit, setUnit, extra }: { period: Period; setPeriod: (p: Period) => void; unit: Unit; setUnit: (u: Unit) => void; extra?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Seg value={period} onChange={setPeriod} options={(['1M', '3M', '6M', '1Y', 'All'] as Period[]).map(v => ({ v, label: v }))} />
      {extra}
      <div className="ml-auto"><Seg value={unit} onChange={setUnit} options={[{ v: 'kg', label: 'kg' }, { v: 'lbs', label: 'lb' }]} /></div>
    </div>
  );
}

const inPeriod = <T extends { date: string }>(list: T[], period: Period) => {
  if (!list.length || period === 'All') return list;
  const cut = addDays(list[list.length - 1].date, -PERIOD_DAYS[period]);
  return list.filter(p => p.date >= cut);
};
const smoothFor = (p: Period) => p === '1M' ? 1 : p === '3M' ? 3 : 7;

// --- body weight -----------------------------------------------------------------------------------

function TagChips({ tag, onChange, small, readOnly }: { tag?: WeighTag | null; onChange: (t: { poop: boolean; drink: boolean }) => void; small?: boolean; readOnly?: boolean }) {
  const poop = !!tag?.poop, drink = !!tag?.drink;
  const kg = tag?.drink ? tag.drinkKg : getDrinkKg();
  if (readOnly && !hasTag(tag)) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(!readOnly || poop) && <Chip small={small} disabled={readOnly} on={poop} color={POOP} onClick={() => onChange({ poop: !poop, drink })}><span className="h-1.5 w-1.5 rounded-full" style={{ background: poop ? POOP : 'var(--color-zinc-600,#52525b)' }} />Pooped</Chip>}
      {(!readOnly || drink) && <Chip small={small} disabled={readOnly} on={drink} color={DRINK} onClick={() => onChange({ poop, drink: !drink })}><Droplet size={small ? 11 : 13} />Drink <span style={num}>+{fmt(kg, 2)}</span></Chip>}
    </div>
  );
}

// Owner-only: ask the backend to pull the latest weigh-ins from Renpho now (it also runs nightly), then reload.
function SyncButton({ onSynced }: { onSynced: () => Promise<void> }) {
  const [st, setSt] = useState<'idle' | 'busy' | 'ok' | 'err'>('idle');
  const run = async () => {
    setSt('busy');
    try { await apiService.syncRenphoWeight(); await onSynced(); setSt('ok'); } catch { setSt('err'); }
    setTimeout(() => setSt('idle'), 3000);
  };
  return (
    <button type="button" onClick={run} disabled={st === 'busy'} title="Pull the latest weigh-ins from Renpho"
      className="inline-flex items-center gap-1 rounded-md border border-white/10 px-1.5 py-0.5 text-[11.5px] text-zinc-300! hover:bg-white/[0.06] disabled:opacity-60">
      <RefreshCw size={11} className={st === 'busy' ? 'animate-spin' : ''} />{st === 'busy' ? 'Syncing' : st === 'ok' ? 'Synced' : st === 'err' ? 'Failed' : 'Sync now'}
    </button>
  );
}

function WeightView({ rows, canEdit, unit, setUnit, onSync }: { rows: unknown[]; canEdit: boolean; unit: Unit; setUnit: (u: Unit) => void; onSync: () => Promise<void> }) {
  const tags = useTags();
  useEffect(() => { void refreshWeighTags(true); }, []);
  const weighs = useMemo(() => weighInsFromFitness(rows), [rows, tags]);   // tags: re-apply when they change
  const [period, setPeriod] = useStored<Period>('body_period', '3M');
  const [compare, setCompare] = useStored<Compare>('body_compare', 'all');
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [drinkKg, setDrinkLocal] = useState(getDrinkKg);
  const today = todayKey();
  const tag = (d: string) => tags[d] ?? null;
  const setTag = (d: string, t: { poop: boolean; drink: boolean }) => setWeighTag(d, { ...t, drinkKg: t.drink ? (tags[d]?.drink ? tags[d].drinkKg : drinkKg) : 0 });

  const latest = weighs[weighs.length - 1];
  const u = (kg: number) => conv(kg, unit);
  const ago = (days: number) => latest ? [...weighs].reverse().find(w => w.date <= addDays(latest.date, -days)) : undefined;
  const week = latest ? weighs.filter(w => w.date > addDays(latest.date, -7)) : [];
  const prevWeek = latest ? weighs.filter(w => w.date <= addDays(latest.date, -7) && w.date > addDays(latest.date, -14)) : [];
  const avg = (l: Weigh[]) => l.length ? l.reduce((a, b) => a + b.kg, 0) / l.length : null;
  const a7 = avg(week), a7p = avg(prevWeek);
  const comparable = (w: Weigh) => compare === 'all' || (compare === 'poop' ? w.tag?.poop : w.tag && !w.tag.poop);
  const trendSet = weighs.filter(w => latest && w.date > addDays(latest.date, -28) && comparable(w));
  const slope = slopeKgPerDay(trendSet);
  const shown = inPeriod(weighs, period).filter(comparable);
  const points: Pt[] = shown.map(w => ({ date: w.date, value: u(w.kg), ghost: w.raw !== undefined && w.raw !== w.kg ? u(w.raw) : undefined, tag: w.tag }));
  const sel = selected ? weighs.find(w => w.date === selected) : undefined;
  const list = [...weighs].reverse();
  const listShown = showAll ? list : list.slice(0, 14);
  const todayTag = tag(today);
  const todayW = weighs.find(w => w.date === today);
  const unitL = unit === 'kg' ? 'kg' : 'lb';
  const nudge = (d: number) => { const v = Math.round(Math.min(1.5, Math.max(0.05, drinkKg + d)) * 100) / 100; setDrinkLocal(v); setDrinkKg(v); };

  if (!weighs.length) return <Glass glow={V} className="p-5"><Empty icon={<Scale size={16} />}>No weigh-ins yet. They sync from the Renpho scale every evening.</Empty></Glass>;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:gap-4 grid-cols-2 xl:grid-cols-4">
        <Glass glow={V} className="p-5 col-span-2 sm:col-span-1">
          <Label>Latest · {shortDate(latest.date)}</Label>
          <div className="mt-3 flex items-baseline gap-2">
            <Big color="var(--color-white,#fff)">{fmt(u(latest.kg))}</Big><span className="text-zinc-500 text-[14px]">{unitL}</span>
            <span className="ml-auto"><Delta v={ago(7) ? u(latest.kg - ago(7)!.kg) : null} unit={` ${unitL}`} goodDown /></span>
          </div>
          <div className="mt-1.5 min-h-[18px] text-[12px] text-zinc-500" style={num}>{latest.raw !== undefined && latest.raw !== latest.kg ? `scale ${fmt(u(latest.raw))} ${unitL} − drink` : hasTag(latest.tag) ? (latest.tag!.poop ? 'post-poop' : 'pre-poop') : 'untagged'}</div>
          <div className="mt-3"><Spark id="bw-spark" values={weighs.slice(-30).map(w => w.kg)} color={V} height={44} /></div>
        </Glass>

        <Glass glow={POOP} className="p-5 col-span-2 sm:col-span-1">
          <div className="flex items-center"><Label>Today's weigh-in</Label><span className="ml-auto text-[12px] text-zinc-500" style={num}>{todayW ? `${fmt(u(todayW.raw ?? todayW.kg))} ${unitL}` : 'not synced yet'}</span>{canEdit && <span className="ml-2"><SyncButton onSynced={onSync} /></span>}</div>
          {canEdit ? (
            <>
              <div className="mt-3"><TagChips tag={todayTag} onChange={t => setTag(today, t)} /></div>
              <div className="mt-3 flex items-center gap-2 text-[12px] text-zinc-500">
                Drink weight
                <button type="button" onClick={() => nudge(-0.05)} className="h-6 w-6 rounded-md border border-white/10 text-zinc-300! hover:bg-white/[0.06]">−</button>
                <span className="text-zinc-200 w-12 text-center" style={num}>{fmt(drinkKg, 2)} kg</span>
                <button type="button" onClick={() => nudge(0.05)} className="h-6 w-6 rounded-md border border-white/10 text-zinc-300! hover:bg-white/[0.06]">+</button>
              </div>
              <div className="mt-2 text-[12px] text-zinc-500" style={num}>
                {todayW && todayTag?.drink ? <>Adjusted <span className="text-zinc-200">{fmt(u(adjustedKg(todayW.raw ?? todayW.kg, todayTag)), 2)} {unitL}</span></> : 'Drink is subtracted; poop is tagged only.'}
              </div>
            </>
          ) : <div className="mt-3 text-[12.5px] text-zinc-500">{hasTag(todayTag) ? <TagChips tag={todayTag} onChange={() => { }} readOnly /> : 'No tags today.'}</div>}
        </Glass>

        <Glass glow={V} className="p-4 sm:p-5">
          <Label>7-day average</Label>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <Big>{a7 !== null ? fmt(u(a7)) : '–'}</Big><span className="text-zinc-500 text-[14px]">{unitL}</span>
            <span className="sm:ml-auto"><Delta v={a7 !== null && a7p !== null ? u(a7 - a7p) : null} unit={` ${unitL}`} goodDown /></span>
          </div>
          <div className="mt-1.5 text-[12px] text-zinc-500" style={num}>{week.length} weigh-in{week.length === 1 ? '' : 's'} · vs previous 7 days</div>
        </Glass>

        <Glass glow={V} className="p-4 sm:p-5">
          <Label>Trend · 28 days{compare !== 'all' ? (compare === 'poop' ? ' · post-poop' : ' · pre-poop') : ''}</Label>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <Big color={slope === null ? undefined : slope < 0 ? ACC.good : ACC.late}>{slope === null ? '–' : `${slope > 0 ? '+' : ''}${fmt(u(slope * 7), 2)}`}</Big><span className="text-zinc-500 text-[14px]">{unitL}/wk</span>
          </div>
          <div className="mt-1.5 text-[12px] text-zinc-500" style={num}>{trendSet.length} comparable weigh-in{trendSet.length === 1 ? '' : 's'} · least squares</div>
        </Glass>
      </div>

      <Glass glow={V} className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="flex items-center gap-2 mr-2"><Scale size={16} style={{ color: V }} /><span className="font-semibold text-[15px]">Body weight</span></div>
          <PeriodBar period={period} setPeriod={setPeriod} unit={unit} setUnit={setUnit}
            extra={<Seg value={compare} onChange={setCompare} options={[{ v: 'all', label: 'All' }, { v: 'poop', label: 'Post-poop' }, { v: 'nopoop', label: 'Pre-poop' }]} />} />
        </div>
        <div className="mb-2 min-h-[22px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-zinc-400" style={num}>
          {sel ? <>
            <span className="text-zinc-200">{longDate(sel.date)}</span>
            <span><span className="text-white font-semibold">{fmt(u(sel.kg), 2)}</span> {unitL}</span>
            {sel.raw !== undefined && sel.raw !== sel.kg && <span>scale {fmt(u(sel.raw), 2)}</span>}
            {canEdit ? <TagChips small tag={sel.tag} onChange={t => setTag(sel.date, t)} /> : <TagChips small readOnly tag={sel.tag} onChange={() => { }} />}
          </> : <span className="text-zinc-500">Tap the chart to read a day. <span className="inline-flex items-center gap-1 ml-2"><span className="h-1.5 w-1.5 rounded-full" style={{ background: POOP }} />post-poop</span><span className="inline-flex items-center gap-1 ml-2"><span className="h-1.5 w-1.5 rounded-full border" style={{ borderColor: POOP }} />pre-poop</span><span className="inline-flex items-center gap-1 ml-2"><span className="h-1.5 w-1.5 rounded-full border" style={{ borderColor: DRINK }} />scale before drink adj.</span></span>}
        </div>
        {points.length ? <LineChart points={points} selected={selected} onSelect={setSelected} yFmt={v => fmt(v)} smooth={smoothFor(period)} />
          : <Empty icon={<Info size={16} />}>No {compare === 'poop' ? 'post-poop' : 'pre-poop'} weigh-ins in this range. Tag some below.</Empty>}
      </Glass>

      <Glass glow={V} className="p-4 sm:p-5">
        <div className="flex items-center mb-2"><Label>Weigh-ins</Label><span className="ml-auto text-[12px] text-zinc-500">{canEdit ? 'Tap a chip to tag' : ''}</span></div>
        <ul className="divide-y divide-white/[0.05] lg:columns-2 lg:gap-8 lg:divide-y-0">
          {listShown.map((w, i) => {
            const prev = list[i + 1];
            return (
              <li key={w.date} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 break-inside-avoid lg:border-b lg:border-white/[0.05]">
                <span className="w-[92px] text-[13px] text-zinc-300">{w.date === today ? 'Today' : shortDate(w.date)}<span className="ml-1 text-zinc-600 text-[11px]">{new Date(w.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</span></span>
                <span className="w-[74px] text-[14px] font-semibold text-white" style={num}>{fmt(u(w.kg), w.raw !== undefined && w.raw !== w.kg ? 2 : 1)}</span>
                <span className="w-[64px]">{prev && <Delta v={u(w.kg - prev.kg)} unit="" goodDown />}</span>
                <span className="ml-auto">{canEdit ? <TagChips small tag={w.tag} onChange={t => setTag(w.date, t)} /> : <TagChips small readOnly tag={w.tag} onChange={() => { }} />}</span>
              </li>
            );
          })}
        </ul>
        {list.length > 14 && <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 text-[12.5px] text-violet-300! hover:text-violet-200!">{showAll ? 'Show fewer' : `Show all ${list.length}`}</button>}
      </Glass>
    </div>
  );
}

// --- lifts -----------------------------------------------------------------------------------------

function LiftView({ exercise, unit, setUnit, bodyRows }: { exercise: string; unit: Unit; setUnit: (u: Unit) => void; bodyRows: unknown[] }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [metric, setMetric] = useStored<Metric>('body_metric', '1rem');
  const [period, setPeriod] = useStored<Period>('body_lift_period', 'All');
  const [selected, setSelected] = useState<string | null>(null);
  const [day, setDay] = useState<any[] | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true); setError(''); setSelected(null);
    apiService.fetchFitnessHistory(exercise)
      .then((h: unknown) => { if (live) setRows(Array.isArray(h) ? h : []); })
      .catch((e: any) => { if (live) { setRows([]); setError(e?.message || 'Failed to load history'); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [exercise]);

  // Body weight on a date: linear interpolation between scale readings (scale reading, not drink-adjusted, for the multiplier)
  const bw = useMemo(() => weighInsFromFitness(bodyRows).map(w => ({ d: dayNum(w.date), kg: w.raw ?? w.kg })), [bodyRows]);
  const bwOn = useCallback((date: string) => {
    if (!bw.length) return null;
    const t = dayNum(date);
    if (t <= bw[0].d) return bw[0].kg;
    if (t >= bw[bw.length - 1].d) return bw[bw.length - 1].kg;
    const i = bw.findIndex(b => b.d >= t);
    const a = bw[i - 1], b = bw[i];
    return a.kg + (t - a.d) / (b.d - a.d) * (b.kg - a.kg);
  }, [bw]);

  const all = useMemo(() => [...rows].sort((a, b) => a.workout_date.localeCompare(b.workout_date)).map(r => {
    const date = String(r.workout_date).slice(0, 10), orm = Number(r.one_rep_max_lbs) / LB, vol = Number(r.total_volume_lbs) / LB;
    const b = bwOn(date);
    const value = metric === 'multiplier' ? (b ? orm / b : 0) : conv(metric === '1rem' ? orm : vol, unit);
    return { date, value, orm, vol, raw: r.raw_logs as string };
  }).filter(p => p.value > 0), [rows, metric, unit, bwOn]);
  const shown = inPeriod(all, period);
  const sel = selected ? all.find(p => p.date === selected) : undefined;
  const best = all.length ? Math.max(...all.map(p => p.orm)) : 0;
  const last = all[all.length - 1];
  const yFmt = (v: number) => metric === 'multiplier' ? `${v.toFixed(2)}×` : v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v));
  const unitL = unit === 'kg' ? 'kg' : 'lb';

  useEffect(() => {
    if (!selected) { setDay(null); return; }
    let live = true;
    setDay(null);
    apiService.fetchFitnessDay(selected).then((w: any[]) => { if (live) setDay((w || []).filter(x => !String(x.exercise_name).startsWith('__'))); });
    return () => { live = false; };
  }, [selected]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:gap-4 grid-cols-2 sm:grid-cols-3">
        <Glass glow={V} className="p-4 sm:p-5"><Label>Best est. 1RM</Label><div className="mt-3 flex items-baseline gap-2"><Big>{best ? fmt(conv(best, unit)) : '–'}</Big><span className="text-zinc-500 text-[14px]">{unitL}</span></div></Glass>
        <Glass glow={V} className="p-4 sm:p-5"><Label>Last 1RM{last ? ` · ${shortDate(last.date)}` : ''}</Label><div className="mt-3 flex items-baseline gap-2"><Big>{last ? fmt(conv(last.orm, unit)) : '–'}</Big><span className="text-zinc-500 text-[14px]">{unitL}</span></div></Glass>
        <Glass glow={V} className="p-4 sm:p-5 col-span-2 sm:col-span-1"><Label>Sessions logged</Label><div className="mt-3"><Big>{all.length}</Big></div></Glass>
      </div>
      <Glass glow={V} className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="flex items-center gap-2 mr-2 min-w-0"><Dumbbell size={16} style={{ color: V }} /><span className="font-semibold text-[15px] truncate">{exercise}</span></div>
          <PeriodBar period={period} setPeriod={setPeriod} unit={unit} setUnit={setUnit}
            extra={<Seg value={metric} onChange={setMetric} options={[{ v: '1rem', label: '1RM' }, { v: 'volume', label: 'Volume' }, { v: 'multiplier', label: '× BW' }]} />} />
        </div>
        <div className="mb-2 min-h-[22px] flex flex-wrap items-center gap-x-3 text-[12.5px] text-zinc-400" style={num}>
          {sel ? <><span className="text-zinc-200">{longDate(sel.date)}</span><span><span className="text-white font-semibold">{metric === 'multiplier' ? `${sel.value.toFixed(2)}×` : fmt(sel.value)}</span> {metric === 'multiplier' ? 'body weight' : unitL}</span><span>1RM {fmt(conv(sel.orm, unit))}</span></>
            : <span className="text-zinc-500">Tap the chart to see that day's workout.</span>}
        </div>
        {loading ? <div className="h-[230px] flex items-center justify-center text-[13px] text-zinc-500">Loading…</div>
          : error ? <Empty icon={<Info size={16} />}>{error}</Empty>
          : shown.length ? <LineChart points={shown} selected={selected} onSelect={setSelected} yFmt={yFmt} smooth={smoothFor(period)} />
          : <Empty icon={<BarChart3 size={16} />}>No records for this exercise yet.</Empty>}
      </Glass>
      {selected && (
        <Glass glow={V} className="p-4 sm:p-5">
          <div className="flex items-center mb-3"><Label>Workout · {longDate(selected)}</Label>
            <button type="button" onClick={() => setSelected(null)} aria-label="Close" className="ml-auto rounded-md p-1 text-zinc-500! hover:text-white! hover:bg-white/[0.06]"><X size={15} /></button></div>
          {day === null ? <div className="text-[13px] text-zinc-500">Loading…</div> : !day.length ? <div className="text-[13px] text-zinc-500">Nothing else logged this day.</div> : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {day.map(w => {
                const isBw = w.exercise_name === BW;
                const sets = isBw ? [] : String(w.raw_logs || '').split(',').map((s: string) => s.split('x')).filter((p: string[]) => p.length === 2 && !isNaN(parseFloat(p[0])));
                return (
                  <div key={w.exercise_name} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="flex items-baseline gap-2"><span className="text-[13.5px] font-medium text-zinc-100 truncate">{w.exercise_name}</span>
                      <span className="ml-auto text-[11.5px] text-zinc-500 shrink-0" style={num}>{isBw ? `${fmt(conv(w.one_rep_max_lbs / LB, unit))} ${unitL}` : `1RM ${fmt(conv(w.one_rep_max_lbs / LB, unit))}`}</span></div>
                    {!!sets.length && <div className="mt-2 flex flex-wrap gap-1.5">{sets.map(([kg, reps]: string[], i: number) => (
                      <span key={i} className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[11.5px] text-zinc-300" style={num}>{fmt(conv(parseFloat(kg), unit))} × {reps}</span>))}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </Glass>
      )}
    </div>
  );
}

// --- page ------------------------------------------------------------------------------------------

export function FitnessPage() {
  const canEdit = useSignedIn();
  const [exercises, setExercises] = useState<string[]>([]);
  const [bodyRows, setBodyRows] = useState<unknown[]>([]);
  const [bodyLoaded, setBodyLoaded] = useState(false);
  const loadBody = useCallback(() => apiService.fetchFitnessHistory(BW).then((r: unknown) => setBodyRows(Array.isArray(r) ? r : [])), []);
  const [view, setView] = useStored<string>('body_view', BW);
  const [unit, setUnit] = useStored<Unit>('body_unit', 'kg');

  useEffect(() => {
    apiService.fetchFitnessExercises().then((l: unknown) => setExercises(Array.isArray(l) ? (l as string[]).filter(n => !n.startsWith('__')) : [])).catch(() => { });
    loadBody().catch(() => { }).finally(() => setBodyLoaded(true));
  }, []);
  const lifts = exercises.filter(e => e !== BW);
  const lift = view !== BW ? view : '';

  return (
    <div className="min-h-screen w-full bg-[var(--app-bg,#07080a)] text-zinc-100">
      <div className="w-full px-4 sm:px-6 lg:px-10 py-6 sm:py-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: fade(V, 12), color: V }}><Scale size={18} /></span>
          <div className="mr-auto"><div className="text-[20px] font-semibold leading-tight">Body</div><Label>Weight · strength</Label></div>
          <div className="flex w-full sm:w-auto items-center gap-2">
            <button type="button" onClick={() => setView(BW)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] ${view === BW ? 'text-[var(--on-accent,#000)]!' : 'border-white/10 bg-white/[0.04] text-zinc-300! hover:bg-white/[0.07]'}`}
              style={view === BW ? { background: V, borderColor: V } : undefined}><Scale size={14} />Weight</button>
            <div className="flex-1 sm:flex-none"><ExercisePicker value={view} options={lifts} onChange={setView} /></div>
          </div>
        </div>
        {view === BW
          ? (bodyLoaded ? <WeightView rows={bodyRows} canEdit={canEdit} unit={unit} setUnit={setUnit} onSync={loadBody} /> : <div className="h-40 flex items-center justify-center text-[13px] text-zinc-500">Loading…</div>)
          : <LiftView exercise={lift} unit={unit} setUnit={setUnit} bodyRows={bodyRows} />}
      </div>
    </div>
  );
}
