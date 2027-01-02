import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CalendarPlus, ChefHat, ChevronLeft, CloudOff, MoreHorizontal, Plus, RefreshCw, ShoppingBasket, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { removeShop, removeTask, saveShop, startSync, syncNow, useRecipes, useShop, useTrack, useTrackSync, type Recipe } from '../lib/trackStore';
import { AISLES, findItem, itemKey, openTrip, parseList, suggestions, tidy, type ShopItem } from '../lib/shopping.mjs';
import { addToList, finishShopping, planTrip, takeOff, tick } from '../lib/shoppingList';
import { addDays, latestRecipes, todayKey } from '../lib/food';
import { isNativeShell } from '../lib/shell';
import { ACC, Empty, Glass, Label, fade, num } from '../components/appkit';
import { RecipeToList, Tick, dayText, say, shopBtn } from '../components/shopkit';
import { ThemeLink } from '../components/ThemeLink';
import { btnGhost, field } from './food/ui';
import { Modal } from './food/Modal';

// /app/shopping: one list that is reused, made for a phone in a shop. Works offline like the other apps (trackStore).
// Products stay after they are bought, which is where the suggestions come from. See docs/shopping-app.md.

const STORE_KEY = 'shopping_store';   // the store picked last on this device
const input = field.replace('focus:border-amber-300/60', 'focus:border-orange-300/60');
const chip = (on: boolean) => `shrink-0 rounded-full border px-3.5 py-1.5 text-[13px]! font-medium transition-colors ${on ? 'border-orange-300/40 bg-orange-300/15 text-orange-200!' : 'border-white/[0.08] text-zinc-400! hover:text-white!'}`;

export function ShoppingPage() {
  const { user, can, sections, logout } = useAuth();
  const signedIn = !!user, hasOrganizer = can('organizer');
  useEffect(() => { if (signedIn) return startSync({ hasOrganizer }); }, [signedIn, hasOrganizer]);

  const shop = useShop();
  const products = useMemo(() => Object.values(shop), [shop]);
  const stores = useMemo(() => [...new Set(products.map(i => i.store).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b)), [products]);
  const [picked, setPicked] = useState(() => { try { return localStorage.getItem(STORE_KEY) || ''; } catch { return ''; } });
  const store = stores.includes(picked) ? picked : '';
  const pickStore = (s: string) => { setPicked(s); try { localStorage.setItem(STORE_KEY, s); } catch { /* storage blocked */ } };

  const here = (i: ShopItem) => !store || !i.store || i.store === store;   // no store set: it can be bought anywhere
  const open = products.filter(i => i.need && !i.got && here(i));
  const cart = products.filter(i => i.need && i.got).sort((a, b) => (b.got ?? 0) - (a.got ?? 0));
  const elsewhere = products.filter(i => i.need && !i.got && !here(i)).length;
  const groups = AISLES.map(a => ({ ...a, items: open.filter(i => (AISLES.some(x => x.id === i.aisle) ? i.aisle : 'other') === a.id).sort((x, y) => x.name.localeCompare(y.name)) })).filter(g => g.items.length);
  const again = suggestions(products, todayKey()).filter(s => here(s.item));
  const due = again.filter(s => s.due), rest = again.filter(s => !s.due).slice(0, 12);

  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [recipe, setRecipe] = useState<Recipe | null>(null);

  const add = (item: ShopItem) => { const done = addToList([{ name: item.name }]); say(`${item.name} is on the list`, done.undo); };
  const finish = () => {
    const done = finishShopping(hasOrganizer);
    say(`${done.count} bought${done.trip ? `, and "${done.trip.title}" is ticked off` : ''}`, done.undo);
  };

  const shell = isNativeShell();   // the Android app opens this from its Food tab, so that is the way back
  const back = shell && can('food') ? { to: '/app/food', name: 'Food' } : !shell && sections.length > 1 ? { to: '/app', name: 'Apps' } : null;

  return (
    <div className="w-full max-w-xl lg:max-w-5xl mx-auto px-4 lg:px-8 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5 min-w-0">
          {back && <Link to={back.to} className="inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline"><ChevronLeft size={16} aria-hidden />{back.name}</Link>}
          <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: fade(ACC.shop, 12), color: ACC.shop }}><ShoppingBasket size={18} aria-hidden /></span>Shopping
          </h1>
        </div>
        <div className="flex items-center gap-2"><SyncPill /><ThemeLink /></div>
      </header>

      <AddBar products={products} store={store} />

      <div className="flex flex-wrap gap-2">
        {can('food') && <button className={`${btnGhost} inline-flex items-center gap-1.5`} onClick={() => setPicking(true)}><ChefHat size={14} aria-hidden />From a recipe</button>}
        {hasOrganizer && <Trip store={store} />}
      </div>

      {stores.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto" role="group" aria-label="Store">
          {['', ...stores].map(s => <button key={s || 'all'} aria-pressed={store === s} onClick={() => pickStore(s)} className={chip(store === s)}>{s || 'All stores'}</button>)}
        </div>
      )}

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {groups.length === 0 && <Empty icon={<ShoppingBasket size={15} />}>{cart.length ? 'Everything is in the cart.' : elsewhere ? `Nothing to buy at ${store}.` : 'Nothing to buy. Type above, pick a recipe, or ask Claude to add things.'}</Empty>}
          {groups.length > 0 && (
            <Glass glow={ACC.shop} className="px-4 py-1">
              {groups.map(g => (
                <div key={g.id} className="py-2.5">
                  <Label>{g.name}</Label>
                  <ul className="m-0 p-0 list-none">{g.items.map(i => <Row key={i.id} item={i} onEdit={() => setEditing(i.id)} />)}</ul>
                </div>
              ))}
            </Glass>
          )}
          {elsewhere > 0 && <button onClick={() => pickStore('')} className="self-start text-[12.5px]! text-zinc-500! hover:text-zinc-300!">{elsewhere} more at other stores</button>}

          {cart.length > 0 && (
            <Glass className="px-4 py-3">
              <Label>In the cart · {cart.length}</Label>
              <ul className="m-0 p-0 list-none">{cart.map(i => <Row key={i.id} item={i} onEdit={() => setEditing(i.id)} />)}</ul>
            </Glass>
          )}
          {cart.length > 0 && (
            // Phone: always on screen. Fixed, not sticky: the site's body has overflow-x hidden, which stops sticky from working.
            <div className="fixed inset-x-0 bottom-0 z-10 px-4 pt-3 lg:static lg:p-0" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              <button onClick={finish} className={`${shopBtn} block w-full max-w-[544px] mx-auto lg:max-w-none !py-3.5 !text-[15px] shadow-[0_10px_30px_-8px_var(--shade,rgba(0,0,0,0.8))]`}>Done shopping{open.length + elsewhere ? ` · ${open.length + elsewhere} stay${open.length + elsewhere === 1 ? 's' : ''} on the list` : ''}</button>
            </div>
          )}
        </div>

        {again.length > 0 && (
          <div className="flex flex-col gap-4 min-w-0">
            {due.length > 0 && <Again title="Probably due again" items={due} onAdd={add} />}
            {rest.length > 0 && <Again title="Bought before" items={rest} onAdd={add} />}
          </div>
        )}
      </div>

      {cart.length > 0 && <div aria-hidden className="h-16 shrink-0 lg:hidden" />}{/* room for the button over the end of the page */}

      {editing && shop[editing] && <EditItem key={editing} item={shop[editing]} products={products} stores={stores} onClose={() => setEditing(null)} />}
      {picking && <PickRecipe onClose={() => setPicking(false)} onPick={r => { setPicking(false); setRecipe(r); }} />}
      {recipe && <RecipeToList r={recipe} onClose={() => setRecipe(null)} />}
      {sections.length === 1 && user && <div className="text-center text-[12.5px] text-zinc-500">Signed in as {user.email} · <button onClick={logout} className="text-[12.5px]! font-semibold text-zinc-300! hover:text-white!">Sign out</button></div>}
    </div>
  );
}

// "milk, 2 avocados, 500 g ground beef": several at once, pasted lists too. Known products show up while typing.
function AddBar({ products, store }: { products: ShopItem[]; store: string }) {
  const [text, setText] = useState('');
  const put = (value: string) => {
    const specs = parseList(value);
    if (!specs.length) return;
    // A product bought in another store before is wanted from this one now, when a store is picked
    const done = addToList(specs.map(s => (store ? { ...s, store } : s)));
    setText('');
    if (specs.length > 1) say(`${done.names.length} on the list`, done.undo);
    else if (!done.added) say(`${done.names[0]} was already on the list`);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); put(text); };
  // A one-line field turns line breaks into spaces, which would make one long product of a pasted list
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const t = e.clipboardData.getData('text');
    if (!/\n/.test(t.trim())) return;
    e.preventDefault();
    put(`${text}\n${t}`);
  };
  const last = parseList(text).at(-1);
  const typed = last ? itemKey(last.name) : '';
  const hits = typed.length < 2 ? [] : products.filter(i => !i.need && itemKey(i.name) !== typed && itemKey(i.name).split(' ').some(w => w.startsWith(typed))).slice(0, 5);
  const pick = (i: ShopItem) => put([...text.split(/,(?!\d)/).slice(0, -1), `${last?.qty ? `${last.qty} ` : ''}${i.name}`].join(','));
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input className={`${input} !py-3`} value={text} onChange={e => setText(e.target.value)} onPaste={paste} placeholder={store ? `Add for ${store}: milk, 2 avocados…` : 'Add milk, 2 avocados…'} aria-label="Add to the list" enterKeyHint="done" autoComplete="off" />
        <button type="submit" disabled={!text.trim()} className={`${shopBtn} shrink-0`} aria-label="Add"><Plus size={18} /></button>
      </div>
      {hits.length > 0 && <div className="flex flex-wrap gap-1.5">{hits.map(i => <button key={i.id} type="button" onClick={() => pick(i)} className={chip(false)}>{i.name}</button>)}</div>}
    </form>
  );
}

// The whole row ticks it: easy to hit with one thumb. The dots open the details.
function Row({ item: i, onEdit }: { item: ShopItem; onEdit: () => void }) {
  const info = [i.store, i.note, i.from && `for ${i.from}`].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center border-b border-white/[0.05] last:border-b-0">
      <button type="button" role="checkbox" aria-checked={!!i.got} onClick={() => tick(i)} className="flex min-h-[50px] flex-1 min-w-0 items-center gap-3 py-2 text-left">
        <Tick on={!!i.got} />
        <span className="min-w-0 flex-1">
          <span className={`block text-[15.5px] leading-snug break-words ${i.got ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>{i.name}</span>
          {info && <span className="block text-[12px] text-zinc-500 truncate">{info}</span>}
        </span>
        {i.qty && <span className={`max-w-[40%] text-right text-[13.5px] ${i.got ? 'text-zinc-600' : 'text-zinc-300'}`} style={num}>{i.qty}</span>}
      </button>
      <button type="button" onClick={onEdit} aria-label={`Change ${i.name}`} className="-mr-2 ml-1 grid h-11 w-10 shrink-0 place-items-center text-zinc-600! hover:text-white!"><MoreHorizontal size={17} aria-hidden /></button>
    </li>
  );
}

function Again({ title, items, onAdd }: { title: string; items: ReturnType<typeof suggestions>; onAdd: (i: ShopItem) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{title}</Label>
      <div className="flex flex-wrap gap-1.5">
        {items.map(({ item, every, ago, due }) => (
          <button key={item.id} onClick={() => onAdd(item)} title={every ? `Usually every ${every} days, last ${ago} days ago` : undefined} className={`${chip(due)} inline-flex items-center gap-1`}>
            <Plus size={13} aria-hidden />{item.name}{due && <span className="opacity-60" style={num}>{ago}d</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// The trip is one normal task, so it sits on the Board and the calendar; "Done shopping" ticks it off
function Trip({ store }: { store: string }) {
  const { tasks } = useTrack();
  const trip = openTrip(Object.values(tasks));
  const [choosing, setChoosing] = useState(false);
  const plan = (day: string) => { planTrip(day, store || undefined); setChoosing(false); say(`Shopping ${dayText(day)} is in your Organizer`); };
  if (!choosing) {
    return <button className={`${btnGhost} inline-flex items-center gap-1.5`} onClick={() => setChoosing(true)}><CalendarPlus size={14} aria-hidden />{trip ? `Trip ${trip.due ? dayText(trip.due) : 'planned'}` : 'Plan the trip'}</button>;
  }
  return (
    <div className="flex basis-full flex-wrap items-center gap-1.5">
      <button className={chip(trip?.due === todayKey())} onClick={() => plan(todayKey())}>Today</button>
      <button className={chip(trip?.due === addDays(todayKey(), 1))} onClick={() => plan(addDays(todayKey(), 1))}>Tomorrow</button>
      <input type="date" aria-label="Another day" min={todayKey()} className={`${input} !w-auto !py-1.5`} onChange={e => e.target.value && plan(e.target.value)} />
      {trip && <button className={chip(false)} onClick={() => { removeTask(trip.id); setChoosing(false); }}>No trip</button>}
      <button className="p-1.5 text-zinc-500! hover:text-white!" aria-label="Close" onClick={() => setChoosing(false)}><X size={15} /></button>
    </div>
  );
}

function EditItem({ item, products, stores, onClose }: { item: ShopItem; products: ShopItem[]; stores: string[]; onClose: () => void }) {
  const [f, setF] = useState({ name: item.name, qty: item.qty ?? '', store: item.store ?? '', note: item.note ?? '', aisle: item.aisle });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  const twin = findItem(products.filter(p => p.id !== item.id), f.name);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() || twin) return;
    saveShop(tidy({ ...item, name: f.name.trim().slice(0, 80), qty: f.qty.trim().slice(0, 40), store: f.store.trim().slice(0, 40), note: f.note.trim().slice(0, 200), aisle: f.aisle }));
    onClose();
  };
  return (
    <Modal title={item.name} onClose={onClose}>
      <form onSubmit={save} className="px-4 pb-4 pt-1 flex flex-col gap-3">
        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
          <label className="flex flex-col gap-1"><Label>Name</Label><input className={input} value={f.name} onChange={set('name')} /></label>
          <label className="flex flex-col gap-1"><Label>Amount</Label><input className={input} value={f.qty} onChange={set('qty')} placeholder="2, 500 g" /></label>
        </div>
        {twin && <div className="text-[12.5px] text-rose-300">{twin.name} is already one of your products.</div>}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1"><Label>Store</Label><input className={input} value={f.store} onChange={set('store')} placeholder="Any" /></label>
          <label className="flex flex-col gap-1"><Label>Aisle</Label><select className={input} value={f.aisle} onChange={set('aisle')}>{AISLES.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        </div>
        {stores.length > 0 && <div className="flex flex-wrap gap-1.5">{stores.map(s => <button key={s} type="button" onClick={() => setF(v => ({ ...v, store: v.store === s ? '' : s }))} className={chip(f.store === s)}>{s}</button>)}</div>}
        <label className="flex flex-col gap-1"><Label>Note</Label><input className={input} value={f.note} onChange={set('note')} placeholder="Brand, size…" /></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={!f.name.trim() || !!twin} className={`${shopBtn} flex-1`}>Save</button>
          <button type="button" className={btnGhost} onClick={() => { takeOff(item); say(`${item.name} is off the list`, () => saveShop(item)); onClose(); }}>Take off</button>
          <button type="button" className={`${btnGhost} hover:text-rose-300!`} title="Also forgets when you bought it" onClick={() => { removeShop(item.id); say(`${item.name} deleted`, () => saveShop(item)); onClose(); }}>Delete</button>
        </div>
      </form>
    </Modal>
  );
}

function PickRecipe({ onClose, onPick }: { onClose: () => void; onPick: (r: Recipe) => void }) {
  const all = useRecipes();
  const list = useMemo(() => latestRecipes(all), [all]);
  return (
    <Modal title="Shop for a recipe" onClose={onClose}>
      <div className="px-4 pb-4 pt-1 flex flex-col">
        {list.length === 0 && <Empty icon={<ChefHat size={15} />}>No recipes yet. Save one in Food, or send Claude a recipe.</Empty>}
        {list.map(r => (
          <button key={r.id} onClick={() => onPick(r)} className="flex flex-col border-b border-white/[0.05] last:border-b-0 py-2.5 text-left hover:bg-white/[0.04]">
            <span className="text-[14.5px] text-zinc-100">{r.name}</span>
            <span className="text-[12px] text-zinc-500 truncate max-w-full">{r.ingredients.map(i => i.name).join(', ')}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function SyncPill() {
  const s = useTrackSync();
  if (s.error) return <button onClick={() => void syncNow()} className="inline-flex items-center gap-1 text-[11px] text-orange-300!" title={s.error}><CloudOff size={12} />{s.error === 'Offline' ? 'Offline' : 'Retry'}{s.pending ? ` · ${s.pending}` : ''}</button>;
  if (s.syncing || s.pending) return <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><RefreshCw size={11} className="animate-spin" />{s.pending ? 'Saving' : 'Syncing'}</span>;
  return <span className="text-[11px] text-zinc-600">{s.lastSync ? 'Synced' : ''}</span>;
}
