import { useState } from 'react';
import { Check, X, Pause, Play, Repeat2, Layers } from 'lucide-react';
import { Cat, Card, NEXT_CAT, REPEATS, Repeat, Series, Task, useTrack, addSeries, updateSeries, setSeriesPts, deleteSeries, markNotDone, onRhythm, seriesIdOf } from '../lib/trackStore';
import { PtsBadge, PtsPicker } from './TrackPoints';

// Recurring tab: every series in one place. Add, rename, change rhythm / category / start, pause or delete, and see the
// last two weeks at a glance. A series makes one task on each day it is due; an open one left from an earlier day is closed
// as "not done" automatically (store: ensureRecurring).

const CATS: Record<Cat, { label: string; dot: string; fill: string }> = {
  work:  { label: 'Work',     dot: 'bg-sky-400',     fill: 'bg-sky-400' },
  learn: { label: 'Learning', dot: 'bg-gold-400',   fill: 'bg-gold-400' },
  life:  { label: 'Personal', dot: 'bg-mint-400', fill: 'bg-mint-400' },
};
const field = 'w-full min-w-0 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-300/60 [&>option]:bg-[var(--raise,#17181b)]';
const small = 'rounded-lg bg-white/[0.04] border border-white/[0.08] px-2 py-1 text-[13px] text-white tabular-nums focus:outline-none focus:border-cyan-300/60 [&>option]:bg-[var(--raise,#17181b)]';
const pad = (n: number) => String(n).padStart(2, '0');
const dkey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dkey(new Date());
const daysBack = (n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (n - 1 - i)); return dkey(d); });
const REPEAT_KEYS = Object.keys(REPEATS) as Repeat[];

// Which epic each day's task goes under (a subtask on the Board), or none. Open epics, plus the current one if it is finished.
function EpicSelect({ value, onChange, cards, compact }: { value?: string; onChange: (id: string | undefined) => void; cards: Record<string, Card>; compact?: boolean }) {
  const epics = Object.values(cards).filter(c => c.epic && (!c.done || c.id === value)).sort((a, b) => a.text.localeCompare(b.text));
  if (!epics.length && !value) return null;
  const name = (c: Card) => c.text.split('\n')[0].slice(0, 60);
  return (
    <label className={`inline-flex items-center gap-1.5 ${value ? 'text-violet-300' : 'text-zinc-500'}`} title="Epic: each day's task is added under this epic on the Board">
      <Layers size={13} aria-hidden />
      <select className={`${compact ? small : field + ' !w-auto'} max-w-[220px]`} aria-label="Epic" value={value && cards[value] ? value : ''} onChange={e => onChange(e.target.value || undefined)}>
        <option value="">No epic</option>
        {epics.map(c => <option key={c.id} value={c.id}>{name(c)}</option>)}
      </select>
    </label>
  );
}

export function RecurringTab({ onToggle }: { tasks: Task[]; onToggle: (t: Task) => void }) {
  const s = useTrack();
  const list = [...(s.settings.series ?? [])].sort((a, b) => Number(!!a.paused) - Number(!!b.paused) || a.title.localeCompare(b.title));
  const bySeries: Record<string, Record<string, Task>> = {};
  for (const t of Object.values(s.tasks)) { const sid = seriesIdOf(t); if (sid && t.due) (bySeries[sid] ??= {})[t.due] = t; }

  const [title, setTitle] = useState('');
  const [repeat, setRepeat] = useState<Repeat>('daily');
  const [cat, setCat] = useState<Cat>('life');
  const [start, setStart] = useState(today());
  const [pts, setPts] = useState(0);
  const [epicId, setEpicId] = useState<string | undefined>();
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addSeries({ title: title.trim().slice(0, 120), cat, repeat, start: start || today(), ...(epicId ? { epicId } : {}), ...(pts ? { pts, ptsBy: 'manual' as const } : {}) });
    setTitle(''); setPts(0);
  };

  return (
    <div>
      <form onSubmit={add} className="flex flex-wrap items-center gap-2 mb-2">
        <input className={`${field} flex-1 basis-[220px]`} placeholder="New recurring task, e.g. Enter calories" autoComplete="off" required value={title} onChange={e => setTitle(e.target.value)} />
        <select className={`${field} !w-auto`} aria-label="How often" value={repeat} onChange={e => setRepeat(e.target.value as Repeat)}>
          {REPEAT_KEYS.map(k => <option key={k} value={k}>{REPEATS[k]}</option>)}
        </select>
        <button className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-[var(--on-accent,#000)]! hover:bg-cyan-200">Add</button>
      </form>
      <div className="flex flex-wrap items-center gap-3 mb-5 text-[13px] text-zinc-400">
        <button type="button" onClick={() => setCat(NEXT_CAT[cat])} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[13px] text-zinc-300! hover:text-white!" title="Category: click to change"><span className={`h-2 w-2 rounded-full ${CATS[cat].dot}`} />{CATS[cat].label}</button>
        <label className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500">Starts <input type="date" className={small} value={start} onChange={e => setStart(e.target.value)} /></label>
        <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500">Points <PtsPicker size="sm" value={pts} onChange={setPts} /></span>
        <EpicSelect value={epicId} onChange={setEpicId} cards={s.cards} compact />
      </div>

      <p className="text-[13px] text-zinc-500 mb-4" style={{ margin: '0 0 16px' }}>
        Each one shows up on your task list on the days it is due. Tick it, or mark it <span className="text-red-300/80">Not done</span>. Anything left open is closed as not done the next day, so nothing piles up.
      </p>

      {!list.length && <div className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-[13px] text-zinc-500">No recurring tasks yet. Add one above.</div>}
      <div className="grid gap-2.5 2xl:grid-cols-2 items-start">
        {list.map(sr => <SeriesRow key={sr.id} sr={sr} days={bySeries[sr.id] ?? {}} onToggle={onToggle} cards={s.cards} />)}
      </div>
    </div>
  );
}

function SeriesRow({ sr, days, onToggle, cards }: { sr: Series; days: Record<string, Task>; onToggle: (t: Task) => void; cards: Record<string, Card> }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(sr.title);
  const td = today();
  const strip = daysBack(14);
  const due = strip.filter(d => onRhythm(sr, d) && d < td);
  const doneCount = due.filter(d => days[d]?.done && !days[d]?.missed).length;
  let streak = 0;
  for (const d of [...due].reverse()) { if (days[d]?.done && !days[d]?.missed) streak++; else break; }
  if (days[td]?.done && !days[td]?.missed) streak++;
  const now = days[td];
  const dueToday = !sr.paused && onRhythm(sr, td);

  return (
    <div className={`rounded-xl border border-white/[0.06] bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-3 sm:p-3.5 ${sr.paused ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-2.5 flex-wrap">
        <button onClick={() => updateSeries(sr.id, { cat: NEXT_CAT[sr.cat] })} title={`${CATS[sr.cat].label}: click to change`} aria-label="Change category" className="p-0.5"><span className={`block h-2.5 w-2.5 rounded-full ${CATS[sr.cat].dot}`} /></button>
        {edit
          ? <input autoFocus aria-label="Name" className={`${small} flex-1 min-w-[140px]`} value={name} onChange={e => setName(e.target.value)}
              onBlur={() => { setEdit(false); if (name.trim()) updateSeries(sr.id, { title: name.trim().slice(0, 120) }); else setName(sr.title); }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setName(sr.title); setEdit(false); } }} />
          : <div onClick={() => { setName(sr.title); setEdit(true); }} title="Click to rename" className="flex-1 min-w-[140px] text-white font-medium cursor-text break-words">{sr.title}</div>}
        <select className={small} aria-label="How often" value={sr.repeat} onChange={e => updateSeries(sr.id, { repeat: e.target.value as Repeat })}>
          {REPEAT_KEYS.map(k => <option key={k} value={k}>{REPEATS[k]}</option>)}
        </select>
        <input type="date" className={small} aria-label="Starts" title="Starts (weekly and monthly keep this weekday / day)" value={sr.start} onChange={e => e.target.value && updateSeries(sr.id, { start: e.target.value })} />
        <EpicSelect value={sr.epicId} onChange={id => updateSeries(sr.id, { epicId: id })} cards={cards} compact />
        <PtsBadge t={sr} onSet={n => setSeriesPts(sr.id, n)} />
        <button onClick={() => updateSeries(sr.id, { paused: !sr.paused })} title={sr.paused ? 'Resume' : 'Pause (no new days until resumed)'} aria-label={sr.paused ? 'Resume' : 'Pause'} className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-zinc-400! hover:text-white!">{sr.paused ? <Play size={13} /> : <Pause size={13} />}</button>
        <button onClick={() => { if (confirm(`Delete “${sr.title}”? Past days stay in your history.`)) deleteSeries(sr.id); }} aria-label="Delete" title="Delete this recurring task" className="text-zinc-500! hover:text-red-400! p-1"><X size={14} /></button>
      </div>

      <div className="mt-2.5 flex items-center gap-3 flex-wrap">
        <div className="flex gap-[3px]" aria-label="Last 14 days">
          {strip.map(d => {
            const t = days[d], sched = onRhythm(sr, d);
            const label = new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
            let cls = 'border border-white/[0.08]', icon = null, what = 'not due';
            if (t?.done && !t.missed) { cls = CATS[sr.cat].fill + ' text-[var(--on-accent,#000)]'; icon = <Check size={10} strokeWidth={3.5} />; what = 'done'; }
            else if (t?.missed) { cls = 'border border-red-400/50 text-red-300'; icon = <X size={10} strokeWidth={3} />; what = 'not done'; }
            else if (t) { cls = 'border-2 border-cyan-300/70'; what = 'open'; }
            else if (sched && d < td) { cls = 'border border-white/20 bg-white/[0.05]'; what = 'no entry'; }
            else if (!sched) cls = 'opacity-30 border border-white/[0.08]';
            return <span key={d} title={`${label}: ${what}`} className={`h-[18px] w-[18px] rounded-[5px] grid place-items-center ${cls} ${d === td ? 'ring-1 ring-white/30 ring-offset-1 ring-offset-[var(--raise,#17181b)]' : ''}`}>{icon}</span>;
          })}
        </div>
        <span className="text-xs text-zinc-500 tabular-nums">{due.length ? `${doneCount}/${due.length} done` : 'New'}{streak > 1 ? ` · ${streak} in a row` : ''}</span>
        <div className="ml-auto flex items-center gap-2">
          {now && !now.done && <>
            <button onClick={() => onToggle(now)} className="inline-flex items-center gap-1 rounded-lg bg-cyan-300 px-2.5 py-1 text-xs font-semibold text-[var(--on-accent,#000)]! hover:bg-cyan-200"><Check size={12} strokeWidth={3} />Done today</button>
            <button onClick={() => markNotDone(now)} className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-400! hover:text-red-300! hover:border-red-400/50">Not done</button>
          </>}
          {now?.done && <button onClick={() => onToggle(now)} title="Reopen today" className={`text-xs ${now.missed ? 'text-red-300/80!' : 'text-zinc-400!'} hover:text-white!`}>{now.missed ? 'Not done today' : 'Done today'} · undo</button>}
          {!now && <span className="inline-flex items-center gap-1 text-xs text-zinc-600"><Repeat2 size={11} />{sr.paused ? (sr.epicPaused ? 'Stopped: its epic is done' : 'Paused') : dueToday ? 'Due today' : 'Not due today'}</span>}
        </div>
      </div>
    </div>
  );
}
