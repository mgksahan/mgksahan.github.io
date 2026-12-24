import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Camera, Info, BookOpen, Utensils, Copy } from 'lucide-react';
import { Burn, FoodEntry, Meal, uid, useRecipes } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, Targets, portionText, qtyNumber, scaleEntry, Weigh, addDays, dailyTotals, sum, todayKey, activeFor, dayFraction, EXERCISE_FACTOR, macroSplit } from '../../lib/food';
import { RecipePicker } from './FoodRecipes';
import { QuickAdd, copyEntry, copyFriendFood } from './FoodQuick';
import type { FriendFood } from '../../lib/friends';
import { useFoodLog } from './foodLog';
import { Chart, BalanceChart } from './FoodTrends';
import { field, btnPrimary, btnGhost, label, tag, friendTag, MACRO, WEIGHT, fmtN, fmtDay, h2Style } from './ui';
import { Modal } from './Modal';
import { Card } from './Card';
import { ACC, Label, Meter, Ring, Empty, num as tnum } from '../../components/appkit';

interface Props { day: string; setDay: (d: string) => void; entries: FoodEntry[]; friendFoods: FriendFood[]; targets: Targets; burn?: Burn; weights: Weigh[]; onOpenRecipe: (id: string) => void }

const nb = 'rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-zinc-400! hover:text-white! hover:bg-white/[0.06] disabled:opacity-30 transition-colors';

export function DayStepper({ day, setDay, className = 'flex' }: { day: string; setDay: (d: string) => void; className?: string }) {
  const today = todayKey();
  return (
    <div className={`${className} items-center gap-2`}>
      <button className={nb} onClick={() => setDay(addDays(day, -1))} aria-label="Previous day"><ChevronLeft size={16} /></button>
      <div className="flex-1 text-center text-sm font-semibold text-white" style={tnum}>{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : fmtDay(day)}</div>
      {day !== today && <button className="text-[12px] font-medium text-amber-300! hover:text-amber-200!" onClick={() => setDay(today)}>Today</button>}
      <button className={nb} onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Next day"><ChevronRight size={16} /></button>
    </div>
  );
}

// Phone: stepper, summary, meals (one column). Desktop: meals with macro columns on the left, sticky summary + 7-day mini trend
// on the right; the stepper moves into the app header.
export function TodayView({ day, setDay, entries, friendFoods, targets, burn, weights, onOpenRecipe }: Props) {
  const today = todayKey();
  const mine = entries.filter(e => e.date === day).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.updatedAt - b.updatedAt);
  const tot = sum(mine);
  const [editing, setEditing] = useState<string | null>(null);   // "new:<meal>", "recipe:<meal>" or "copy:<meal>" (inline)
  const [openId, setOpenId] = useState<string | null>(null);     // existing entry being edited in the dialog
  const [draft, setDraft] = useState('');                        // name typed in the quick-add box, for the "new:<meal>" form
  const openEntry = openId ? entries.find(e => e.id === openId) : undefined;
  return (
    <div className="flex flex-col gap-3 lg:gap-5">
      <DayStepper day={day} setDay={setDay} className="flex lg:hidden" />
      <Summary tot={tot} targets={targets} burn={burn} day={day} today={today} />

      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_480px] lg:items-start lg:gap-5">
      <aside className="hidden lg:flex flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-4">
        <MiniTrend day={day} entries={entries} weights={weights} targets={targets} />
      </aside>

      <div className="flex flex-col gap-3 lg:col-start-1 lg:row-start-1">
      <QuickAdd entries={entries} friendFoods={friendFoods} day={day} onDetails={(meal, name) => { setDraft(name); setEditing('new:' + meal); }} />
      <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_72px_72px_72px_88px] px-5 -mb-1 text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500">
        <span>Food</span><span className="text-right">Protein</span><span className="text-right">Carbs</span><span className="text-right">Fat</span><span className="text-right">kcal</span>
      </div>
      {mine.length === 0 && <Empty icon={<Utensils size={15} />}>Nothing logged yet. You can also tell Claude "I ate…" or send it a photo.</Empty>}

      {MEALS.map(meal => {
        const list = mine.filter(e => e.meal === meal);
        const sub = sum(list);
        return (
          <Card key={meal} className="overflow-hidden">
            <div className="flex items-center justify-between px-4 lg:px-5 py-3 border-b border-white/[0.05]">
              <h2 className="text-sm font-semibold text-white" style={h2Style}>{MEAL_LABEL[meal]}</h2>
              <span className="text-[12px] text-zinc-400 lg:hidden" style={tnum}>{list.length ? <><span className="text-zinc-200">{fmtN(sub.kcal)}</span> kcal · {fmtN(sub.protein)}g P</> : ''}</span>
              {list.length > 0 && <MacroCols e={sub} cls="text-[12px] text-zinc-500" kcalCls="text-[13px] font-semibold text-zinc-100" />}
            </div>
            {list.map(e => <EntryRow key={e.id} e={e} onOpen={() => setOpenId(e.id)} onOpenRecipe={onOpenRecipe} />)}
            {editing === 'new:' + meal
              ? <EntryForm key={draft} init={{ ...blank(day, meal), name: draft }} isNew onDone={() => setEditing(null)} />
              : editing === 'recipe:' + meal
              ? <RecipePicker date={day} meal={meal} onDone={() => setEditing(null)} />
              : editing === 'copy:' + meal
              ? <CopyPicker entries={entries} friendFoods={friendFoods} day={day} meal={meal} onDone={() => setEditing(null)} />
              : <div className="flex">
                  <button onClick={() => { setDraft(''); setEditing('new:' + meal); }} className="flex-1 flex items-center gap-1.5 px-4 lg:px-5 py-2.5 text-[13px] font-medium text-amber-300! hover:text-amber-200! hover:bg-white/[0.03] transition-colors"><Plus size={14} />Add</button>
                  <button onClick={() => setEditing('recipe:' + meal)} className="flex items-center gap-1.5 px-4 lg:px-5 py-2.5 text-[13px] text-zinc-500! hover:text-amber-300! hover:bg-white/[0.03] transition-colors"><BookOpen size={13} />From recipe</button>
                  <button onClick={() => setEditing('copy:' + meal)} title="Copy food you logged before" className="flex items-center gap-1.5 px-4 lg:px-5 py-2.5 text-[13px] text-zinc-500! hover:text-amber-300! hover:bg-white/[0.03] transition-colors"><Copy size={13} />Copy</button>
                </div>}
          </Card>
        );
      })}
      </div>
      </div>
      {openEntry && (
        <Modal title={openEntry.recipeId ? 'Edit recipe portion' : 'Edit food'} onClose={() => setOpenId(null)}>
          <EntryForm key={openEntry.id} init={openEntry} inModal onDone={() => setOpenId(null)} onOpenRecipe={id => { setOpenId(null); onOpenRecipe(id); }} />
        </Modal>
      )}
    </div>
  );
}

// Desktop-only macro columns (Protein, Carbs, Fat, kcal), aligned with the column header above the meals
function MacroCols({ e, cls = 'text-[13px] text-zinc-400', kcalCls = 'text-sm text-zinc-100' }: { e: { kcal: number; protein: number; carbs: number; fat: number }; cls?: string; kcalCls?: string }) {
  return (
    <span className="hidden lg:grid grid-cols-[72px_72px_72px_88px] shrink-0 text-right" style={tnum}>
      <span className={cls}>{fmtN(e.protein)}</span><span className={cls}>{fmtN(e.carbs)}</span><span className={cls}>{fmtN(e.fat)}</span><span className={kcalCls}>{fmtN(e.kcal)}</span>
    </span>
  );
}

// Desktop only: last 7 days (ending on the shown day) of kcal eaten vs burned, and body weight
function MiniTrend({ day, entries, weights, targets }: { day: string; entries: FoodEntry[]; weights: Weigh[]; targets: Targets }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)), [day]);
  const totals = useMemo(() => dailyTotals(entries), [entries]);
  const wBy = Object.fromEntries(weights.map(w => [w.date, w.kg]));
  return (
    <>
      <BalanceChart title="Eaten vs burned · 7 days" days={days} eaten={days.map(d => totals[d]?.kcal ?? null)} targets={targets} H={120} glow={ACC.food} />
      <Chart title="Weight · 7 days" unit="kg" days={days} vals={days.map(d => wBy[d] ?? null)} target={null} kind="line" color={WEIGHT} decimals={1} empty="No weigh-ins this week" H={100} glow={WEIGHT} />
    </>
  );
}

export const blank = (date: string, meal: Meal): FoodEntry => ({ id: uid(), date, meal, name: '', kcal: 0, protein: 0, carbs: 0, fat: 0, source: 'manual', updatedAt: 0 });

const EXERCISE_INFO = "These are the active calories your phone sends from Health Connect or Apple Health. Only 60% are added, because trackers usually overestimate burn by 20–50%. Your base target excludes exercise, so it isn't counted twice; the adaptive estimate also corrects for any tracker bias over time.";
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

interface SummaryProps { tot: ReturnType<typeof sum>; targets: Targets; burn?: Burn; day: string; today: string }

function Summary({ tot, targets, burn, day, today }: SummaryProps) {
  // The day's target = base (no exercise) + that day's exercise. For today this equals targets.kcal.
  const active = burn ? Math.round(activeFor(burn, targets.bmr, dayFraction(day, today))) : 0;
  const exercise = Math.round(EXERCISE_FACTOR * active);
  const base = targets.baseKcal;
  const target = base !== null ? base + exercise : null;
  const split = macroSplit(target, targets.protein);
  const macroT = { protein: targets.protein, carbs: split.carbs, fat: split.fat };
  const left = target !== null ? target - tot.kcal : null;
  const over = left !== null && left < 0;
  const ringColor = over ? ACC.late : ACC.food;
  const ringCenter = (big: number) => (
    <>
      <span className="font-semibold leading-none text-white" style={{ ...tnum, fontSize: big, color: over ? ACC.late : undefined }}>{left !== null ? fmtN(Math.abs(left)) : fmtN(tot.kcal)}</span>
      <span className="text-[10px] uppercase tracking-wider text-zinc-500 mt-1.5">{left === null ? 'kcal eaten' : over ? 'kcal over' : 'kcal left'}</span>
    </>
  );
  const meters = (['protein', 'carbs', 'fat'] as const).map(k => <Meter key={k} label={MACRO[k].label} value={tot[k]} max={macroT[k]} color={MACRO[k].hex} />);
  const noGoal = target === null && <div className="text-[12px] text-zinc-400" style={tnum}>{fmtN(tot.kcal)} eaten · set a goal for a target</div>;
  return (
    <>
      {/* Phone: one card (ring + macro meters, then the budget row) */}
      <Card glow={ACC.food} className="lg:hidden z-10 p-4 flex flex-col gap-3">
        <div className="flex items-center gap-4">
          <Ring value={tot.kcal} max={target ?? 0} color={ringColor} size={124} stroke={10}>{ringCenter(26)}</Ring>
          <div className="flex-1 min-w-0 flex flex-col gap-2.5">{noGoal}{meters}</div>
        </div>
        {target !== null && <Breakdown base={base!} food={tot.kcal} exercise={burn ? exercise : null} left={left!} />}
        {burn && <ExerciseLine burn={burn} active={active} />}
      </Card>
      {/* Desktop: a hero row like the hub's (fuel ring, macros, budget) */}
      <div className="hidden lg:grid grid-cols-3 gap-5">
        <Card glow={ACC.food} className="p-5 flex items-center gap-5">
          <Ring value={tot.kcal} max={target ?? 0} color={ringColor} size={128} stroke={11}>{ringCenter(28)}</Ring>
          <div className="flex flex-col gap-1.5 min-w-0">
            <Label>Fuel</Label>
            <span className="text-[14px] text-zinc-400" style={tnum}><span className="text-[22px] font-semibold text-white">{fmtN(tot.kcal)}</span>{target !== null ? <> / {fmtN(target)} kcal</> : ' kcal'}</span>
            {target !== null && burn && exercise > 0 && <span className="text-[12px] text-zinc-500" style={tnum}>incl. +{fmtN(exercise)} exercise</span>}
            {noGoal}
          </div>
        </Card>
        <Card glow={ACC.protein} className="p-5 flex flex-col gap-3">
          <Label>Macros</Label>
          {meters}
        </Card>
        <Card glow={ACC.gym} className="z-10 p-5 flex flex-col gap-3">
          <Label>Budget</Label>
          <div className="flex-1 flex flex-col justify-center gap-4">
            {target !== null
              ? <Breakdown base={base!} food={tot.kcal} exercise={burn ? exercise : null} left={left!} big />
              : <div className="text-[12.5px] text-zinc-500">Set a goal to see Base − Food + Exercise.</div>}
            {burn && <ExerciseLine burn={burn} active={active} />}
          </div>
        </Card>
      </div>
    </>
  );
}

// MyFitnessPal style: Base − Food + Exercise = Remaining. The ⓘ next to Exercise explains the 60%.
function Breakdown({ base, food, exercise, left, big }: { base: number; food: number; exercise: number | null; left: number; big?: boolean }) {
  const [info, setInfo] = useState(false);
  const cell = (v: string, l: ReactNode, cls = 'text-zinc-100') => (
    <div className="flex flex-col items-center min-w-0 gap-0.5"><span className={`${big ? 'text-[20px]' : 'text-[15px]'} font-semibold leading-tight ${cls}`} style={tnum}>{v}</span><span className="text-[10.5px] uppercase tracking-wider text-zinc-500 inline-flex items-center gap-0.5">{l}</span></div>
  );
  const op = (t: string) => <span className="text-[13px] text-zinc-600 pb-4">{t}</span>;
  return (
    <div className={`relative ${big ? '' : 'border-t border-white/[0.06] pt-3'}`}>
      <div className="flex items-end justify-around gap-1">
        {cell(fmtN(base), 'Base')}{op('−')}{cell(fmtN(food), 'Food')}
        {exercise !== null && <>{op('+')}{cell(`+${fmtN(exercise)}`, <>Exercise
          <button type="button" onClick={() => setInfo(o => !o)} title={EXERCISE_INFO} aria-label="About exercise calories" aria-expanded={info}
            className="inline-flex p-0.5 text-zinc-500! hover:text-zinc-200!"><Info size={12} /></button></>, 'text-mint-300')}</>}
        {op('=')}{cell(fmtN(Math.abs(left)), left < 0 ? 'Over' : 'Remaining', left < 0 ? 'text-rose-300' : 'text-amber-200')}
      </div>
      {info && (
        <div role="note" onClick={() => setInfo(false)}
          className="absolute left-0 right-0 top-full mt-1 z-20 rounded-xl border border-white/[0.1] bg-[var(--raise,#18191d)] px-3 py-2 text-[12px] leading-relaxed text-zinc-300 shadow-[0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.8))]">
          {EXERCISE_INFO}
        </div>
      )}
    </div>
  );
}

function ExerciseLine({ burn, active }: { burn: Burn; active: number }) {
  const bits = [`${fmtN(active)} active kcal`, burn.steps != null ? `${fmtN(burn.steps)} steps` : '', burn.syncedAt ? `synced ${hhmm(burn.syncedAt)}` : ''].filter(Boolean);
  return <div className="text-center text-[11px] text-zinc-500 -mt-1" style={tnum}>{bits.join(' · ')}</div>;
}

export function EntryRow({ e, onOpen, onOpenRecipe }: { e: FoodEntry; onOpen?: () => void; onOpenRecipe?: (id: string) => void }) {
  const who = e.editedBy && e.editedBy !== e.by ? `changed by ${e.editedBy}` : e.by ? `added by ${e.by}` : '';
  return (
    <button onClick={onOpen} disabled={!onOpen} className="w-full text-left flex items-center gap-3 px-4 lg:px-5 py-2.5 border-b border-white/[0.05] hover:bg-white/[0.04] transition-colors">
      {e.photoUrl ? <img src={e.photoUrl} alt="" className="h-9 w-9 rounded-md object-cover shrink-0" /> : null}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm text-zinc-100 truncate">{e.name || 'Untitled'}</span>
          {e.recipeId && onOpenRecipe && <span role="button" tabIndex={0} title="Open the recipe version this came from"
            onClick={ev => { ev.stopPropagation(); onOpenRecipe(e.recipeId!); }}
            onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); onOpenRecipe(e.recipeId!); } }}
            className={`${tag} bg-amber-300/15 text-amber-200 hover:bg-amber-300/25`}>recipe</span>}
          {e.source === 'estimate' && <span className={`${tag} bg-white/[0.07] text-zinc-400`}>est.</span>}
        </div>
        <div className="text-[12px] text-zinc-500 truncate lg:hidden" style={tnum}>{[e.time, e.qty, `P ${fmtN(e.protein)} · C ${fmtN(e.carbs)} · F ${fmtN(e.fat)}`].filter(Boolean).join(' · ')}</div>
        {who && <div className="text-[12px] text-amber-200/70 truncate lg:hidden">{who}</div>}
        {(e.time || e.qty || who) && <div className="hidden lg:block text-[12px] text-zinc-500 truncate">{[e.time, e.qty, who].filter(Boolean).join(' · ')}</div>}
      </div>
      <span className="text-sm text-zinc-100 shrink-0 lg:hidden" style={tnum}>{fmtN(e.kcal)}</span>
      <MacroCols e={e} />
    </button>
  );
}

export function EntryForm({ init, isNew, inModal, onDone, onOpenRecipe }: { init: FoodEntry; isNew?: boolean; inModal?: boolean; onDone: () => void; onOpenRecipe?: (id: string) => void }) {
  const log = useFoodLog();
  const [f, setF] = useState(init);
  const recipes = useRecipes();
  const recipe = f.recipeId ? recipes[f.recipeId] : undefined;
  const set = <K extends keyof FoodEntry>(k: K, v: FoodEntry[K]) => setF(x => ({ ...x, [k]: v }));
  // Changing the amount scales the macros from the saved entry: "1 piece" -> "3 pieces" is x3. Typing a macro by hand
  // makes that the new reference, so later amount changes scale from what you typed.
  const base = useRef({ n: qtyNumber(init.qty) ?? 1, e: init, qty: init.qty || '1' });
  const ratio = (() => { const n = qtyNumber(f.qty); return n && n > 0 ? n / base.current.n : 1; })();
  const setQty = (qty: string) => {
    const n = qtyNumber(qty);
    setF(x => (n && n > 0 && !isNew ? { ...x, qty, ...scaleEntry(base.current.e, n / base.current.n) } : { ...x, qty }));
  };
  const setMacro = (k: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', v: number | undefined) => setF(x => {
    const next = { ...x, [k]: v };
    base.current = { n: qtyNumber(x.qty) ?? base.current.n, e: next, qty: x.qty || base.current.qty };
    return next;
  });
  const num = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (
    <label className="flex flex-col gap-1"><span className={label}>{k === 'kcal' ? 'kcal' : `${k} g`}</span>
      <input className={field} inputMode="decimal" type="number" min={0} step="any" value={f[k] || ''} onChange={e => setMacro(k, Number(e.target.value) || 0)} /></label>
  );
  const ok = f.name.trim().length > 0;
  const save = () => {
    if (!ok) return;
    const { updatedAt: _u, ...rest } = f;
    const clean = Object.fromEntries(Object.entries({ ...rest, name: f.name.trim() }).filter(([, v]) => v !== '' && v !== undefined)) as Omit<FoodEntry, 'updatedAt'>;
    log.save(clean);
    onDone();
  };
  return (
    <form onSubmit={e => { e.preventDefault(); save(); }} className={`flex flex-col gap-2.5 px-4 py-3 ${inModal ? 'pb-4' : 'border-b border-white/[0.05] bg-white/[0.02]'}`}>
      {f.recipeId && inModal && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.05] px-3 py-2">
          <BookOpen size={16} className="text-amber-300 shrink-0" aria-hidden />
          <div className="flex-1 min-w-0 text-[13px]">
            <div className="text-white truncate">{recipe?.name ?? f.name}{recipe?.date ? <span className="text-zinc-500"> · version {fmtDay(recipe.date)}</span> : null}</div>
            <div className="text-zinc-400">Portion: {f.portion ? portionText(f.portion) : f.qty || 'unknown'}</div>
          </div>
          {onOpenRecipe && <button type="button" onClick={() => onOpenRecipe(f.recipeId!)} className="shrink-0 text-[12px] font-semibold text-amber-300! hover:text-amber-200!">Open recipe →</button>}
        </div>
      )}
      <input className={field} placeholder="What was it? e.g. Chicken rice" value={f.name} onChange={e => set('name', e.target.value)} autoFocus={isNew} />
      <div className="grid grid-cols-2 gap-2">
        <input className={field} placeholder="Amount, e.g. 1 bowl" value={f.qty ?? ''} onChange={e => setQty(e.target.value)} aria-label="Amount" />
        <select className={field} value={f.meal} onChange={e => set('meal', e.target.value as Meal)} aria-label="Meal">{MEALS.map(m => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}</select>
      </div>
      {!isNew && Math.abs(ratio - 1) > 0.001 && (
        <div className="-mt-1 text-[12px] text-amber-200/90" style={tnum}>
          Scaled ×{Math.round(ratio * 100) / 100} from {base.current.qty} ({fmtN(base.current.e.kcal)} kcal)
          <button type="button" onClick={() => setF(x => ({ ...x, qty: base.current.qty === '1' && !init.qty ? '' : base.current.qty, ...scaleEntry(base.current.e, 1) }))} className="ml-2 text-zinc-400! hover:text-white! underline">Reset</button>
        </div>
      )}
      <div className="grid grid-cols-4 gap-2">{num('kcal')}{num('protein')}{num('carbs')}{num('fat')}</div>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1"><span className={label}>Fibre g</span><input className={field} type="number" inputMode="decimal" min={0} step="any" value={f.fibre ?? ''} onChange={e => setMacro('fibre', e.target.value === '' ? undefined : Number(e.target.value))} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Time</span><input className={field} type="time" value={f.time ?? ''} onChange={e => set('time', e.target.value || undefined)} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Date</span><input className={field} type="date" value={f.date} onChange={e => e.target.value && set('date', e.target.value)} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className={field} value={f.source} onChange={e => set('source', e.target.value as FoodEntry['source'])} aria-label="Source">
          <option value="manual">Manual</option><option value="label">From label</option><option value="estimate">Estimate</option>
        </select>
        {!log.friend && <div className="relative"><Camera size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" /><input className={`${field} !pl-7`} placeholder="Photo URL" value={f.photoUrl ?? ''} onChange={e => set('photoUrl', e.target.value)} /></div>}
      </div>
      <input className={field} placeholder="Note" value={f.note ?? ''} onChange={e => set('note', e.target.value)} />
      <div className="flex gap-2 items-center">
        {f.recipeId && onOpenRecipe && !inModal && <button type="button" onClick={() => onOpenRecipe(f.recipeId!)} className="inline-flex items-center gap-1 text-[12px] text-amber-300!"><BookOpen size={12} />Recipe</button>}
        {!isNew && <button type="button" onClick={() => { log.remove(f.id); onDone(); }} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[13px] text-zinc-400! hover:text-rose-300! hover:border-rose-300/40 transition-colors" aria-label="Delete"><Trash2 size={14} />{inModal && 'Delete'}</button>}
        <button type="button" onClick={onDone} className={`${btnGhost} ml-auto`}>Cancel</button>
        <button disabled={!ok} className={`${btnPrimary} !px-3 !py-1.5`}>{isNew ? 'Add' : 'Save'}</button>
      </div>
    </form>
  );
}

// --- copy food logged before ---

// A copy of an entry on the viewed day / meal: same food, portion and macros (recipe link too), new id.
// Time is "now" when copying into today, otherwise left blank.
const relDay = (d: string, today: string) => d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : fmtDay(d);
const possessive = (rel: string) => (rel === 'Today' || rel === 'Yesterday' ? `${rel.toLowerCase()}'s` : `${rel}'s`);

// Everything ever logged, today included, newest first, one row per distinct food (name + amount + kcal), then foods only
// in friends' diaries, marked with their name.
// Tap one to add it to this meal; "all of <day>'s <meal>" copies that whole meal.
function CopyPicker({ entries, friendFoods, day, meal, onDone }: { entries: FoodEntry[]; friendFoods: FriendFood[]; day: string; meal: Meal; onDone: () => void }) {
  const log = useFoodLog();
  const [q, setQ] = useState('');
  const today = todayKey();
  const logged = useMemo(() => entries.filter(e => e.name.trim())
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.meal === meal) - Number(a.meal === meal) || b.updatedAt - a.updatedAt), [entries, meal]);
  const distinct = useMemo(() => {
    const seen = new Set<string>(), out: (FoodEntry | FriendFood)[] = [];
    for (const e of [...logged, ...friendFoods]) { const k = `${e.name.trim().toLowerCase()}|${(e.qty || '').trim().toLowerCase()}|${Math.round(e.kcal)}`; if (!seen.has(k)) { seen.add(k); out.push(e); } }
    return out;
  }, [logged, friendFoods]);
  // The latest day before the viewed one that has this meal logged
  const prevMeal = useMemo(() => {
    const d = logged.find(e => e.meal === meal && e.date < day)?.date;
    return d ? { date: d, list: logged.filter(e => e.date === d && e.meal === meal) } : null;
  }, [logged, meal, day]);
  const ql = q.trim().toLowerCase();
  const words = ql.split(/\s+/);
  const found = distinct.filter(e => { const text = `${e.name} ${e.qty || ''}`.toLowerCase(); return words.every(w => text.includes(w)); });
  const list = found.slice(0, 100);
  return (
    <div className="flex flex-col gap-2 px-4 py-3 border-b border-white/[0.05] bg-white/[0.02]">
      <div className="flex gap-2">
        <input className={field} placeholder="Search everything you've logged" value={q} onChange={e => setQ(e.target.value)} autoFocus aria-label="Search logged foods" />
        <button type="button" onClick={onDone} className={btnGhost}>Cancel</button>
      </div>
      {prevMeal && !ql && (
        <button type="button" onClick={() => { prevMeal.list.forEach(e => copyEntry(log, e, day, meal)); onDone(); }}
          className="text-left flex items-center gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-2 py-2 hover:bg-amber-300/10 transition-colors">
          <Copy size={13} className="text-amber-300 shrink-0" />
          <span className="flex-1 min-w-0"><span className="block text-sm text-white truncate">All of {possessive(relDay(prevMeal.date, today))} {MEAL_LABEL[meal].toLowerCase()}</span>
            <span className="block text-[11px] text-zinc-500 truncate" style={tnum}>{prevMeal.list.length} item{prevMeal.list.length === 1 ? '' : 's'} · {fmtN(sum(prevMeal.list).kcal)} kcal · {prevMeal.list.map(e => e.name).join(', ')}</span></span>
        </button>
      )}
      {list.length === 0 && <div className="text-[12px] text-zinc-500 py-1">{distinct.length ? 'No match' : 'Nothing logged yet'}</div>}
      <div className="flex flex-col max-h-72 overflow-auto">
        {list.map(e => (
          <button key={'from' in e ? `${e.from}:${e.id}` : e.id} type="button" onClick={() => { if ('from' in e) copyFriendFood(log, e, day, meal); else copyEntry(log, e, day, meal); onDone(); }} className="text-left flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/[0.05] transition-colors">
            <Plus size={13} className="text-amber-300/70 shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5 min-w-0"><span className="text-sm text-white truncate">{e.name}</span>{'from' in e && <span className={friendTag}>{e.from}'s diary</span>}</span>
              <span className="block text-[11px] text-zinc-500 truncate" style={tnum}>{[relDay(e.date, today) + ' ' + MEAL_LABEL[e.meal].toLowerCase(), e.qty, `P ${fmtN(e.protein)} · C ${fmtN(e.carbs)} · F ${fmtN(e.fat)}`].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="text-sm text-zinc-200 shrink-0" style={tnum}>{fmtN(e.kcal)}</span>
          </button>
        ))}
        {found.length > list.length && <div className="px-2 py-2 text-[12px] text-zinc-500">Showing {list.length} of {found.length}. {ql ? 'Add another word' : 'Type'} to find the rest.</div>}
      </div>
    </div>
  );
}
