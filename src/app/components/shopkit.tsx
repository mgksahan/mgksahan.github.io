import { useMemo, useState } from 'react';
import { Link, useInRouterContext } from 'react-router';
import { Check, ChevronRight, ShoppingBasket } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { useShop, useTrack, type Recipe, type Task } from '../lib/trackStore';
import { TRIP_ID, findItem, openTrip, type ShopItem } from '../lib/shopping.mjs';
import { addToList } from '../lib/shoppingList';
import { addDays, todayKey } from '../lib/food';
import { btnGhost, fmtDay } from '../pages/food/ui';
import { Modal } from '../pages/food/Modal';
import { ACC, Glass, fade, num } from './appkit';

// The shopping list as it shows up in the other apps: a strip on the hub, a link on the trip's task, and "add to list" on a recipe.

export function useCanShop() {
  let can = false;
  try { can = useAuth().can('shopping'); } catch { /* the harness has no account */ }
  return useInRouterContext() && can;
}
// One message at a time, at the top: at the bottom it would cover "Done shopping" and the buttons of a sheet
export const say = (text: string, undo?: () => void) => toast(text, { id: 'shopping', position: 'top-center', action: undo && { label: 'Undo', onClick: undo } });
export const shopBtn = 'rounded-lg bg-orange-300 px-4 py-2 text-sm font-semibold text-[var(--on-accent,#000)]! hover:bg-orange-200 disabled:opacity-40 disabled:cursor-default transition-colors';
export const toBuy = (shop: Record<string, ShopItem>) => Object.values(shop).filter(i => i.need && !i.got).sort((a, b) => b.addedAt - a.addedAt);
export const dayText = (day: string) => (day === todayKey() ? 'today' : day === addDays(todayKey(), 1) ? 'tomorrow' : fmtDay(day));

// Header button in the Food app
export function ShoppingLink() {
  const can = useCanShop();
  const n = toBuy(useShop()).length;
  if (!can) return null;
  return (
    <Link to="/app/shopping" title="Shopping list" aria-label={n ? `Shopping list, ${n} to buy` : 'Shopping list'}
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-300! hover:text-white! hover:bg-white/10">
      <ShoppingBasket size={16} aria-hidden />
      {n > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[17px] rounded-full bg-orange-300 px-1 text-center text-[10.5px] font-bold leading-[17px] text-[var(--on-accent,#000)]" style={num}>{n}</span>}
    </Link>
  );
}

// On a planned trip's task in the Organizer and the hub: opens the list
export function TripLink({ t }: { t: Task }) {
  const can = useCanShop();
  const n = toBuy(useShop()).length;
  if (!can || t.done || !t.id.startsWith(TRIP_ID)) return null;
  return <Link to="/app/shopping" className="inline-flex items-center gap-1 text-[11.5px] text-orange-300! hover:text-orange-200! no-underline" style={num}><ShoppingBasket size={12} aria-hidden />{n ? `${n} to buy` : 'Open list'}</Link>;
}

// One row on the hub: how many, the first few, and when the trip is
export function ShoppingStrip() {
  const open = toBuy(useShop());
  const { tasks } = useTrack();
  const trip = openTrip(Object.values(tasks));
  return (
    <Link to="/app/shopping" className="no-underline block min-w-0">
      <Glass glow={ACC.shop} className="px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ background: fade(ACC.shop, 12), color: ACC.shop }}><ShoppingBasket size={17} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-white truncate">Shopping{trip?.due && <span className="text-[12px] font-normal text-zinc-400"> · {dayText(trip.due)}</span>}</div>
            <div className="text-[12px] text-zinc-400 truncate">{open.length ? open.map(i => i.name).join(', ') : 'Nothing on the list'}</div>
          </div>
          {open.length > 0 && <span className="text-[22px] font-semibold leading-none" style={{ ...num, color: ACC.shop }}>{open.length}</span>}
          <ChevronRight size={16} className="shrink-0 text-zinc-600" aria-hidden />
        </div>
      </Glass>
    </Link>
  );
}

// Things most kitchens have: listed, but not ticked for you
const STAPLE = /\b(salt|pepper|oil|water|sugar|flour|cornstarch|spices?|seasoning|powder|cumin|paprika|turmeric|cinnamon|oregano|flakes|soy sauce|vinegar)\b/i;

/** Choose which of a recipe's ingredients to buy. */
export function RecipeToList({ r, onClose }: { r: Recipe; onClose: () => void }) {
  const shop = useShop();
  const products = useMemo(() => Object.values(shop), [shop]);
  const rows = r.ingredients.filter(i => i.name.trim());
  const [on, setOn] = useState(() => rows.map(i => !STAPLE.test(i.name.replace(/bell pepper/i, ''))));
  const count = on.filter(Boolean).length;
  const save = () => {
    const done = addToList(rows.filter((_, n) => on[n]).map(i => ({ name: i.name, qty: i.qty, from: r.name })));
    say(`${count} ingredient${count === 1 ? '' : 's'} on the shopping list`, done.undo);
    onClose();
  };
  return (
    <Modal title={`Shop for ${r.name}`} onClose={onClose}>
      <div className="px-4 pb-4 pt-1 flex flex-col gap-3">
        <div className="text-[12.5px] text-zinc-500">Amounts are for the whole batch{r.servings ? ` (${r.servings} serving${r.servings === 1 ? '' : 's'})` : ''}. Untick what you have at home.</div>
        <div className="flex flex-col">
          {rows.map((i, n) => {
            const known = findItem(products, i.name), last = known?.bought?.at(-1);
            const hint = known?.need ? 'on the list' : last ? `bought ${fmtDay(last)}` : '';
            return (
              <button key={n} type="button" role="checkbox" aria-checked={on[n]} onClick={() => setOn(v => v.map((x, k) => (k === n ? !x : x)))}
                className="flex items-center gap-3 border-b border-white/[0.05] last:border-b-0 py-2.5 text-left">
                <Tick on={on[n]} />
                <span className="min-w-0 flex-1"><span className={`block text-[14.5px] ${on[n] ? 'text-zinc-100' : 'text-zinc-500'}`}>{i.name}</span>{(i.qty || hint) && <span className="block text-[12px] text-zinc-500">{[i.qty, hint].filter(Boolean).join(' · ')}</span>}</span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${shopBtn} flex-1`} disabled={!count} onClick={save}>{count ? `Add ${count} to the list` : 'Add to the list'}</button>
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

export const Tick = ({ on }: { on: boolean }) => (
  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-[1.5px] transition-colors ${on ? 'border-orange-300 bg-orange-300 text-[var(--on-accent,#000)]' : 'border-zinc-500'}`}>{on && <Check size={15} strokeWidth={3} aria-hidden />}</span>
);
