import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { FitnessRow } from '../lib/gymPlan';
import type { LogPayload, SetType } from '../lib/offlineLog';
import { EditSet, editSets, editedPayload } from '../lib/editRow';
import { GYM, INSET, ghostCls, primaryCls } from './gymkit';

// Change a logged session: weight, reps, set type (warm-up / normal / drop / failure) and the note.

export interface RowEditing {
  save: (before: FitnessRow, next: LogPayload) => Promise<boolean>;   // false: not saved, keep the editor open
  lockedDay: string | null;   // today while a workout is open: the workout screen owns those rows
}

const TYPES: { id: SetType; label: string }[] = [
  { id: 'warm-up', label: 'Warm-up' }, { id: 'default', label: 'Normal' }, { id: 'drop', label: 'Drop set' }, { id: 'failure', label: 'Failure' },
];
const TYPE_TEXT: Record<SetType, string> = { 'warm-up': 'text-gold-300', default: 'text-zinc-200', drop: 'text-violet-300', failure: 'text-rose-300' };

export function EditButton({ row, editing, onClick, label }: { row: FitnessRow; editing: RowEditing; onClick: () => void; label: string }) {
  if (row.workout_date.slice(0, 10) === editing.lockedDay) return <span className="text-[11px] text-zinc-500">Finish the workout to edit</span>;
  return <button onClick={onClick} aria-label={label} className={ghostCls}><Pencil size={12} /> Edit</button>;
}

export function SetEditor({ row: current, bodyWeightLb, editing, onClose }: {
  row: FitnessRow;
  bodyWeightLb: number;   // on the day of the session
  editing: RowEditing;
  onClose: () => void;
}) {
  const [row] = useState(current);   // as opened: if the row changes meanwhile, saving must still notice
  const [sets, setSets] = useState<EditSet[]>(() => editSets(row, bodyWeightLb));
  const [note, setNote] = useState(row.notes ?? '');
  const [saving, setSaving] = useState(false);
  const change = (i: number, p: Partial<EditSet>) => setSets(l => l.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const add = () => setSets(l => { const { stored: _, ...last } = l[l.length - 1]; return [...l, { ...last, type: last.type === 'warm-up' ? 'default' : last.type }]; });

  const save = async () => {
    const next = editedPayload(row, sets, note, bodyWeightLb);
    if (!next) { toast.error('Every set needs a weight and reps.'); return; }
    setSaving(true);
    try { if (await editing.save(row, next)) onClose(); } finally { setSaving(false); }
  };

  const input = 'w-full min-w-0 h-9 rounded-lg bg-[var(--inset,rgba(0,0,0,0.3))] border border-white/10 px-2 text-center text-base font-semibold tabular-nums text-white outline-none focus:border-emerald-300/70';
  const added = sets.some(s => s.offsetLb > 0);
  return (
    <div className={`${INSET} p-3 space-y-3`}>
      <div className="grid grid-cols-[6.2rem_1fr_1fr_1.6rem] gap-1.5 items-center text-[10.5px] uppercase tracking-[0.06em] font-medium text-zinc-500">
        <span className="text-center">Type</span><span className="text-center">{added ? '+ lb' : 'lb'}</span><span className="text-center">Reps</span><span />
        {sets.map((s, i) => (
          <div key={i} className="contents">
            <select value={s.type} onChange={e => change(i, { type: e.target.value as SetType })} aria-label={`Set ${i + 1} type`}
              className={`w-full h-9 rounded-lg bg-[var(--raise,#0f1012)] border border-white/10 px-1.5 text-[13px] normal-case tracking-normal font-medium outline-none focus:border-emerald-300/70 ${TYPE_TEXT[s.type]}`}>
              {TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <input className={input} inputMode="decimal" value={s.lb} aria-label={`Set ${i + 1} weight`} onFocus={e => e.target.select()} onChange={e => change(i, { lb: e.target.value })} />
            <input className={input} inputMode="numeric" value={s.reps} aria-label={`Set ${i + 1} reps`} onFocus={e => e.target.select()} onChange={e => change(i, { reps: e.target.value })} />
            {sets.length > 1
              ? <button onClick={() => setSets(l => l.filter((_, k) => k !== i))} aria-label={`Remove set ${i + 1}`} className="flex justify-center text-zinc-500! hover:text-rose-300! cursor-pointer"><Trash2 size={14} /></button>
              : <span />}
          </div>
        ))}
      </div>
      <button onClick={add} className="w-full py-1.5 rounded-xl border border-dashed border-white/15 text-xs font-medium text-zinc-400! hover:text-white! flex items-center justify-center gap-1 cursor-pointer"><Plus size={13} /> Add set</button>
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="Note" aria-label="Note"
        className="w-full rounded-xl bg-[var(--inset,rgba(0,0,0,0.3))] border border-white/10 px-3 py-2 text-[13px] text-white outline-none focus:border-emerald-300/70 resize-y" />
      <div className="flex justify-end gap-2">
        <button onClick={onClose} disabled={saving} className={ghostCls}>Cancel</button>
        <button onClick={() => void save()} disabled={saving} style={{ color: 'var(--on-accent,#09090b)', background: GYM }} className={`px-4 py-1.5 rounded-full text-xs font-semibold disabled:opacity-60 ${primaryCls}`}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
