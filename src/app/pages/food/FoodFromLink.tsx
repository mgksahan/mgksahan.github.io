import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Check, Copy, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { type FoodEntry, type Meal, saveFood, syncNow, uid, useTrackSync } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, addDays, todayKey } from '../../lib/food';
import { chatInstructions, parseFoodLink, type FoodLink } from '../../lib/foodLink';
import { defaultMeal } from './FoodRecipes';
import { Modal } from './Modal';
import { Card } from './Card';
import { btnGhost, btnPrimary, field, fmtN, h2Style, label } from './ui';

// The "Save to my food log" link from ChatGPT (format in lib/foodLink.ts): check, edit, Save. Nothing is saved before that.
// The link stays in the address until it is saved or closed, so it survives signing in and a reload.

const NUMS = [['kcal', 'Kcal'], ['protein', 'Protein g'], ['carbs', 'Carbs g'], ['fat', 'Fat g']] as const;
type Row = { id: string; name: string; qty: string } & Record<typeof NUMS[number][0], string>;
const valid = (r: Row) => !!r.name.trim() && NUMS.every(([k]) => r[k].trim() !== '' && Number(r[k]) >= 0);

export function FoodFromLink({ entries, onSaved }: { entries: FoodEntry[]; onSaved: (day: string) => void }) {
  const { hash, pathname, search } = useLocation();
  const navigate = useNavigate();
  const link = useMemo(() => parseFoodLink(hash), [hash]);
  if (!link) return null;
  return <Review key={hash} link={link} entries={entries} onSaved={onSaved} onClose={() => navigate(pathname + search, { replace: true })} />;
}

function Review({ link, entries, onSaved, onClose }: { link: FoodLink; entries: FoodEntry[]; onSaved: (day: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => link.foods.map(f => ({ id: uid(), name: f.name, qty: f.qty, kcal: String(f.kcal), protein: String(f.protein), carbs: String(f.carbs), fat: String(f.fat) })));
  const [meal, setMeal] = useState<Meal>(link.meal ?? defaultMeal);
  const [yesterday, setYesterday] = useState(link.yesterday);
  const [saved, setSaved] = useState(false);
  const day = yesterday ? addDays(todayKey(), -1) : todayKey();
  const set = (id: string, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));

  // The same link tapped twice would count the food twice
  const already = !saved && rows.length > 0 && rows.every(r => entries.some(e => e.date === day && e.meal === meal && e.name === r.name.trim() && e.kcal === Number(r.kcal)));

  const save = () => {
    if (!rows.length || !rows.every(valid)) return;
    rows.forEach(r => saveFood({
      id: r.id, date: day, meal, name: r.name.trim(), ...(r.qty.trim() ? { qty: r.qty.trim() } : {}),
      kcal: Number(r.kcal), protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat), source: 'estimate',
      ...(yesterday ? {} : { time: new Date().toTimeString().slice(0, 5) }),
    }));
    setSaved(true);
    void syncNow();
  };

  if (saved) return <Saved what={`${rows.length} food${rows.length === 1 ? '' : 's'} · ${fmtN(rows.reduce((a, r) => a + Number(r.kcal), 0))} kcal`} onClose={() => { onSaved(day); onClose(); }} />;

  if (!link.foods.length) return (
    <Modal title="This link didn't come through" onClose={onClose}>
      <div className="px-4 pb-4 flex flex-col gap-3">
        <p className="text-[14px] text-zinc-300" style={{ margin: 0 }}>The foods in it couldn't be read, so nothing was added. Ask ChatGPT to “send the save link again”.</p>
        <button type="button" className={btnPrimary} onClick={onClose}>OK</button>
      </div>
    </Modal>
  );

  const chip = (on: boolean) => `flex-1 rounded-lg px-1 py-2 text-[12.5px]! font-medium transition-colors ${on ? 'bg-amber-300/15 text-amber-200!' : 'bg-white/[0.04] text-zinc-400! hover:text-white!'}`;
  return (
    <Modal title="Add to your food log" onClose={onClose}>
      <form className="px-4 pb-4 flex flex-col gap-3" onSubmit={e => { e.preventDefault(); save(); }}>
        {link.bad > 0 && <div role="alert" className="rounded-lg bg-rose-400/10 px-3 py-2 text-[13px] text-rose-200">{link.bad === 1 ? "1 food in the link couldn't be read, so it isn't listed here." : `${link.bad} foods in the link couldn't be read, so they aren't listed here.`}</div>}
        {already && <div role="alert" className="rounded-lg bg-amber-300/10 px-3 py-2 text-[13px] text-amber-200">This is already in your log. Saving adds it a second time.</div>}
        <div className="flex gap-1.5" role="group" aria-label="Meal">
          {MEALS.map(m => <button key={m} type="button" aria-pressed={meal === m} onClick={() => setMeal(m)} className={chip(meal === m)}>{MEAL_LABEL[m]}</button>)}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Day">
          <button type="button" aria-pressed={!yesterday} onClick={() => setYesterday(false)} className={chip(!yesterday)}>Today</button>
          <button type="button" aria-pressed={yesterday} onClick={() => setYesterday(true)} className={chip(yesterday)}>Yesterday</button>
        </div>
        {rows.map(r => (
          <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-white/[0.08] p-3">
            <div className="flex gap-2">
              <input aria-label="Food" className={`${field} flex-[2]`} maxLength={100} value={r.name} onChange={e => set(r.id, { name: e.target.value })} />
              <input aria-label="Amount" placeholder="Amount" className={`${field} flex-1`} maxLength={60} value={r.qty} onChange={e => set(r.id, { qty: e.target.value })} />
              <button type="button" aria-label={`Leave out ${r.name}`} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} className="shrink-0 rounded-lg px-1.5 text-zinc-500! hover:text-white!"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {NUMS.map(([k, l]) => (
                <label key={k} className="flex flex-col gap-1"><span className={label} style={{ fontSize: 10 }}>{l}</span>
                  <input type="number" inputMode="decimal" min={0} step="any" required className={field} value={r[k]} onChange={e => set(r.id, { [k]: e.target.value })} /></label>
              ))}
            </div>
          </div>
        ))}
        <button type="submit" disabled={!rows.length || !rows.every(valid)} className={`${btnPrimary} py-3! text-[15px]!`}>Save · {fmtN(rows.reduce((a, r) => a + (Number(r.kcal) || 0), 0))} kcal</button>
      </form>
    </Modal>
  );
}

// ChatGPT opens links in its own small browser. Closing that before the food has reached the server would leave it stuck
// there, so say plainly when it is safe to go back.
function Saved({ what, onClose }: { what: string; onClose: () => void }) {
  const s = useTrackSync();
  const waiting = s.pending > 0;
  return (
    <Modal title={waiting ? 'Saving…' : 'Saved'} onClose={onClose}>
      <div className="px-4 pb-4 flex flex-col gap-3">
        <div className="flex items-center gap-3 text-[14px] text-zinc-300" role="status">
          {waiting ? <RefreshCw size={18} className={`shrink-0 text-amber-300 ${s.error ? '' : 'animate-spin'}`} /> : <Check size={18} className="shrink-0 text-emerald-300" />}
          <span>{waiting ? (s.error ? `Not saved to your account yet (${s.error}). Keep this page open and try again.` : 'Keep this page open for a moment.') : `${what} added. You can go back to your chat.`}</span>
        </div>
        {waiting && s.error && <button type="button" className={btnGhost} onClick={() => void syncNow()}>Try again</button>}
        <button type="button" className={btnPrimary} onClick={onClose}>See my day</button>
      </div>
    </Modal>
  );
}

/** Goal tab: the text to paste into ChatGPT once. */
export function ChatGptSetup() {
  const words = chatInstructions(window.location.origin);
  const area = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) { area.current?.focus({ preventScroll: true }); area.current?.select(); } }, [open]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(words); toast('Copied. Now paste it into ChatGPT.'); } catch { setOpen(true); }
  };
  return (
    <Card className="p-4 flex flex-col gap-3">
      <h2 className="font-semibold text-white" style={h2Style}>Log food from ChatGPT</h2>
      <p className="text-[13px] text-zinc-400" style={{ margin: 0 }}>Copy the instructions and paste them once into ChatGPT, in a project's instructions or under Settings, Personalization, Custom instructions. Then tell it what you ate and tap the link it gives you.</p>
      <div className="flex gap-2">
        <button type="button" className={`${btnPrimary} inline-flex items-center gap-1.5`} onClick={() => void copy()}><Copy size={14} />Copy instructions</button>
        <button type="button" className={btnGhost} aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && <textarea ref={area} readOnly rows={10} value={words} aria-label="Instructions for ChatGPT" className={field} />}
    </Card>
  );
}
