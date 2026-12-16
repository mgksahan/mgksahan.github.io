import { useEffect, useMemo, useState } from 'react';
import { Utensils, CloudOff, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../../apiService';
import { startSync, syncNow, useFood, useTrackSync } from '../../lib/trackStore';
import { computeTargets, todayKey, weighInsFromFitness, Weigh } from '../../lib/food';
import { card } from './ui';
import { TodayView } from './FoodToday';
import { GoalView } from './FoodGoal';
import { TrendsView } from './FoodTrends';
import { RecipesView } from './FoodRecipes';

// Food app: MyFitnessPal-style calorie tracker. Data lives in the tracker store (kinds "food", "recipe", "foodgoal" and read-only "burn"),
// body weight comes from Renpho via the fitness API. See docs/food-app.md.

const W_KEY = 'food_weights_v1';   // last Renpho weigh-ins, so targets work offline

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

// The harness mounts this without an AuthProvider: treat that as signed out (local only, no sync)
function useIsAdmin() {
  try { return useAuth().isAdmin; } catch { return false; }
}

type Tab = 'today' | 'recipes' | 'trends' | 'goal';

export function FoodApp() {
  const isAdmin = useIsAdmin();
  useEffect(() => { if (isAdmin) return startSync(); }, [isAdmin]);
  const { entries, goal, burn } = useFood();
  const weights = useWeights();
  const [tab, setTab] = useState<Tab>('today');
  const [day, setDay] = useState(todayKey());
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const openRecipe = (id: string) => { setRecipeId(id); setTab('recipes'); };
  const list = useMemo(() => Object.values(entries), [entries]);
  const targets = useMemo(() => computeTargets(list, weights, goal, todayKey(), burn), [list, weights, goal, burn]);

  return (
    <div className="w-full max-w-[560px] mx-auto flex flex-col gap-3 pb-10 text-zinc-200">
      <div className={`${card} !py-3 flex items-center justify-between gap-2`}>
        <h1 className="font-semibold text-white flex items-center gap-2" style={{ margin: 0, fontSize: 18, lineHeight: 1.25, letterSpacing: 'normal', maxWidth: 'none' }}>
          <Utensils size={18} className="text-cyan-300" aria-hidden />Food
        </h1>
        {isAdmin && <SyncPill />}
      </div>
      <div className="flex gap-1 border-b border-white/10" role="tablist">
        {([['today', 'Today'], ['recipes', 'Recipes'], ['trends', 'Trends'], ['goal', 'Goal']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { if (k === 'recipes' && tab === 'recipes') setRecipeId(null); setTab(k); }}
            className={`relative flex-1 px-2 py-2.5 text-sm font-semibold -mb-px border-b-2 transition-colors ${tab === k ? 'text-white! border-cyan-300' : 'border-transparent text-zinc-500! hover:text-zinc-300!'}`}>{l}</button>
        ))}
      </div>
      {tab === 'today' && <TodayView day={day} setDay={setDay} entries={list} targets={targets} burn={burn[day]} onOpenRecipe={openRecipe} />}
      {tab === 'recipes' && <RecipesView openId={recipeId} setOpenId={setRecipeId} day={day} />}
      {tab === 'trends' && <TrendsView entries={list} weights={weights} targets={targets} />}
      {tab === 'goal' && <GoalView goal={goal} targets={targets} weights={weights} />}
    </div>
  );
}

function SyncPill() {
  const s = useTrackSync();
  if (s.error) return <button onClick={() => void syncNow()} className="inline-flex items-center gap-1 text-[11px] text-amber-300!" title={s.error}><CloudOff size={12} />{s.error === 'Offline' ? 'Offline' : 'Retry'}{s.pending ? ` · ${s.pending}` : ''}</button>;
  if (s.syncing || s.pending) return <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><RefreshCw size={11} className="animate-spin" />Saving</span>;
  return <span className="text-[11px] text-zinc-600">{s.lastSync ? 'Synced' : ''}</span>;
}

export default FoodApp;
