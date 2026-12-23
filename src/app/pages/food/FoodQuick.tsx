import { useMemo, useState, type ReactNode } from 'react';
import { Plus, Copy, Utensils, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { FoodEntry, Meal, Recipe, uid, useRecipes } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, addDays, latestRecipes, parseQuick, sum, todayKey, usualFoods } from '../../lib/food';
import { LogPortion, defaultMeal } from './FoodRecipes';
import { useFoodLog, type FoodLog } from './foodLog';
import type { FriendFood } from '../../lib/friends';
import { fmtN, friendTag } from './ui';
import { Card } from './Card';
import { ACC, num as tnum } from '../../components/appkit';

// One box for the daily routine: tap a usual food, repeat yesterday's meal, or type. Typing searches everything logged
// before and the recipes; "Latte 180" logs a new food with its calories. Everything is one tap (or Enter), with Undo.

/** Log a past food again. Returns the new entry's id. */
export function copyEntry(log: FoodLog, e: FoodEntry, day: string, meal: Meal): string {
  const { id: _i, updatedAt: _u, time: _t, date: _d, meal: _m, photoUrl: _p, by: _b, editedBy: _e, ...rest } = e;
  const id = uid();
  log.save({ ...rest, id, date: day, meal, ...timeNow(day) });
  return id;
}

/** Log a food from a friend's diary as my own. Their note and recipe link stay behind: neither is shared with me. */
export function copyFriendFood(log: FoodLog, e: FriendFood, day: string, meal: Meal): string {
  const { from: _f, note: _n, recipeId: _r, portion: _p, ...food } = e;
  return copyEntry(log, food, day, meal);
}
const timeNow = (day: string) => (day === todayKey() ? { time: new Date().toTimeString().slice(0, 5) } : {});

interface Option { key: string; icon: ReactNode; title: string; sub: string; from?: string; kcal?: number; run: () => void }

export function QuickAdd({ entries, friendFoods = [], day, onDetails }: { entries: FoodEntry[]; friendFoods?: FriendFood[]; day: string; onDetails: (meal: Meal, name: string) => void }) {
  const log = useFoodLog();
  const [q, setQ] = useState('');
  const [meal, setMeal] = useState<Meal>(defaultMeal);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const recipes = useRecipes();
  const heads = useMemo(() => latestRecipes(recipes), [recipes]);
  const typed = parseQuick(q);
  const ask = log.friend ? `What did ${log.friend} eat?` : 'What did you eat?';

  const added = (what: string, ids: string[]) => {
    setQ('');
    toast(`Added ${what} to ${MEAL_LABEL[meal].toLowerCase()}`, { action: { label: 'Undo', onClick: () => ids.forEach(log.remove) } });
  };

  const options = useMemo((): Option[] => {
    const again = (e: FoodEntry): Option => ({
      key: e.id, icon: <Plus size={15} />, title: e.name, kcal: e.kcal,
      sub: [e.qty, `${fmtN(e.protein)} g protein`].filter(Boolean).join(' · '),
      run: () => added(e.name, [copyEntry(log, e, day, meal)]),
    });
    if (!typed.name) {
      const before = addDays(day, -1);
      const last = entries.filter(e => e.date === before && e.meal === meal);
      const none = !entries.some(e => e.date === day && e.meal === meal);
      const label = `${day === todayKey() ? "yesterday's" : "the day before's"} ${MEAL_LABEL[meal].toLowerCase()}`;
      return [
        ...(last.length > 1 && none ? [{
          key: 'same', icon: <Copy size={14} />, title: `Same as ${label}`, kcal: sum(last).kcal, sub: last.map(e => e.name).join(', '),
          run: () => added(label, last.map(e => copyEntry(log, e, day, meal))),
        }] : []),
        ...usualFoods(entries, day, meal).filter(u => u.timesAtMeal > 0).slice(0, 5).map(u => again(u.entry)),
      ];
    }
    const words = typed.name.toLowerCase().split(/\s+/);
    const hit = (name: string) => words.every(w => name.toLowerCase().includes(w));
    return [
      ...(typed.kcal !== null ? [{
        key: 'typed', icon: <Plus size={15} />, title: typed.name, kcal: typed.kcal, sub: 'New food, calories only',
        run: () => { const id = uid(); log.save({ id, date: day, meal, name: typed.name, kcal: typed.kcal!, protein: 0, carbs: 0, fat: 0, source: 'manual', ...timeNow(day) }); added(typed.name, [id]); },
      }] : []),
      ...usualFoods(entries, day, meal, true).filter(u => hit(u.entry.name)).slice(0, 6).map(u => again(u.entry)),
      ...heads.filter(r => hit(r.name)).slice(0, 4).map(r => ({ key: r.id, icon: <Utensils size={14} />, title: r.name, sub: 'Recipe, pick a portion', run: () => setRecipe(r) })),
      ...usualFoods(friendFoods, day, meal, true).filter(u => hit(u.entry.name)).slice(0, 4).map(u => {
        const e = u.entry as FriendFood;
        return { ...again(e), key: `${e.from}:${e.id}`, from: e.from, run: () => added(e.name, [copyFriendFood(log, e, day, meal)]) };
      }),
      { key: 'details', icon: <Pencil size={13} />, title: `Add “${typed.name}” with details`, sub: typed.kcal === null ? 'Or type calories after it, like “Latte 180”' : 'Amount, protein, carbs and fat', run: () => { onDetails(meal, typed.name); setQ(''); } },
    ];
  }, [entries, friendFoods, day, meal, q, heads, log]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card glow={ACC.food} className="p-4 flex flex-col gap-3">
      <form onSubmit={e => { e.preventDefault(); if (typed.name) options[0]?.run(); }}>
        {/* 16px text: iPhones zoom the page into anything smaller */}
        <input value={q} onChange={e => setQ(e.target.value)} enterKeyHint="done" autoComplete="off" aria-label={ask} placeholder={ask}
          className="w-full rounded-xl bg-white/[0.06] border border-white/[0.1] px-4 py-3 text-[16px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-300/60" />
      </form>
      <div className="flex gap-1.5" role="group" aria-label="Meal">
        {MEALS.map(m => (
          <button key={m} type="button" aria-pressed={meal === m} onClick={() => setMeal(m)}
            className={`flex-1 rounded-lg px-1 py-2 text-[12.5px] font-medium transition-colors ${meal === m ? 'bg-amber-300/15 text-amber-200!' : 'bg-white/[0.04] text-zinc-400! hover:text-white!'}`}>{MEAL_LABEL[m]}</button>
        ))}
      </div>
      {recipe
        ? <LogPortion r={recipe} date={day} meal={meal} onDone={() => { setRecipe(null); setQ(''); }} key={recipe.id + meal} />
        : options.length > 0 && (
          <div className="flex flex-col -mx-2">
            {options.map(o => (
              <button key={o.key} type="button" onClick={o.run} className="flex items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/[0.05] active:bg-white/[0.08] transition-colors">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-300/10 text-amber-300">{o.icon}</span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5 min-w-0"><span className="text-[14.5px] text-white truncate">{o.title}</span>{o.from && <span className={friendTag}>{o.from}'s diary</span>}</span>
                  <span className="block text-[12px] text-zinc-500 truncate" style={tnum}>{o.sub}</span>
                </span>
                {o.kcal !== undefined && <span className="shrink-0 text-[14px] text-zinc-300" style={tnum}>{fmtN(o.kcal)}</span>}
              </button>
            ))}
          </div>
        )}
      {!options.length && !recipe && <div className="text-[12.5px] text-zinc-500">Type a food and its calories, like “Latte 180”. What you log often shows up here for one-tap adding.</div>}
    </Card>
  );
}
