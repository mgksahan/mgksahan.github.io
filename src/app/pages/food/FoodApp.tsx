import { useEffect, useMemo, useState } from 'react';
import { HeartHandshake, Utensils, CloudOff, RefreshCw, ChevronLeft, ChevronRight, HeartPulse } from 'lucide-react';
import { Link, useInRouterContext } from 'react-router';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../../apiService';
import { startSync, syncNow, useFood, useTrackSync } from '../../lib/trackStore';
import { computeTargets, todayKey, weighInsFromFitness, Weigh } from '../../lib/food';
import { ACC, fade } from '../../components/appkit';
import { TodayView, DayStepper } from './FoodToday';
import { GoalView } from './FoodGoal';
import { TrendsView } from './FoodTrends';
import { RecipesView } from './FoodRecipes';
import { FriendDay } from './FriendDay';
import { isNativeShell } from '../../lib/shell';
import { ShoppingLink } from '../../components/shopkit';
import { ThemeLink } from '../../components/ThemeLink';
import { useFriendFoods, useFriends } from '../../lib/friends';
import { ChatGptSetup, FoodFromLink } from './FoodFromLink';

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
function useAccount() {
  try { return useAuth(); } catch { return null; }
}

type Tab = 'today' | 'recipes' | 'trends' | 'goal';

export function FoodApp() {
  const account = useAccount();
  const signedIn = !!account?.user, hasOrganizer = !!account?.can('organizer');
  const onlyApp = account?.sections.length === 1;   // nothing to go back to
  // Sync on open, and refresh whenever the app comes back to the front (focus or tab visible): Claude logs food from elsewhere.
  useEffect(() => {
    if (!signedIn) return;
    const stop = startSync({ hasOrganizer });          // starts with an immediate sync
    const refresh = () => { if (document.visibilityState === 'visible') void syncNow(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { stop(); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [signedIn, hasOrganizer]);
  const inRouter = useInRouterContext();   // the harness has no router
  const { entries, goal, burn } = useFood();
  const weights = useWeights();
  const [tab, setTab] = useState<Tab>('today');
  const [day, setDay] = useState(todayKey());
  const { list: people } = useFriends(signedIn);
  const sharing = people?.friends.filter(f => f.theirs.food) ?? [];
  const [whose, setWhose] = useState<string | null>(null);   // a friend's id, or null for my own
  const friend = sharing.find(f => f.id === whose);          // gone as soon as they stop sharing
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const openRecipe = (id: string) => { setRecipeId(id); setTab('recipes'); };
  const list = useMemo(() => Object.values(entries), [entries]);
  const friendFoods = useFriendFoods(people, list);
  const targets = useMemo(() => computeTargets(list, weights, goal, todayKey(), burn), [list, weights, goal, burn]);

  const tabs = [['today', 'Today'], ['recipes', 'Recipes'], ['trends', 'Trends'], ['goal', 'Goal']] as const;
  const pick = (k: Tab) => { if (k === 'recipes' && tab === 'recipes') setRecipeId(null); setTab(k); };

  // Phone: header, tab row, then the tab (one column). Desktop (lg, >= 1024px): one header row with tabs and the date stepper,
  // each tab lays itself out in columns across a wide container (up to 1760px, like the hub). Same page frame as the /app hub.
  return (
    <div className="w-full max-w-xl lg:max-w-[1760px] mx-auto px-4 lg:px-8 2xl:px-12 py-6 sm:py-10 flex flex-col gap-4 lg:gap-5 text-zinc-200"
      style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex items-end justify-between gap-3 lg:items-center lg:justify-start lg:gap-8">
        <div className="flex flex-col gap-1.5 min-w-0">
          {!onlyApp && <BackLink />}
          <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: fade(ACC.food, 12), color: ACC.food }}><Utensils size={18} aria-hidden /></span>Food
          </h1>
        </div>
        <div className="hidden lg:flex gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist">
          {tabs.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
              className={`rounded-lg px-4 py-1.5 text-[13.5px] font-semibold transition-colors ${tab === k ? 'bg-amber-300/15 text-amber-200! shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--acc-food,#fcd34d)_25%,transparent)]' : 'text-zinc-400! hover:text-white! hover:bg-white/[0.04]'}`}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-2 lg:gap-3 lg:ml-auto">
          {tab === 'today' && <DayStepper day={day} setDay={setDay} className="hidden lg:flex w-72" />}
          {signedIn && !friend && <SyncPill />}
          <ShoppingLink />
          {signedIn && <FriendsLink waiting={people?.requests.length ?? 0} />}
          {signedIn && inRouter && <ThemeLink />}
        </div>
      </header>
      <div className="flex gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1 lg:hidden" role="tablist">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
            className={`flex-1 rounded-lg px-2 py-2 text-[13.5px] font-semibold transition-colors ${tab === k ? 'bg-amber-300/15 text-amber-200! shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--acc-food,#fcd34d)_25%,transparent)]' : 'text-zinc-500! hover:text-zinc-300!'}`}>{l}</button>
        ))}
      </div>
      {tab === 'today' && sharing.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label="Whose food">
          {[{ id: null, name: 'Me' }, ...sharing].map(f => (
            <button key={f.id ?? 'me'} aria-pressed={(friend?.id ?? null) === f.id} onClick={() => setWhose(f.id)}
              className={`shrink-0 max-w-[60%] truncate rounded-full border px-3.5 py-1.5 text-[13px]! font-medium transition-colors ${(friend?.id ?? null) === f.id ? 'border-amber-300/40 bg-amber-300/15 text-amber-200!' : 'border-white/[0.08] text-zinc-400! hover:text-white!'}`}>{f.name}</button>
          ))}
        </div>
      )}
      {tab === 'today' && friend && <FriendDay key={friend.id} friend={friend} day={day} setDay={setDay} />}
      {tab === 'today' && !friend && <TodayView day={day} setDay={setDay} entries={list} friendFoods={friendFoods} targets={targets} burn={burn[day]} weights={weights} onOpenRecipe={openRecipe} />}
      {tab === 'recipes' && <RecipesView openId={recipeId} setOpenId={setRecipeId} day={day} />}
      {tab === 'trends' && <TrendsView entries={list} weights={weights} targets={targets} />}
      {tab === 'goal' && <GoalView goal={goal} targets={targets} weights={weights} />}
      {tab === 'goal' && <ChatGptSetup />}
      {tab === 'goal' && inRouter && !isNativeShell() && (
        <Link to="/app/activity" className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-white! no-underline hover:bg-white/[0.06]">
          <HeartPulse size={17} className="shrink-0 text-zinc-400" aria-hidden />
          <span className="min-w-0"><span className="block text-sm font-semibold">Connect iPhone</span><span className="block text-[12.5px] text-zinc-500">Active calories and weight from Apple Health</span></span>
          <ChevronRight size={16} className="ml-auto shrink-0 text-zinc-600" aria-hidden />
        </Link>
      )}
      {inRouter && <FoodFromLink entries={list} onSaved={d => { setWhose(null); setTab('today'); setDay(d); }} />}
      {tab === 'goal' && account?.user && (
        <div className="flex items-center gap-3 text-[12.5px] text-zinc-500"><span className="truncate">Signed in as {account.user.email}</span>
          <button onClick={account.logout} className="shrink-0 text-[12.5px]! font-semibold text-zinc-300! hover:text-white!">Sign out</button></div>
      )}
    </div>
  );
}

function FriendsLink({ waiting }: { waiting: number }) {
  const inRouter = useInRouterContext();
  if (!inRouter) return null;
  return (
    <Link to="/app/friends" title="Friends" aria-label={waiting ? `Friends, ${waiting} waiting` : 'Friends'} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300! hover:text-white! hover:bg-white/10">
      <HeartHandshake size={16} aria-hidden />
      {waiting > 0 && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-300" />}
    </Link>
  );
}

// "‹ Apps" back to the /app hub. shell-hide: the native app shell has its own back button and hides this.
// The harness mounts FoodApp without a router, so fall back to a plain link there.
function BackLink() {
  const inRouter = useInRouterContext();
  const cls = 'shell-hide inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline';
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
