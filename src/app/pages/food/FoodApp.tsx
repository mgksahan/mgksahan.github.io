import { useEffect, useMemo, useState } from 'react';
import { Utensils, CloudOff, RefreshCw, ChevronLeft } from 'lucide-react';
import { Link, useInRouterContext } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../../apiService';
import { startSync, syncNow, useFood, useTrackSync } from '../../lib/trackStore';
import { computeTargets, todayKey, weighInsFromFitness, Weigh } from '../../lib/food';
import { card } from './ui';
import { TodayView, DayStepper } from './FoodToday';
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
  // Sync on open, and refresh whenever the app comes back to the front (focus or tab visible): Claude logs food from elsewhere.
  useEffect(() => {
    if (!isAdmin) return;
    const stop = startSync();          // starts with an immediate sync
    const refresh = () => { if (document.visibilityState === 'visible') void syncNow(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { stop(); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [isAdmin]);
  const { entries, goal, burn } = useFood();
  const weights = useWeights();
  const [tab, setTab] = useState<Tab>('today');
  const [day, setDay] = useState(todayKey());
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const openRecipe = (id: string) => { setRecipeId(id); setTab('recipes'); };
  const list = useMemo(() => Object.values(entries), [entries]);
  const targets = useMemo(() => computeTargets(list, weights, goal, todayKey(), burn), [list, weights, goal, burn]);

  const tabs = [['today', 'Today'], ['recipes', 'Recipes'], ['trends', 'Trends'], ['goal', 'Goal']] as const;
  const pick = (k: Tab) => { if (k === 'recipes' && tab === 'recipes') setRecipeId(null); setTab(k); };

  // Phone: header card, tab row, then the tab (one column). Desktop (lg, >= 1024px): one header row with tabs and the date stepper,
  // each tab lays itself out in columns inside a wider container.
  return (
    <div className="w-full max-w-[560px] lg:max-w-[1200px] mx-auto flex flex-col gap-3 lg:gap-5 pb-10 text-zinc-200">
      <div className={`${card} !py-3 flex items-center justify-between gap-2 lg:justify-start lg:gap-6`}>
        <div className="flex items-center gap-3 min-w-0">
          <BackLink />
          <h1 className="font-semibold text-white flex items-center gap-2" style={{ margin: 0, fontSize: 18, lineHeight: 1.25, letterSpacing: 'normal', maxWidth: 'none' }}>
            <Utensils size={18} className="text-cyan-300" aria-hidden />Food
          </h1>
        </div>
        <div className="hidden lg:flex gap-1 rounded-lg bg-white/5 p-1" role="tablist">
          {tabs.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${tab === k ? 'bg-cyan-300 text-black!' : 'text-zinc-400! hover:text-white!'}`}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-4 lg:ml-auto">
          {tab === 'today' && <DayStepper day={day} setDay={setDay} className="hidden lg:flex w-72" />}
          {isAdmin && <SyncPill />}
        </div>
      </div>
      <div className="flex gap-1 border-b border-white/10 lg:hidden" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
            className={`relative flex-1 px-2 py-2.5 text-sm font-semibold -mb-px border-b-2 transition-colors ${tab === k ? 'text-white! border-cyan-300' : 'border-transparent text-zinc-500! hover:text-zinc-300!'}`}>{l}</button>
        ))}
      </div>
      {tab === 'today' && <TodayView day={day} setDay={setDay} entries={list} targets={targets} burn={burn[day]} weights={weights} onOpenRecipe={openRecipe} />}
      {tab === 'recipes' && <RecipesView openId={recipeId} setOpenId={setRecipeId} day={day} />}
      {tab === 'trends' && <TrendsView entries={list} weights={weights} targets={targets} />}
      {tab === 'goal' && <GoalView goal={goal} targets={targets} weights={weights} />}
    </div>
  );
}

// "‹ Apps" back to the /app hub. shell-hide: the native app shell has its own back button and hides this.
// The harness mounts FoodApp without a router, so fall back to a plain link there.
function BackLink() {
  const inRouter = useInRouterContext();
  const cls = 'shell-hide inline-flex items-center gap-0.5 -ml-1 text-[13px] font-medium text-zinc-400! hover:text-white! no-underline';
  const body = <><ChevronLeft size={16} aria-hidden />Apps</>;
  return inRouter
    ? <Link to="/app" className={cls} title="All apps">{body}</Link>
    : <a href="/app" className={cls} title="All apps">{body}</a>;
}

function SyncPill() {
  const s = useTrackSync();
  if (s.error) return <button onClick={() => void syncNow()} className="inline-flex items-center gap-1 text-[11px] text-amber-300!" title={s.error}><CloudOff size={12} />{s.error === 'Offline' ? 'Offline' : 'Retry'}{s.pending ? ` · ${s.pending}` : ''}</button>;
  if (s.syncing || s.pending) return <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><RefreshCw size={11} className="animate-spin" />{s.pending ? 'Saving' : 'Syncing'}</span>;
  return <span className="text-[11px] text-zinc-600">{s.lastSync ? 'Synced' : ''}</span>;
}

export default FoodApp;
