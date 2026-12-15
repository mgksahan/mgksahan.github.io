import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Camera } from 'lucide-react';
import { FoodEntry, Meal, saveFood, removeFood, uid } from '../../lib/trackStore';
import { MEALS, MEAL_LABEL, Targets, addDays, sum, todayKey } from '../../lib/food';
import { card, field, btnPrimary, btnGhost, label, MACRO, fmtN, fmtDay, h2Style } from './ui';

interface Props { day: string; setDay: (d: string) => void; entries: FoodEntry[]; targets: Targets }

export function TodayView({ day, setDay, entries, targets }: Props) {
  const today = todayKey();
  const mine = entries.filter(e => e.date === day).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.updatedAt - b.updatedAt);
  const tot = sum(mine);
  const [editing, setEditing] = useState<string | null>(null);   // entry id, or "new:<meal>"
  const nb = 'rounded-lg border border-white/10 p-2 text-zinc-400! hover:text-white! disabled:opacity-30';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button className={nb} onClick={() => setDay(addDays(day, -1))} aria-label="Previous day"><ChevronLeft size={16} /></button>
        <div className="flex-1 text-center text-sm font-semibold text-white">{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : fmtDay(day)}</div>
        {day !== today && <button className="text-[12px] text-cyan-300!" onClick={() => setDay(today)}>Today</button>}
        <button className={nb} onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Next day"><ChevronRight size={16} /></button>
      </div>

      <Summary tot={tot} targets={targets} />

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
              ? <EntryForm key={e.id} init={e} onDone={() => setEditing(null)} />
              : <EntryRow key={e.id} e={e} onOpen={() => setEditing(e.id)} />)}
            {editing === 'new:' + meal
              ? <EntryForm init={blank(day, meal)} isNew onDone={() => setEditing(null)} />
              : <button onClick={() => setEditing('new:' + meal)} className="w-full flex items-center gap-1.5 px-4 py-2.5 text-[13px] text-cyan-300! hover:bg-white/[0.03]"><Plus size={14} />Add</button>}
          </section>
        );
      })}
    </div>
  );
}

const blank = (date: string, meal: Meal): FoodEntry => ({ id: uid(), date, meal, name: '', kcal: 0, protein: 0, carbs: 0, fat: 0, source: 'manual', updatedAt: 0 });

function Summary({ tot, targets }: { tot: ReturnType<typeof sum>; targets: Targets }) {
  const target = targets.kcal;
  const left = target !== null ? target - tot.kcal : null;
  const over = left !== null && left < 0;
  const frac = target ? Math.min(1, tot.kcal / target) : 0;
  const R = 52, C = 2 * Math.PI * R;
  return (
    <div className={`${card} flex items-center gap-4`}>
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
        <div className="text-[12px] text-zinc-400 tabular-nums">{fmtN(tot.kcal)} eaten{target !== null ? ` / ${fmtN(target)} target` : ' · set a goal for a target'}</div>
        {(['protein', 'carbs', 'fat'] as const).map(k => {
          const t = targets[k];
          return (
            <div key={k}>
              <div className="flex justify-between text-[12px]"><span className="text-zinc-300">{MACRO[k].label}</span><span className="text-zinc-400 tabular-nums">{fmtN(tot[k])}{t ? ` / ${t}` : ''} g</span></div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden mt-1"><div className={`h-full rounded-full ${MACRO[k].bar}`} style={{ width: `${t ? Math.min(100, tot[k] / t * 100) : 0}%` }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EntryRow({ e, onOpen }: { e: FoodEntry; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="w-full text-left flex items-center gap-3 px-4 py-2.5 border-b border-white/5 hover:bg-white/[0.03]">
      {e.photoUrl ? <img src={e.photoUrl} alt="" className="h-9 w-9 rounded-md object-cover shrink-0" /> : null}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm text-white truncate">{e.name || 'Untitled'}</span>
          {e.source === 'estimate' && <span className="shrink-0 rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide bg-amber-300/15 text-amber-300">est.</span>}
        </div>
        <div className="text-[12px] text-zinc-500 truncate">{[e.time, e.qty, `P ${fmtN(e.protein)} · C ${fmtN(e.carbs)} · F ${fmtN(e.fat)}`].filter(Boolean).join(' · ')}</div>
      </div>
      <span className="text-sm text-zinc-200 tabular-nums shrink-0">{fmtN(e.kcal)}</span>
    </button>
  );
}

function EntryForm({ init, isNew, onDone }: { init: FoodEntry; isNew?: boolean; onDone: () => void }) {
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
        {!isNew && <button type="button" onClick={() => { removeFood(f.id); onDone(); }} className="rounded-lg border border-white/10 p-2 text-zinc-500! hover:text-red-400! hover:border-red-400/50" aria-label="Delete"><Trash2 size={14} /></button>}
        <button type="button" onClick={onDone} className={`${btnGhost} ml-auto`}>Cancel</button>
        <button disabled={!ok} className={`${btnPrimary} !px-3 !py-1.5`}>{isNew ? 'Add' : 'Save'}</button>
      </div>
    </form>
  );
}
