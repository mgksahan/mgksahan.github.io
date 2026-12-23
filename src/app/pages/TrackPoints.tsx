import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PTS_SCALE, PtsBy, Task, setTaskPts, taskPts } from '../lib/trackStore';

// Story points in the Organizer: a chip picker (1 2 3 5 8 13) and a small badge on task rows and board cards.
// A ✦ marks points Claude set; hovering shows Claude's one-line reason (ptsNote). Setting points in the UI marks them "manual".

export function PtsPicker({ value, onChange, size = 'md' }: { value: number; onChange: (n: number) => void; size?: 'sm' | 'md' }) {
  const sm = size === 'sm';
  return (
    <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Story points">
      {PTS_SCALE.map(n => (
        <button type="button" key={n} onClick={() => onChange(value === n ? 0 : n)} aria-pressed={value === n} title={`${n} point${n > 1 ? 's' : ''}`}
          className={`rounded-full border tabular-nums transition-colors ${sm ? 'min-w-[26px] px-1.5 py-0 text-[12px]' : 'min-w-[30px] px-2 py-0.5 text-[13px]'} ${value === n ? 'border-cyan-300/40 bg-cyan-300/15 text-cyan-100! font-semibold' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400! hover:text-white!'}`}>{n}</button>
      ))}
    </div>
  );
}

// The badge: "5 pts" (✦ when Claude set it) or a faint "pts" when unpointed. Click to pick; works on done tasks too.
type Pointed = { pts?: number; ptsBy?: PtsBy; ptsNote?: string; done?: boolean; missed?: boolean };
export function PtsBadge({ t, onSet, className = '' }: { t: Pointed; onSet?: (n: number) => void; className?: string }) {
  const set = (n: number) => (onSet ? onSet(n) : setTaskPts(t as Task, n));
  const [open, setOpen] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  // The popover lives in a portal, fixed under the badge and kept inside the window (phones, and transformed parents)
  const toggle = () => {
    if (open) { setOpen(null); return; }
    const r = ref.current!.getBoundingClientRect(), W = 240;
    setOpen({ top: r.bottom + 4, left: Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8)) });
  };
  const n = taskPts(t);
  const claude = n > 0 && t.ptsBy === 'claude';
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { const n = e.target as Node; if (!ref.current?.contains(n) && !pop.current?.contains(n)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const close = () => setOpen(null);
    window.addEventListener('resize', close); window.addEventListener('scroll', close, true);
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [open]);
  const tip = n ? `${n} story point${n > 1 ? 's' : ''}${claude ? ` (set by Claude${t.ptsNote ? `: ${t.ptsNote}` : ''})` : ''}. Click to change.` : 'No points yet. Click to set story points.';
  return (
    <span ref={ref} className={`relative inline-flex ${className}`}>
      <button type="button" onClick={toggle} title={tip} aria-label={tip} aria-expanded={!!open}
        className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 text-[11px] font-medium leading-[18px] whitespace-nowrap tabular-nums transition-colors ${n ? (t.done && !t.missed ? 'border-cyan-300/15 bg-cyan-300/[0.06] text-cyan-200/70!' : 'border-cyan-300/25 bg-cyan-300/10 text-cyan-200! hover:bg-cyan-300/20') : 'border-dashed border-white/10 text-zinc-600! hover:text-zinc-300!'}`}>
        {claude && <span aria-hidden className="text-violet-300">✦</span>}{n ? `${n} pt${n === 1 ? '' : 's'}` : 'pts'}
      </button>
      {open && createPortal(
        <span ref={pop} style={{ position: 'fixed', top: open.top, left: open.left, width: 240 }} className="z-[200] rounded-xl border border-white/[0.1] bg-[var(--raise,#17181b)]/95 backdrop-blur p-2.5 shadow-[0_16px_40px_-12px_var(--shade,rgba(0,0,0,0.8))] flex flex-col gap-1.5">
          <PtsPicker size="sm" value={n} onChange={v => { set(v); setOpen(null); }} />
          {claude && t.ptsNote && <span className="text-[11px] text-zinc-400 leading-snug"><span className="text-violet-300">✦</span> {t.ptsNote}</span>}
          {n > 0 && <button type="button" onClick={() => { set(0); setOpen(null); }} className="self-start text-[11px] text-zinc-500! hover:text-red-300!">Clear points</button>}
        </span>, document.body,
      )}
    </span>
  );
}
