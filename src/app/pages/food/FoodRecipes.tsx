import { useMemo, useState } from 'react';
import { ChevronLeft, Plus, Trash2, Search, Archive, ArchiveRestore, Pencil, ShoppingBasket, Utensils } from 'lucide-react';
import { Meal, Portion, Recipe, RecipeIngredient, archiveRecipe, saveRecipe, saveRecipeVersion, uid, useRecipes } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, Totals, familyOf, latestRecipes, portionEntry, portionFraction, recipeTotals, todayKey, versionsOf } from '../../lib/food';
import { card, field, btnPrimary, btnGhost, label, tag, fmtN, fmtDay, h2Style, useIsDesktop } from './ui';
import { Card } from './Card';
import { useFoodLog } from './foodLog';
import { RecipeToList, useCanShop } from '../../components/shopkit';
import { ACC, Empty, num as tnum } from '../../components/appkit';

// Recipes tab: batch recipes made of ingredients; log a portion of one as a normal food entry (a snapshot with recipeId).
// Editing saves a new version by default; Claude (MCP) also writes versions. See docs/food-app.md.

const r1 = (n: number) => Math.round(n * 10) / 10;
const backBtn = 'rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-zinc-400! hover:text-white! hover:bg-white/[0.06] transition-colors';
// Macro cells use the hub's macro accents
const MC: Record<string, string> = { kcal: ACC.food, P: ACC.protein, C: ACC.carbs, F: ACC.fat };
const scale = (t: Totals, f: number): Totals => ({ kcal: t.kcal * f, protein: t.protein * f, carbs: t.carbs * f, fat: t.fat * f, fibre: t.fibre * f });

interface Props { openId: string | null; setOpenId: (id: string | null) => void; day: string }

export function RecipesView({ openId, setOpenId, day }: Props) {
  const all = useRecipes();
  const [editing, setEditing] = useState<{ mode: 'new' | 'version' | 'fix'; from?: Recipe } | null>(null);
  const open = openId ? all[openId] : undefined;
  const desk = useIsDesktop();

  const pane = editing
    ? <RecipeEditor init={editing.from} mode={editing.mode}
        onDone={id => { setEditing(null); if (id) setOpenId(id); }} />
    : open
    ? <RecipeDetail r={open} all={all} day={day} setOpenId={setOpenId}
        onEdit={mode => setEditing({ mode, from: open })} />
    : null;
  const list = <RecipeList all={all} selectedFamily={open ? familyOf(open) : null} onOpen={id => { setEditing(null); setOpenId(id); }} onNew={() => setEditing({ mode: 'new' })} />;
  // Phone: list, or the open recipe / editor full width. Desktop: list on the left, detail / editor on the right.
  if (!desk) return pane ?? list;
  return (
    <div className="grid grid-cols-[380px_minmax(0,1fr)] 2xl:grid-cols-[440px_minmax(0,1fr)] gap-5 items-start">
      <div className="sticky top-4">{list}</div>
      {pane ?? <div className="rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center text-[13px] text-zinc-500">Pick a recipe to see its totals, ingredients and versions</div>}
    </div>
  );
}

function perLine(r: Recipe) {
  const t = recipeTotals(r);
  if (r.servings) return `${fmtN(t.kcal / r.servings)} kcal · ${fmtN(t.protein / r.servings)}g P per serving`;
  return `${fmtN(t.kcal)} kcal · ${fmtN(t.protein)}g P per batch`;
}

function RecipeList({ all, selectedFamily, onOpen, onNew }: { all: Record<string, Recipe>; selectedFamily: string | null; onOpen: (id: string) => void; onNew: () => void }) {
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const heads = useMemo(() => latestRecipes(all, true), [all]);
  const ql = q.trim().toLowerCase();
  const match = (r: Recipe) => !ql || r.name.toLowerCase().includes(ql) || r.ingredients.some(i => i.name.toLowerCase().includes(ql));
  const live = heads.filter(r => !r.archived && match(r));
  const archived = heads.filter(r => r.archived && match(r));
  const row = (r: Recipe) => (
    <button key={r.id} onClick={() => onOpen(r.id)} aria-current={familyOf(r) === selectedFamily || undefined}
      className={`w-full text-left flex items-center gap-3 px-4 py-2.5 border-b border-white/[0.05] last:border-b-0 hover:bg-white/[0.04] transition-colors ${familyOf(r) === selectedFamily ? 'bg-amber-300/[0.07] shadow-[inset_2px_0_0_var(--acc-food,#fcd34d)]' : ''}`}>
      <div className="flex-1 min-w-0">
        <div className="text-sm text-zinc-100 truncate">{r.name || 'Untitled'}</div>
        <div className="text-[12px] text-zinc-500 truncate" style={tnum}>{fmtDay(r.date)} · {perLine(r)}</div>
      </div>
    </button>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative flex-1"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input className={`${field} !pl-8`} placeholder="Search recipes" value={q} onChange={e => setQ(e.target.value)} aria-label="Search recipes" /></div>
        <button onClick={onNew} className={`${btnPrimary} !px-3 inline-flex items-center gap-1`}><Plus size={14} />New</button>
      </div>
      {live.length > 0
        ? <Card glow={ACC.food} className="overflow-hidden">{live.map(row)}</Card>
        : <Empty icon={<Utensils size={15} />}>{ql ? 'No recipe matches' : 'No recipes yet. Tap New, or send Claude a recipe.'}</Empty>}
      {archived.length > 0 && (
        <>
          <button onClick={() => setShowArchived(s => !s)} className="self-start text-[12px] text-zinc-500! hover:text-zinc-300!">{showArchived ? 'Hide' : 'Show'} archived ({archived.length})</button>
          {showArchived && <Card className="overflow-hidden opacity-70">{archived.map(row)}</Card>}
        </>
      )}
    </div>
  );
}

function MacroCells({ t, title }: { t: Totals; title: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className={label}>{title}</div>
      <div className="grid grid-cols-5 gap-1.5 text-center" style={tnum}>
        {([['kcal', fmtN(t.kcal)], ['P', r1(t.protein)], ['C', r1(t.carbs)], ['F', r1(t.fat)], ['Fibre', r1(t.fibre)]] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white/[0.04] px-1 py-2"><div className="text-[15px] font-semibold leading-tight" style={{ color: MC[k] ?? 'var(--color-white,#fff)' }}>{v}</div><div className="text-[10px] uppercase tracking-wider text-zinc-500 mt-0.5">{k}</div></div>
        ))}
      </div>
    </div>
  );
}

function RecipeDetail({ r, all, day, setOpenId, onEdit }: { r: Recipe; all: Record<string, Recipe>; day: string; setOpenId: (id: string | null) => void; onEdit: (mode: 'version' | 'fix') => void }) {
  const [shopping, setShopping] = useState(false);
  const canShop = useCanShop();
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState<string | null>(null);
  const versions = versionsOf(all, familyOf(r));
  const head = latestRecipes(Object.fromEntries(versions.map(v => [v.id, v])), true)[0];
  const isOld = head && head.id !== r.id;
  const t = recipeTotals(r);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button className={`${backBtn} lg:hidden`} onClick={() => setOpenId(null)} aria-label="Back to recipes"><ChevronLeft size={16} /></button>
        <h2 className="flex-1 min-w-0 truncate font-semibold text-white" style={{ ...h2Style, fontSize: 20, letterSpacing: '-0.01em' }}>{r.name || 'Untitled'}</h2>
        {r.archived && <span className={`${tag} bg-white/10 text-zinc-400`}>archived</span>}
      </div>
      {isOld && (
        <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-[12px] text-amber-200 flex items-center gap-2">
          <span className="flex-1">Older version from {fmtDay(r.date)}.</span>
          <button className="text-amber-300! hover:text-amber-100! font-semibold" onClick={() => setOpenId(head.id)}>View latest</button>
        </div>
      )}
      <Card glow={ACC.food} className="p-4 lg:p-5 flex flex-col gap-3 lg:grid lg:grid-cols-3 lg:gap-4">
        <div className="text-[12px] text-zinc-400 lg:col-span-3" style={tnum}>
          {[fmtDay(r.date), r.servings ? `${r.servings} serving${r.servings === 1 ? '' : 's'}` : '', r.cookedWeightG ? `${fmtN(r.cookedWeightG)} g cooked` : ''].filter(Boolean).join(' · ')}
        </div>
        {r.note && <div className="text-[13px] text-zinc-300 whitespace-pre-wrap lg:col-span-3">{r.note}</div>}
        <MacroCells t={t} title="Whole batch" />
        {!!r.servings && <MacroCells t={scale(t, 1 / r.servings)} title="Per serving" />}
        {!!r.cookedWeightG && <MacroCells t={scale(t, 100 / r.cookedWeightG)} title="Per 100 g" />}
      </Card>

      {logged && <div className="rounded-xl border border-mint-300/30 bg-mint-300/10 px-3 py-2 text-[12px] text-mint-200">Logged {logged}.</div>}
      {logging
        ? <LogPortion r={r} date={day} onDone={msg => { setLogging(false); setLogged(msg); }} />
        : <button className={`${btnPrimary} lg:self-start lg:px-6`} onClick={() => { setLogging(true); setLogged(null); }}>Log a portion</button>}

      <Card className="overflow-hidden">
        <div className="px-4 lg:px-5 py-3 border-b border-white/[0.05] text-sm font-semibold text-white">Ingredients</div>
        <table className="w-full text-[12.5px]" style={tnum}>
          <thead><tr className="text-zinc-500 text-[10.5px] uppercase tracking-[0.08em]"><th className="text-left font-medium px-4 lg:px-5 py-2">Item</th><th className="text-right font-medium px-1 lg:w-24">kcal</th><th className="text-right font-medium px-1 lg:w-20">P</th><th className="text-right font-medium px-1 lg:w-20">C</th><th className="text-right font-medium pl-1 pr-4 lg:pr-5 lg:w-24">F</th></tr></thead>
          <tbody>
            {r.ingredients.map((i, n) => (
              <tr key={n} className="border-t border-white/[0.05] text-zinc-400">
                <td className="px-4 lg:px-5 py-2"><div className="text-zinc-100">{i.name}{i.source === 'estimate' && <span className="ml-1.5 rounded px-1 text-[9px] font-semibold uppercase bg-white/[0.07] text-zinc-400">est.</span>}</div>{i.qty && <div className="text-zinc-500">{i.qty}</div>}</td>
                <td className="text-right px-1 text-zinc-100">{fmtN(i.kcal)}</td><td className="text-right px-1">{r1(i.protein)}</td><td className="text-right px-1">{r1(i.carbs)}</td><td className="text-right pl-1 pr-4 lg:pr-5">{r1(i.fat)}</td>
              </tr>
            ))}
            <tr className="border-t border-white/10 font-semibold text-white bg-white/[0.02]"><td className="px-4 lg:px-5 py-2">Total</td><td className="text-right px-1 text-amber-200">{fmtN(t.kcal)}</td><td className="text-right px-1">{r1(t.protein)}</td><td className="text-right px-1">{r1(t.carbs)}</td><td className="text-right pl-1 pr-4 lg:pr-5">{r1(t.fat)}</td></tr>
          </tbody>
        </table>
      </Card>

      {versions.length > 1 && (
        <div className={`${card} flex flex-col gap-2`}>
          <div className={label}>Versions</div>
          <div className="flex flex-wrap gap-1.5">
            {versions.map((v, i) => (
              <button key={v.id} onClick={() => setOpenId(v.id)}
                style={tnum} className={`rounded-full border px-2.5 py-1 text-[12px] transition-colors ${v.id === r.id ? 'border-amber-300/60 bg-amber-300/10 text-amber-200!' : 'border-white/[0.08] text-zinc-400! hover:text-white!'}`}>
                v{versions.length - i} · {fmtDay(v.date)} · {fmtN(recipeTotals(v).kcal)} kcal{v.id === head?.id ? ' · latest' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {shopping && <RecipeToList r={r} onClose={() => setShopping(false)} />}
      <div className="flex flex-wrap gap-2">
        {canShop && <button className={`${btnGhost} inline-flex items-center gap-1`} onClick={() => setShopping(true)}><ShoppingBasket size={13} />Add to shopping list</button>}
        <button className={`${btnGhost} inline-flex items-center gap-1`} onClick={() => onEdit('version')}><Pencil size={13} />Edit</button>
        <button className={btnGhost} onClick={() => onEdit('fix')} title="Change this version in place, e.g. a typo">Fix typo in this version</button>
        <button className={`${btnGhost} inline-flex items-center gap-1 ml-auto`} onClick={() => { archiveRecipe(familyOf(r), !r.archived); if (!r.archived) setOpenId(null); }}>
          {r.archived ? <><ArchiveRestore size={13} />Restore</> : <><Archive size={13} />Archive</>}
        </button>
      </div>
    </div>
  );
}

// --- log a portion ---
type Mode = 'servings' | 'grams' | 'fraction';
const QUICK: [string, number][] = [['1/4', 1 / 4], ['1/3', 1 / 3], ['1/2', 1 / 2], ['All', 1]];
export const defaultMeal = (): Meal => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : 'dinner'; };

export function LogPortion({ r, date, meal, onDone }: { r: Recipe; date: string; meal?: Meal; onDone: (msg: string | null) => void }) {
  const log = useFoodLog();
  const [m, setM] = useState<Meal>(meal ?? defaultMeal());
  const [d, setD] = useState(date);
  const [mode, setMode] = useState<Mode>(r.servings ? 'servings' : 'fraction');
  const [val, setVal] = useState<string>(r.servings ? '1' : '');
  const [frac, setFrac] = useState<number | null>(r.servings ? null : 1 / 4);
  const n = Number(val);
  const portion: Portion | null = mode === 'fraction' ? (frac ? { fraction: frac } : n > 0 ? { fraction: n / 100 } : null)
    : n > 0 ? (mode === 'servings' ? { servings: n } : { grams: n }) : null;
  const f = portion ? portionFraction(r, portion) : null;
  const preview = portion && f ? portionEntry(r, portion) : null;
  const modes: [Mode, string, boolean][] = [['servings', 'Servings', !!r.servings], ['grams', 'Grams', !!r.cookedWeightG], ['fraction', 'Fraction', true]];
  const save = () => {
    if (!preview) return;
    log.save({ id: uid(), date: d, meal: m, ...preview });
    onDone(`${preview.qty} to ${MEAL_LABEL[m]}${d === todayKey() ? '' : ` on ${fmtDay(d)}`}`);
  };
  return (
    <form onSubmit={e => { e.preventDefault(); save(); }} className={`${card} flex flex-col gap-2.5`}>
      <div className="text-sm font-semibold text-white">Log a portion of {r.name}</div>
      <div className="grid grid-cols-2 gap-2">
        <select className={field} value={m} onChange={e => setM(e.target.value as Meal)} aria-label="Meal">{MEALS.map(x => <option key={x} value={x}>{MEAL_LABEL[x]}</option>)}</select>
        <input className={field} type="date" value={d} onChange={e => e.target.value && setD(e.target.value)} aria-label="Date" />
      </div>
      <div className="flex gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] p-1" role="radiogroup" aria-label="Portion by">
        {modes.map(([k, l, ok]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} disabled={!ok} title={ok ? undefined : k === 'grams' ? 'Set the cooked batch weight first' : 'Set servings first'}
            onClick={() => { setMode(k); setVal(k === 'servings' ? '1' : ''); setFrac(k === 'fraction' ? 1 / 4 : null); }}
            className={`flex-1 rounded-md px-2 py-1.5 text-[13px] disabled:opacity-30 transition-colors ${mode === k ? 'bg-amber-300/15 text-amber-200! font-semibold shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--acc-food,#fcd34d)_25%,transparent)]' : 'text-zinc-400! hover:text-white!'}`}>{l}</button>
        ))}
      </div>
      {mode === 'fraction' ? (
        <div className="flex gap-1.5 items-center">
          {QUICK.map(([l, v]) => (
            <button key={l} type="button" onClick={() => { setFrac(v); setVal(''); }}
              className={`rounded-lg border px-3 py-1.5 text-[13px] transition-colors ${frac === v ? 'border-amber-300/60 bg-amber-300/10 text-amber-200!' : 'border-white/[0.08] text-zinc-300! hover:text-white!'}`}>{l}</button>
          ))}
          <input className={`${field} !w-20 ml-auto`} inputMode="decimal" type="number" min={0} step="any" placeholder="%" aria-label="Percent of batch"
            value={val} onChange={e => { setVal(e.target.value); setFrac(null); }} />
        </div>
      ) : (
        <label className="flex items-center gap-2">
          <input className={field} inputMode="decimal" type="number" min={0} step="any" value={val} onChange={e => setVal(e.target.value)} aria-label={mode} autoFocus />
          <span className="text-[13px] text-zinc-400 shrink-0">{mode === 'servings' ? `of ${r.servings}` : `g of ${fmtN(r.cookedWeightG || 0)} g`}</span>
        </label>
      )}
      <div className="text-[12px] text-zinc-400 min-h-[18px]" style={tnum}>
        {preview ? `${preview.qty} · ${fmtN(preview.kcal)} kcal · P ${preview.protein} · C ${preview.carbs} · F ${preview.fat}` : 'Pick a portion'}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => onDone(null)} className={`${btnGhost} ml-auto`}>Cancel</button>
        <button disabled={!preview} className={`${btnPrimary} !px-3 !py-1.5`}>Log</button>
      </div>
    </form>
  );
}

/** From a meal's "+ Add": search recipes, pick one, log a portion to that meal and day. */
export function RecipePicker({ date, meal, onDone }: { date: string; meal: Meal; onDone: () => void }) {
  const all = useRecipes();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Recipe | null>(null);
  const heads = useMemo(() => latestRecipes(all), [all]);
  if (pick) return <div className="px-2 py-2 border-b border-white/[0.05]"><LogPortion r={pick} date={date} meal={meal} onDone={msg => msg ? onDone() : setPick(null)} /></div>;
  const ql = q.trim().toLowerCase();
  const list = heads.filter(r => !ql || r.name.toLowerCase().includes(ql));
  return (
    <div className="flex flex-col gap-2 px-4 py-3 border-b border-white/[0.05] bg-white/[0.02]">
      <div className="flex gap-2">
        <input className={field} placeholder="Search recipes" value={q} onChange={e => setQ(e.target.value)} autoFocus aria-label="Search recipes" />
        <button type="button" onClick={onDone} className={btnGhost}>Cancel</button>
      </div>
      {list.length === 0 && <div className="text-[12px] text-zinc-500 py-1">{heads.length ? 'No match' : 'No recipes yet (add them in the Recipes tab)'}</div>}
      <div className="flex flex-col max-h-64 overflow-auto">
        {list.map(r => (
          <button key={r.id} type="button" onClick={() => setPick(r)} className="text-left flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/[0.05] transition-colors">
            <Utensils size={13} className="text-amber-300/70 shrink-0" />
            <span className="flex-1 min-w-0"><span className="block text-sm text-white truncate">{r.name}</span><span className="block text-[11px] text-zinc-500 truncate">{perLine(r)}</span></span>
          </button>
        ))}
      </div>
    </div>
  );
}

// --- editor ---
type Row = Omit<RecipeIngredient, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre'> & { kcal: string; protein: string; carbs: string; fat: string; fibre: string };
const toRow = (i: RecipeIngredient): Row => ({ ...i, kcal: String(i.kcal ?? ''), protein: String(i.protein ?? ''), carbs: String(i.carbs ?? ''), fat: String(i.fat ?? ''), fibre: i.fibre != null ? String(i.fibre) : '' });
const blankRow = (): Row => ({ name: '', qty: '', kcal: '', protein: '', carbs: '', fat: '', fibre: '', source: 'manual' });
const fromRow = (r: Row): RecipeIngredient => {
  const out: RecipeIngredient = { name: r.name.trim(), kcal: Number(r.kcal) || 0, protein: Number(r.protein) || 0, carbs: Number(r.carbs) || 0, fat: Number(r.fat) || 0, source: r.source || 'manual' };
  if (r.qty?.trim()) out.qty = r.qty.trim();
  if (r.fibre !== '') out.fibre = Number(r.fibre) || 0;
  return out;
};

function RecipeEditor({ init, mode, onDone }: { init?: Recipe; mode: 'new' | 'version' | 'fix'; onDone: (id: string | null) => void }) {
  const [name, setName] = useState(init?.name ?? '');
  const [servings, setServings] = useState(init?.servings != null ? String(init.servings) : '');
  const [weight, setWeight] = useState(init?.cookedWeightG != null ? String(init.cookedWeightG) : '');
  const [note, setNote] = useState(init?.note ?? '');
  const [rows, setRows] = useState<Row[]>(init?.ingredients.length ? init.ingredients.map(toRow) : [blankRow()]);
  const setRow = (n: number, patch: Partial<Row>) => setRows(rs => rs.map((r, i) => (i === n ? { ...r, ...patch } : r)));
  const ingredients = rows.filter(r => r.name.trim()).map(fromRow);
  const t = recipeTotals({ ingredients });
  const ok = name.trim().length > 0 && ingredients.length > 0;

  const save = () => {
    if (!ok) return;
    const body = {
      name: name.trim(), ingredients,
      ...(Number(servings) > 0 ? { servings: Number(servings) } : {}),
      ...(Number(weight) > 0 ? { cookedWeightG: Number(weight) } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(init?.archived ? { archived: true } : {}),
    };
    if (mode === 'version' && init) return onDone(saveRecipeVersion(init, body, todayKey()));
    if (mode === 'fix' && init) {
      const { name: _n, ingredients: _i, servings: _s, cookedWeightG: _w, note: _no, updatedAt: _u, ...keep } = init;
      saveRecipe({ ...keep, ...body });
      return onDone(init.id);
    }
    const id = uid();
    saveRecipe({ id, familyId: id, date: todayKey(), ...body });
    onDone(id);
  };

  const num = (n: number, k: 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', l: string) => (
    <input className={`${field} !px-1.5 text-center`} inputMode="decimal" type="number" min={0} step="any" placeholder={l} aria-label={`${l} for ingredient ${n + 1}`}
      value={rows[n][k]} onChange={e => setRow(n, { [k]: e.target.value })} />
  );
  const title = mode === 'new' ? 'New recipe' : mode === 'version' ? 'Edit recipe (saves a new version)' : 'Fix this version in place';
  return (
    <form onSubmit={e => { e.preventDefault(); save(); }} className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" className={backBtn} onClick={() => onDone(init?.id ?? null)} aria-label="Back"><ChevronLeft size={16} /></button>
        <h2 className="flex-1 text-white font-semibold" style={{ ...h2Style, fontSize: 18, letterSpacing: '-0.01em' }}>{title}</h2>
      </div>
      {mode === 'fix' && <div className="text-[12px] text-zinc-500">Entries already logged keep their numbers either way.</div>}
      <Card glow={ACC.food} className="p-4 lg:p-5 flex flex-col gap-2.5">
        <input className={field} placeholder="Recipe name, e.g. Chicken curry" value={name} onChange={e => setName(e.target.value)} autoFocus={mode === 'new'} aria-label="Recipe name" />
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1"><span className={label}>Servings</span><input className={field} inputMode="decimal" type="number" min={0} step="any" value={servings} onChange={e => setServings(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className={label}>Cooked weight g</span><input className={field} inputMode="decimal" type="number" min={0} step="any" value={weight} onChange={e => setWeight(e.target.value)} /></label>
        </div>
        <input className={field} placeholder="Note" value={note} onChange={e => setNote(e.target.value)} aria-label="Note" />
      </Card>

      <div className={`${card} flex flex-col gap-2`}>
        <div className={label}>Ingredients</div>
        {rows.map((r, n) => (
          <div key={n} className="flex flex-col gap-1.5 pb-2 border-b border-white/[0.05] last:border-b-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-2 lg:items-center">
            <div className="flex gap-1.5">
              <input className={`${field} flex-[2]`} placeholder="Ingredient" value={r.name} onChange={e => setRow(n, { name: e.target.value })} aria-label={`Ingredient ${n + 1} name`} />
              <input className={`${field} flex-1`} placeholder="Qty, e.g. 500 g" value={r.qty ?? ''} onChange={e => setRow(n, { qty: e.target.value })} aria-label={`Ingredient ${n + 1} amount`} />
              <button type="button" onClick={() => setRows(rs => (rs.length > 1 ? rs.filter((_, i) => i !== n) : [blankRow()]))}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-zinc-500! hover:text-rose-300! transition-colors" aria-label={`Remove ingredient ${n + 1}`}><Trash2 size={13} /></button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">{num(n, 'kcal', 'kcal')}{num(n, 'protein', 'P')}{num(n, 'carbs', 'C')}{num(n, 'fat', 'F')}{num(n, 'fibre', 'Fibre')}</div>
          </div>
        ))}
        <button type="button" onClick={() => setRows(rs => [...rs, blankRow()])} className="self-start inline-flex items-center gap-1 text-[13px] font-medium text-amber-300! hover:text-amber-200!"><Plus size={14} />Add ingredient</button>
      </div>

      <div className={`${card} flex flex-col gap-2`}>
        <MacroCells t={t} title="Batch total" />
        {Number(servings) > 0 && <div className="text-[12px] text-zinc-400" style={tnum}>Per serving: {fmtN(t.kcal / Number(servings))} kcal · {r1(t.protein / Number(servings))} g P</div>}
        {Number(weight) > 0 && <div className="text-[12px] text-zinc-400" style={tnum}>Per 100 g: {fmtN(t.kcal * 100 / Number(weight))} kcal · {r1(t.protein * 100 / Number(weight))} g P</div>}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={() => onDone(init?.id ?? null)} className={`${btnGhost} ml-auto`}>Cancel</button>
        <button disabled={!ok} className={`${btnPrimary} !px-3 !py-1.5`}>{mode === 'version' ? 'Save new version' : 'Save'}</button>
      </div>
    </form>
  );
}
