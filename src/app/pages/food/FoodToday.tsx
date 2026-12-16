import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Camera, Info, BookOpen } from 'lucide-react';
import { Burn, FoodEntry, Meal, saveFood, removeFood, uid } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, Targets, addDays, sum, todayKey, activeFor, dayFraction, EXERCISE_FACTOR, macroSplit } from '../../lib/food';
import { RecipePicker } from './FoodRecipes';
import { card, field, btnPrimary, btnGhost, label, MACRO, fmtN, fmtDay, h2Style } from './ui';

interface Props { day: string; setDay: (d: string) => void; entries: FoodEntry[]; targets: Targets; burn?: Burn; onOpenRecipe: (id: string) => void }

export function TodayView({ day, setDay, entries, targets, burn, onOpenRecipe }: Props) {
  const today = todayKey();
  const mine = entries.filter(e => e.date === day).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.updatedAt - b.updatedAt);
  const tot = sum(mine);
  const [editing, setEditing] = useState<string | null>(null);   // entry id, "new:<meal>" or "recipe:<meal>"
  const nb = 'rounded-lg border border-white/10 p-2 text-zinc-400! hover:text-white! disabled:opacity-30';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button className={nb} onClick={() => setDay(addDays(day, -1))} aria-label="Previous day"><ChevronLeft size={16} /></button>
        <div className="flex-1 text-center text-sm font-semibold text-white">{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : fmtDay(day)}</div>
        {day !== today && <button className="text-[12px] text-cyan-300!" onClick={() => setDay(today)}>Today</button>}
        <button className={nb} onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Next day"><ChevronRight size={16} /></button>
      </div>

      <Summary tot={tot} targets={targets} burn={burn} day={day} today={today} />

      {mine.length === 0 && <div className="rounded-xl border border-dashed border-white/15 px-4 py-3 text-center text-[13px] text-zinc-400">Send Claude a photo or "I ate…" to log food</div>}

      {MEALS.map(meal => {
        const list = mine.filter(e => e.meal === meal);
        const sub = sum(list);
        return (
          <section key={meal} className={`${card} !p-0 overflow-hidden`}>
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5">
              <h2 className="text-sm font-semibold text-white" style={h2Style}>{MEAL_LABEL[meal]}</h2>
              <span className="text-[12px] text-zinc-400 tabular-nums">{list.length ? `${fmtN(sub.kcal)} kcal · ${fmtN(sub.protein)}g P` : ''}</span>
            </div>
            {list.map(e => editing === e.id
              ? <EntryForm key={e.id} init={e} onDone={() => setEditing(null)} onOpenRecipe={onOpenRecipe} />
              : <EntryRow key={e.id} e={e} onOpen={() => setEditing(e.id)} onOpenRecipe={onOpenRecipe} />)}
            {editing === 'new:' + meal
              ? <EntryForm init={blank(day, meal)} isNew onDone={() => setEditing(null)} />
              : editing === 'recipe:' + meal
              ? <RecipePicker date={day} meal={meal} onDone={() => setEditing(null)} />
              : <div className="flex">
                  <button onClick={() => setEditing('new:' + meal)} className="flex-1 flex items-center gap-1.5 px-4 py-2.5 text-[13px] text-cyan-300! hover:bg-white/[0.03]"><Plus size={14} />Add</button>
                  <button onClick={() => setEditing('recipe:' + meal)} className="flex items-center gap-1.5 px-4 py-2.5 text-[13px] text-zinc-400! hover:text-cyan-300! hover:bg-white/[0.03]"><BookOpen size={13} />From recipe</button>
                </div>}
          </section>
        );
      })}
    </div>
  );
}

const blank = (date: string, meal: Meal): FoodEntry => ({ id: uid(), date, meal, name: '', kcal: 0, protein: 0, carbs: 0, fat: 0, source: 'manual', updatedAt: 0 });

const EXERCISE_INFO = "Your Fitbit's active calories arrive via Health Connect. Only 60% are added, because trackers usually overestimate burn by 20–50%. Your base target excludes exercise, so it isn't counted twice; the adaptive estimate also corrects for any tracker bias over time.";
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
  const frac = target ? Math.min(1, tot.kcal / target) : 0;
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className={`${card} flex flex-col gap-3`}>
     <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: 128, height: 128 }}>
        <svg width="128" height="128" viewBox="0 0 128 128" aria-hidden>
          <circle cx="64" cy="64" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          <circle cx="64" cy="64" r={R} fill="none" stroke={over ? '#fbbf24' : '#67e8f9'} strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 64 64)" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={`text-2xl font-semibold tabular-nums ${over ? 'text-amber-300' : 'text-white'}`}>{left !== null ? fmtN(Math.abs(left)) : fmtN(tot.kcal)}</div>
          <div className="text-[11px] text-zinc-400">{left === null ? 'kcal eaten' : over ? 'kcal over' : 'kcal left'}</div>
        </div>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        {target === null && <div className="text-[12px] text-zinc-400 tabular-nums">{fmtN(tot.kcal)} eaten · set a goal for a target</div>}
        {(['protein', 'carbs', 'fat'] as const).map(k => {
          const t = macroT[k];
          return (
            <div key={k}>
              <div className="flex justify-between text-[12px]"><span className="text-zinc-300">{MACRO[k].label}</span><span className="text-zinc-400 tabular-nums">{fmtN(tot[k])}{t ? ` / ${t}` : ''} g</span></div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-1"><div className={`h-full rounded-full ${MACRO[k].bar}`} style={{ width: `${t ? Math.min(100, tot[k] / t * 100) : 0}%` }} /></div>
            </div>
          );
        })}
      </div>
     </div>
      {target !== null && <Breakdown base={base!} food={tot.kcal} exercise={burn ? exercise : null} left={left!} />}
      {burn && <ExerciseLine burn={burn} active={active} />}
    </div>
  );
}

// MyFitnessPal style: Base − Food + Exercise = Remaining. The ⓘ next to Exercise explains the 60%.
function Breakdown({ base, food, exercise, left }: { base: number; food: number; exercise: number | null; left: number }) {
  const [info, setInfo] = useState(false);
  const cell = (v: string, l: ReactNode, cls = 'text-zinc-100') => (
    <div className="flex flex-col items-center min-w-0"><span className={`text-[15px] font-semibold tabular-nums ${cls}`}>{v}</span><span className="text-[11px] text-zinc-500 inline-flex items-center gap-0.5">{l}</span></div>
  );
  const op = (t: string) => <span className="text-[13px] text-zinc-500 pb-4">{t}</span>;
  return (
    <div className="relative border-t border-white/5 pt-3">
      <div className="flex items-end justify-around gap-1">
        {cell(fmtN(base), 'Base')}{op('−')}{cell(fmtN(food), 'Food')}
        {exercise !== null && <>{op('+')}{cell(`+${fmtN(exercise)}`, <>Exercise
          <button type="button" onClick={() => setInfo(o => !o)} title={EXERCISE_INFO} aria-label="About exercise calories" aria-expanded={info}
            className="inline-flex p-0.5 text-zinc-500! hover:text-zinc-200!"><Info size={12} /></button></>, 'text-emerald-300')}</>}
        {op('=')}{cell(fmtN(Math.abs(left)), left < 0 ? 'Over' : 'Remaining', left < 0 ? 'text-amber-300' : 'text-cyan-300')}
      </div>
      {info && (
        <div role="note" onClick={() => setInfo(false)}
          className="absolute left-0 right-0 top-full mt-1 z-10 rounded-lg border border-white/10 bg-[#1c1d21] px-3 py-2 text-[12px] leading-relaxed text-zinc-300 shadow-lg">
          {EXERCISE_INFO}
        </div>
      )}
    </div>
  );
}

function ExerciseLine({ burn, active }: { burn: Burn; active: number }) {
  const bits = [`${fmtN(active)} active kcal`, burn.steps != null ? `${fmtN(burn.steps)} steps` : '', burn.syncedAt ? `synced ${hhmm(burn.syncedAt)}` : ''].filter(Boolean);
  return <div className="text-center text-[11px] text-zinc-500 tabular-nums -mt-1">{bits.join(' · ')}</div>;
}

function EntryRow({ e, onOpen, onOpenRecipe }: { e: FoodEntry; onOpen: () => void; onOpenRecipe: (id: string) => void }) {
  return (
    <button onClick={onOpen} className="w-full text-left flex items-center gap-3 px-4 py-2.5 border-b border-white/5 hover:bg-white/[0.03]">
      {e.photoUrl ? <img src={e.photoUrl} alt="" className="h-9 w-9 rounded-md object-cover shrink-0" /> : null}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm text-white truncate">{e.name || 'Untitled'}</span>
          {e.recipeId && <span role="button" tabIndex={0} title="Open the recipe version this came from"
            onClick={ev => { ev.stopPropagation(); onOpenRecipe(e.recipeId!); }}
            onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); onOpenRecipe(e.recipeId!); } }}
            className="shrink-0 rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide bg-cyan-300/15 text-cyan-300 hover:bg-cyan-300/25">recipe</span>}
          {e.source === 'estimate' && <span className="shrink-0 rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide bg-amber-300/15 text-amber-300">est.</span>}
        </div>
        <div className="text-[12px] text-zinc-500 truncate">{[e.time, e.qty, `P ${fmtN(e.protein)} · C ${fmtN(e.carbs)} · F ${fmtN(e.fat)}`].filter(Boolean).join(' · ')}</div>
      </div>
      <span className="text-sm text-zinc-200 tabular-nums shrink-0">{fmtN(e.kcal)}</span>
    </button>
  );
}

function EntryForm({ init, isNew, onDone, onOpenRecipe }: { init: FoodEntry; isNew?: boolean; onDone: () => void; onOpenRecipe?: (id: string) => void }) {
  const [f, setF] = useState(init);
  const set = <K extends keyof FoodEntry>(k: K, v: FoodEntry[K]) => setF(x => ({ ...x, [k]: v }));
  const num = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (
    <label className="flex flex-col gap-1"><span className={label}>{k === 'kcal' ? 'kcal' : `${k} g`}</span>
      <input className={field} inputMode="decimal" type="number" min={0} step="any" value={f[k] || ''} onChange={e => set(k, Number(e.target.value) || 0)} /></label>
  );
  const ok = f.name.trim().length > 0;
  const save = () => {
    if (!ok) return;
    const { updatedAt: _u, ...rest } = f;
    const clean = Object.fromEntries(Object.entries({ ...rest, name: f.name.trim() }).filter(([, v]) => v !== '' && v !== undefined)) as Omit<FoodEntry, 'updatedAt'>;
    saveFood(clean);
    onDone();
  };
  return (
    <form onSubmit={e => { e.preventDefault(); save(); }} className="flex flex-col gap-2.5 px-4 py-3 border-b border-white/5 bg-white/[0.02]">
      <input className={field} placeholder="What was it? e.g. Chicken rice" value={f.name} onChange={e => set('name', e.target.value)} autoFocus={isNew} />
      <div className="grid grid-cols-2 gap-2">
        <input className={field} placeholder="Amount, e.g. 1 bowl" value={f.qty ?? ''} onChange={e => set('qty', e.target.value)} />
        <select className={field} value={f.meal} onChange={e => set('meal', e.target.value as Meal)} aria-label="Meal">{MEALS.map(m => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}</select>
      </div>
      <div className="grid grid-cols-4 gap-2">{num('kcal')}{num('protein')}{num('carbs')}{num('fat')}</div>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1"><span className={label}>Fibre g</span><input className={field} type="number" inputMode="decimal" min={0} step="any" value={f.fibre ?? ''} onChange={e => set('fibre', e.target.value === '' ? undefined : Number(e.target.value))} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Time</span><input className={field} type="time" value={f.time ?? ''} onChange={e => set('time', e.target.value || undefined)} /></label>
        <label className="flex flex-col gap-1"><span className={label}>Date</span><input className={field} type="date" value={f.date} onChange={e => e.target.value && set('date', e.target.value)} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className={field} value={f.source} onChange={e => set('source', e.target.value as FoodEntry['source'])} aria-label="Source">
          <option value="manual">Manual</option><option value="label">From label</option><option value="estimate">Estimate</option>
        </select>
        <div className="relative"><Camera size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" /><input className={`${field} !pl-7`} placeholder="Photo URL" value={f.photoUrl ?? ''} onChange={e => set('photoUrl', e.target.value)} /></div>
      </div>
      <input className={field} placeholder="Note" value={f.note ?? ''} onChange={e => set('note', e.target.value)} />
      <div className="flex gap-2 items-center">
        {f.recipeId && onOpenRecipe && <button type="button" onClick={() => onOpenRecipe(f.recipeId!)} className="inline-flex items-center gap-1 text-[12px] text-cyan-300!"><BookOpen size={12} />Recipe</button>}
        {!isNew && <button type="button" onClick={() => { removeFood(f.id); onDone(); }} className="rounded-lg border border-white/10 p-2 text-zinc-500! hover:text-red-400! hover:border-red-400/50" aria-label="Delete"><Trash2 size={14} /></button>}
        <button type="button" onClick={onDone} className={`${btnGhost} ml-auto`}>Cancel</button>
        <button disabled={!ok} className={`${btnPrimary} !px-3 !py-1.5`}>{isNew ? 'Add' : 'Save'}</button>
      </div>
    </form>
  );
}
