import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useDragControls } from 'motion/react';
import { GripVertical, X, ListPlus, ListChecks, Plus, ChevronDown, Check, Play, Pause, Square, Layers, CalendarDays, Unlink, Repeat2, StickyNote, Sparkles, Undo2 } from 'lucide-react';
import {
  Cat, Card, Lane, Task, DEFAULT_LANES, NEXT_CAT, setActivityCat, useTrack, adoptTasks, settleDoneTasks, settleOpenTasks, completeDoneNotes, migrateSubs, addSubtask, convertToEpic, convertToTask, restoreEpic, canRestoreEpic, setEpicDone, moveIntoEpic, detachSubtask, renameCard, renameTask, saveCard, removeCard, saveTask, removeTask, saveSettings, uid, REPEATS, Repeat, setTaskRepeat,
  isPastRepeatDay, isReallyDone, ensureRecurring, MAX_NOTES, CLAUDE_EPIC,
} from '../lib/trackStore';
import { PtsBadge } from './TrackPoints';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../components/ui/alert-dialog';

// Board tab: sticky-note cards in swim lanes (a small kanban). Drag a card by its grip to reorder or move
// it to another lane; neighbours glide out of the way. A card can be put on the task list, which creates a
// task (no due date) linked to the card. Cards sync as "card" items, lanes live in the settings item.

const CATS: Record<Cat, { label: string; note: string; dot: string; edge: string }> = {
  work:  { label: 'Work',     note: 'bg-sky-400/15 border-sky-400/40',         dot: 'bg-sky-400',     edge: 'border-l-sky-400' },
  learn: { label: 'Learning', note: 'bg-gold-400/15 border-gold-400/40',     dot: 'bg-gold-400',   edge: 'border-l-gold-400' },
  life:  { label: 'Personal', note: 'bg-mint-400/15 border-mint-400/40', dot: 'bg-mint-400', edge: 'border-l-mint-400' },
};
const field = 'w-full min-w-0 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-300/60';
const stageChip = 'inline-flex items-center gap-1 rounded-full border px-1.5 text-[11px] whitespace-nowrap';
const spring = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 } as const;

const fmtDur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
// What a card's time is logged against: its linked task, or the card itself when it has none (an epic can be tracked on its own)
const trackIdOf = (c: Card, tasks: Record<string, Task>) => (c.taskId && tasks[c.taskId] ? c.taskId : c.id);

export function BoardTab({ onTrack, onStop, onToggleTask, trackingId, running }: { onTrack: (cat: Cat, id: string, title: string) => void; onStop: () => void; onToggleTask: (t: Task) => void; trackingId: string | null; running: boolean }) {
  const s = useTrack();
  const lanes: Lane[] = s.settings.lanes?.length ? s.settings.lanes : DEFAULT_LANES;
  const laneIds = lanes.map(l => l.id);
  const cards = Object.values(s.cards);
  const laneOf = (c: Card) => (laneIds.includes(c.lane) ? c.lane : laneIds[0]);
  const inLane = (id: string) => cards.filter(c => laneOf(c) === id).sort((a, b) => a.pos - b.pos);

  const epicTasksOf = (epicId: string) => Object.values(s.tasks).filter(t => t.epicId === epicId).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));

  // Time logged per activity id, so a card can show its own total plus its subtasks' tasks
  const loggedBy: Record<string, number> = {};
  Object.values(s.entries).forEach(e => { if (e.taskId) loggedBy[e.taskId] = (loggedBy[e.taskId] || 0) + (e.end - e.start); });
  const loggedOf = (c: Card) => {
    const ids = new Set([trackIdOf(c, s.tasks), ...epicTasksOf(c.id).map(x => x.id)]);   // a Set, so nothing is counted twice
    let t = 0; ids.forEach(i => { t += loggedBy[i] || 0; }); return t;
  };

  // Put every task on the board (once), and keep new tasks coming in
  const laneKey = laneIds.join(',');
  useEffect(() => { migrateSubs(); adoptTasks(laneIds); settleDoneTasks(laneIds); settleOpenTasks(laneIds); completeDoneNotes(laneIds); }, [s.tasks, s.cards, laneKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The epic card under the pointer while dragging a plain card (dropping on it makes the card a subtask)
  const [hoverEpic, setHoverEpic] = useState<string | null>(null);
  const epicAt = (x: number, y: number, exclude: string): string | null => {
    for (const el of document.elementsFromPoint(x, y)) {
      const c = (el as HTMLElement).closest?.('[data-card]');
      if (c && c.getAttribute('data-card') !== exclude && c.getAttribute('data-epic')) return c.getAttribute('data-card');
    }
    return null;
  };
  // Deleting a card can be undone for a while (the tombstone is replaced by saving the card again). An open task is always on
  // the Board, so deleting its card deletes the task too, and undo brings both back. A finished task stays under Completed.
  const [undo, setUndo] = useState<{ card: Card; task?: Task; split?: boolean } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);
  const offerUndo = (u: NonNullable<typeof undo>) => {
    setUndo(u);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 12000);
  };
  const deleteCard = (c: Card) => {
    const t = c.taskId ? s.tasks[c.taskId] : undefined;
    const task = t && !t.done ? t : undefined;
    if (task) removeTask(task.id);
    if (!task || c.id !== 'c_' + task.id) removeCard(c.id);
    offerUndo({ card: c, task });
  };
  // Turning an epic into a task scatters its subtasks, so it asks first. The Undo bar shows for a moment; the card itself
  // keeps a "Restore epic" button for a day (canRestoreEpic).
  const [splitting, setSplitting] = useState<Card | null>(null);
  const splitEpic = (c: Card) => { convertToTask(c.id); offerUndo({ card: c, split: true }); };
  const undoLast = () => {
    if (!undo) return;
    if (undo.split) { restoreEpic(undo.card.id); setUndo(null); return; }
    if (undo.task) saveTask(undo.task);
    saveCard(undo.card);
    // Subtasks got cards of their own while their epic was gone: they live inside it again
    epicTasksOf(undo.card.id).forEach(t => { if (s.cards['c_' + t.id]) removeCard('c_' + t.id); });
    setUndo(null);
  };
  const doneLane = laneIds.includes('done') ? 'done' : laneIds[laneIds.length - 1];
  const laneEls = useRef<Record<string, HTMLElement | null>>({});
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  // Which lane is under the pointer (nearest one if it is between lanes)
  const laneAt = (clientX: number): string => {
    let best = laneIds[0], dist = Infinity;
    for (const id of laneIds) {
      const r = laneEls.current[id]?.getBoundingClientRect();
      if (!r) continue;
      const d = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      if (d < dist) { dist = d; best = id; }
    }
    return best;
  };

  const drop = (card: Card, clientX: number, clientY: number) => {
    const dragIsEpic = card.epic ?? epicTasksOf(card.id).length > 0;
    const hit = dragIsEpic ? null : epicAt(clientX, clientY, card.id);
    if (hit) { moveIntoEpic(card.id, hit); return; }
    const target = laneAt(clientX);
    const others = inLane(target).filter(c => c.id !== card.id);
    // Slot = number of cards whose middle is above the pointer
    const slot = others.filter(c => {
      const el = laneEls.current[target]?.querySelector(`[data-card="${c.id}"]`);
      const r = el?.getBoundingClientRect();
      return r ? r.top + r.height / 2 < clientY : false;
    }).length;
    const before = others[slot - 1]?.pos, after = others[slot]?.pos;
    const pos = before === undefined && after === undefined ? 1 : before === undefined ? after! - 1 : after === undefined ? before + 1 : (before + after) / 2;
    if (target === laneOf(card) && pos === card.pos) return;
    const from = laneOf(card), toDone = target === doneLane && from !== doneLane, fromDone = from === doneLane && target !== doneLane;
    const epic = card.epic ?? epicTasksOf(card.id).length > 0;
    // Moving into Done completes the card (a task, or an epic and all its subtasks); moving out of Done reopens it
    saveCard({ ...card, lane: target, pos, ...(epic && toDone ? { done: true } : epic && fromDone ? { done: false } : {}) });
    if (epic && toDone) epicTasksOf(card.id).filter(x => !x.done).forEach(onToggleTask);
    if (epic && (toDone || fromDone)) ensureRecurring();   // its recurring tasks stop with it (or start again)
    const t = card.taskId ? s.tasks[card.taskId] : undefined;
    if (t && ((toDone && !t.done) || (fromDone && t.done))) onToggleTask(t);
  };

  const addCard = (lane: string, text: string, cat: Cat) => {
    const last = inLane(lane).at(-1);
    saveCard({ id: uid(), text, lane, pos: (last?.pos ?? 0) + 1, cat });
  };

  const putOnTasks = (c: Card) => {
    const id = uid();
    saveTask({ id, title: (c.text.split('\n')[0] || 'Untitled').slice(0, 120), cat: c.cat, pts: 0, due: c.due ?? '', done: false });
    saveCard({ ...c, taskId: id, due: undefined });
  };
  const takeOffTasks = (c: Card) => {
    const t = c.taskId ? s.tasks[c.taskId] : undefined;
    if (c.taskId) removeTask(c.taskId);
    saveCard({ ...c, taskId: null, due: t?.due || c.due });
  };

  const renameLane = (id: string, name: string) => saveSettings({ lanes: lanes.map(l => (l.id === id ? { ...l, name: name.trim() || l.name } : l)) });
  const addLane = () => saveSettings({ lanes: [...lanes, { id: uid(), name: 'New lane' }] });
  const deleteLane = (id: string) => {
    if (lanes.length < 2) return;
    const rest = lanes.filter(l => l.id !== id);
    const tail = inLane(rest[0].id).at(-1)?.pos ?? 0;
    inLane(id).forEach((c, i) => saveCard({ ...c, lane: rest[0].id, pos: tail + 1 + i }));
    saveSettings({ lanes: rest });
  };

  return (
    <motion.div layoutScroll className="app-scroll board-scroll overflow-x-auto lg:overflow-y-auto lg:flex-1 lg:min-h-0 max-lg:min-h-[calc(100dvh-175px)]">
    <div className="flex gap-3 items-stretch min-h-full">
      {lanes.map(l => (
        <div data-lanecol
          key={l.id}
          ref={el => { laneEls.current[l.id] = el; }}
          className={`flex-1 basis-0 min-w-[150px] max-lg:min-w-[264px] rounded-2xl border p-3 flex flex-col gap-2.5 transition-colors duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ${over === l.id && dragging ? 'border-cyan-300/50 bg-cyan-300/[0.07]' : 'border-white/[0.07] bg-[var(--raise,#131416)]'}`}
        >
          <LaneHeader lane={l} count={inLane(l.id).length} canDelete={lanes.length > 1} onRename={n => renameLane(l.id, n)} onDelete={() => deleteLane(l.id)} />
          <div className="flex flex-col gap-2.5 flex-1">
            <AnimatePresence initial={false}>
              {inLane(l.id).map(c => (
                <CardNote
                  key={c.id} card={c} lane={l.id}
                  tasks={s.tasks} task={c.taskId ? s.tasks[c.taskId] : undefined} epicTasks={epicTasksOf(c.id).filter(x => !isPastRepeatDay(x))} loggedBy={loggedBy} trackingId={trackingId} onTrackTask={t => onTrack(t.cat, t.id, t.title)} onToggleTask={onToggleTask} logged={loggedOf(c)} tracking={trackingId === trackIdOf(c, s.tasks)} running={running} onStop={onStop} onTrack={() => onTrack(c.cat, trackIdOf(c, s.tasks), c.text.split('\n')[0].slice(0, 120))} onPut={() => putOnTasks(c)} onTake={() => takeOffTasks(c)}
                  onStart={() => setDragging(c.id)}
                  onMove={(x, y) => { const t = laneAt(x); setOver(p => (p === t ? p : t)); const isEpic = c.epic ?? epicTasksOf(c.id).length > 0; const h = isEpic ? null : epicAt(x, y, c.id); setHoverEpic(p => (p === h ? p : h)); }}
                  dropTarget={hoverEpic === c.id} onDelete={() => deleteCard(c)} onSplit={() => setSplitting(c)}
                  onEnd={(x, y) => { setDragging(null); setOver(null); setHoverEpic(null); drop(c, x, y); }}
                />
              ))}
            </AnimatePresence>
            {!inLane(l.id).length && <div className="rounded-xl border border-dashed border-white/10 text-xs text-zinc-600 text-center py-3">Drop cards here</div>}
          </div>
          <div className="sticky bottom-0 z-10 -mx-3 -mb-3 px-3 pb-3 pt-2 bg-[var(--raise,#131416)] rounded-b-2xl">
            <Jot onAdd={(t, cat) => addCard(l.id, t, cat)} />
          </div>
        </div>
      ))}
      <AnimatePresence>
        {undo && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.18 }}
            role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border border-white/[0.1] bg-[var(--raise,#17181b)]/95 backdrop-blur px-4 py-2.5 text-sm text-zinc-200 shadow-2xl">
            <span className="max-w-[260px] truncate">{undo.split ? 'Split up' : 'Deleted'} “{undo.card.text.split('\n')[0]}”</span>
            <button onClick={undoLast} className="font-semibold text-cyan-300!">Undo</button>
            <button onClick={() => setUndo(null)} aria-label="Dismiss" className="text-zinc-500! hover:text-white!"><X size={14} /></button>
          </motion.div>
        )}
      </AnimatePresence>
      <SplitDialog card={splitting} subtasks={splitting ? epicTasksOf(splitting.id).filter(x => !isPastRepeatDay(x)).length : 0} onClose={() => setSplitting(null)} onConfirm={splitEpic} />
      <button onClick={addLane} className="shrink-0 self-start rounded-2xl border border-dashed border-white/[0.12] px-3 py-3 text-sm text-zinc-400! hover:text-white! hover:border-white/30 inline-flex items-center gap-1.5"><Plus size={14} />Lane</button>
    </div>
    </motion.div>
  );
}

function SplitDialog({ card, subtasks, onClose, onConfirm }: { card: Card | null; subtasks: number; onClose: () => void; onConfirm: (c: Card) => void }) {
  return (
    <AlertDialog open={!!card} onOpenChange={o => { if (!o) onClose(); }}>
      <AlertDialogContent className="border-white/[0.1] bg-[var(--raise,#17181b)] text-zinc-200 sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="m-0! text-white break-words">Turn “{card?.text.split('\n')[0]}” into a task?</AlertDialogTitle>
          <AlertDialogDescription className="m-0! text-zinc-400">
            {subtasks ? `It stops being an epic, and its ${subtasks === 1 ? 'subtask becomes a separate task' : `${subtasks} subtasks become separate tasks`}.` : 'It stops being an epic.'} You can restore it from its card for 24 hours.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="border-white/[0.1] bg-transparent text-zinc-200! hover:bg-white/[0.06]">Keep the epic</AlertDialogCancel>
          <AlertDialogAction onClick={() => { if (card) onConfirm(card); }} className="bg-cyan-300 text-[var(--on-accent,#000)]! hover:bg-cyan-200">Turn into a task</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function LaneHeader({ lane, count, canDelete, onRename, onDelete }: { lane: Lane; count: number; canDelete: boolean; onRename: (n: string) => void; onDelete: () => void }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(lane.name);
  const done = () => { setEdit(false); if (val.trim() !== lane.name) onRename(val); };
  return (
    <div className="flex items-center gap-2 px-0.5">
      {edit
        ? <input autoFocus className={`${field} !py-1`} value={val} onChange={e => setVal(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { setVal(lane.name); setEdit(false); } }} />
        : <button onClick={() => { setVal(lane.name); setEdit(true); }} title="Rename lane" className="text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-400! hover:text-white! truncate">{lane.name}</button>}
      <span className="rounded-full bg-white/[0.06] px-1.5 text-[11px] leading-[18px] text-zinc-400 tabular-nums">{count}</span>
      {canDelete && !edit && <button onClick={() => { if (!count || confirm(`Delete lane "${lane.name}"? Its cards move to the first lane.`)) onDelete(); }} aria-label="Delete lane" className="ml-auto text-zinc-600! hover:text-red-400!"><X size={13} /></button>}
    </div>
  );
}

function Jot({ onAdd }: { onAdd: (text: string, cat: Cat) => void }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState<Cat>('work');
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim(), cat); setText(''); } };
  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <button type="button" onClick={() => setCat(NEXT_CAT[cat])} title={`${CATS[cat].label} (click to change)`} aria-label={`Category: ${CATS[cat].label}`} className="p-1.5"><span className={`block h-3 w-3 rounded-full ${CATS[cat].dot}`} /></button>
      <input className={`${field} !py-1.5`} placeholder="Jot something…" autoComplete="off" value={text} onChange={e => setText(e.target.value)} />
    </form>
  );
}

// Shown next to Play/Pause on whatever the timer is on (running or paused): saves the time and clears the timer
const StopSave = ({ onStop, size }: { onStop: () => void; size: number }) => (
  <button onClick={onStop} title="Stop the timer and save the time" aria-label="Stop and save" className="inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-1.5 py-px text-[11px] whitespace-nowrap text-cyan-200! hover:text-white!">
    <Square size={size} fill="currentColor" />Stop &amp; save
  </button>
);

function CardNote({ card, lane, task, onDelete, onSplit, dropTarget, epicTasks, loggedBy, trackingId, onTrackTask, onToggleTask, logged, tracking, running, onTrack, onStop, onPut, onTake, onStart, onMove, onEnd }: {
  card: Card; lane: string; task?: Task; tasks: Record<string, Task>; epicTasks: Task[]; loggedBy: Record<string, number>; trackingId: string | null; onTrackTask: (t: Task) => void; onToggleTask: (t: Task) => void; logged: number; tracking: boolean; running: boolean; onTrack: () => void; onStop: () => void; onPut: () => void; onTake: () => void;
  dropTarget: boolean; onDelete: () => void; onSplit: () => void; onStart: () => void; onMove: (clientX: number, clientY: number) => void; onEnd: (clientX: number, clientY: number) => void;
}) {
  const controls = useDragControls();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(card.text);
  const linked = !!card.taskId && !!task;
  const [open, setOpen] = useState(false);
  const [subText, setSubText] = useState('');
  // Due date: a linked task owns it; a card with no task keeps its own
  const due = task ? task.due : card.due ?? '';
  const [editDue, setEditDue] = useState(false);
  const setDue = (v: string) => { if (task) saveTask({ ...task, due: v }); else saveCard({ ...card, due: v }); };
  const overdue = !!due && due < new Date().toLocaleDateString('en-CA');
  const epic = card.epic ?? epicTasks.length > 0;
  const restorable = canRestoreEpic(card);   // turned into a task less than a day ago
  const canDue = task ? !task.done : !(epic && card.done);
  const doneCount = epicTasks.filter(isReallyDone).length;
  const addSub = (e: React.FormEvent) => { e.preventDefault(); addSubtask(card, subText); setSubText(''); };
  const commit = () => {
    setEdit(false);
    const t = text.trim();
    if (!t) { setText(card.text); return; }       // an empty name is never saved (and never deletes the card): keep the old one
    renameCard(card, t);
  };
  return (
    <motion.div
      layout layoutId={card.id}
      data-card={card.id} data-lane={lane} data-epic={epic ? '1' : undefined}
      drag dragControls={controls} dragListener={false} dragMomentum={false} dragElastic={0.12}
      onDragStart={onStart}
      onDrag={(_, i) => onMove(i.point.x - window.scrollX, i.point.y - window.scrollY)}
      onDragEnd={(_, i) => onEnd(i.point.x - window.scrollX, i.point.y - window.scrollY)}
      initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.15 } }}
      whileDrag={{ scale: 1.05, rotate: 2.5, zIndex: 50, boxShadow: '0 16px 32px rgba(0,0,0,0.5)', cursor: 'grabbing' }}
      transition={{ layout: spring, default: { duration: 0.18 } }}
      className={`group relative border flex gap-1 transition-shadow ${dropTarget ? 'ring-2 ring-cyan-300 shadow-[0_0_24px_color-mix(in_srgb,var(--acc-org,#67e8f9)_35%,transparent)]' : ''} ${epic ? `rounded-xl p-3 pl-1.5 shadow-[0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.7))] border-l-4 ${CATS[card.cat].note} ${CATS[card.cat].edge}` : `rounded-xl p-2 pl-1 border-l-2 border-white/[0.07] bg-gradient-to-b from-white/[0.06] to-white/[0.03] hover:from-white/[0.08] ${CATS[card.cat].edge}`}`}
    >
      <button
        onPointerDown={e => { e.preventDefault(); controls.start(e); }}
        aria-label="Drag card" title="Drag"
        className="shrink-0 self-start py-0.5 text-zinc-500! hover:text-zinc-200! cursor-grab touch-none"
      ><GripVertical size={16} /></button>
      <div className="min-w-0 flex-1 flex flex-col gap-2">
        <div className="flex items-start gap-2">
        {epic && <button onClick={() => setEpicDone(card.id, !card.done, onToggleTask)} aria-label={card.done ? 'Mark epic open' : 'Mark epic done'} title={card.done ? 'Reopen the epic' : 'Complete the epic and all its subtasks'}
          className={`mt-0.5 h-[18px] w-[18px] shrink-0 rounded-full border-[1.5px] border-cyan-300/70 grid place-items-center ${card.done ? 'bg-cyan-300 text-[var(--on-accent,#000)]!' : 'hover:bg-cyan-300/15'}`}>{card.done && <Check size={12} strokeWidth={3} />}</button>}
        <div className="min-w-0 flex-1">
        {edit
          ? <textarea autoFocus rows={3} className={`${field} !py-1.5 resize-none`} value={text} onChange={e => setText(e.target.value)} onBlur={commit}
              onKeyDown={e => { if (e.key === 'Escape') { setText(card.text); setEdit(false); } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} />
          : <div onClick={() => { setText(card.text); setEdit(true); }} className={`break-words whitespace-pre-wrap cursor-text ${epic ? 'text-[15px] font-semibold' : 'text-[13px]'} ${(linked && task?.done) || (epic && card.done) ? 'line-through text-zinc-500' : epic ? 'text-white' : 'text-zinc-300'}`}>{epic && <Layers size={13} className="inline -mt-0.5 mr-1.5 text-cyan-300" aria-hidden />}{card.text}</div>}
        </div>
        </div>
        {canDue && editDue && (
          <div className="flex items-center gap-2 -mt-0.5">
            <input autoFocus type="date" aria-label="Due date" className={`${field} !py-1 !w-auto !text-[12px]`} value={due} onChange={e => setDue(e.target.value)} onBlur={() => setEditDue(false)} onKeyDown={e => { if (e.key === 'Escape' || e.key === 'Enter') setEditDue(false); }} />
            {due && <button onMouseDown={e => { e.preventDefault(); setDue(''); setEditDue(false); }} className="text-[11px] text-zinc-400! hover:text-red-400!">Clear</button>}
          </div>
        )}
        {canDue && !editDue && due && (
          <button onClick={() => setEditDue(true)} title="Change due date" className={`self-start inline-flex items-center gap-1 text-[11px] -mt-0.5 hover:text-white! ${overdue ? 'text-red-400!' : 'text-zinc-400!'}`}><CalendarDays size={12} />{overdue ? 'Overdue · ' : 'Due '}{due.slice(5)}</button>
        )}
        {epic && epicTasks.length > 0 && (
          <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><motion.div className="h-full bg-cyan-300 rounded-full" initial={false} animate={{ width: `${doneCount / epicTasks.length * 100}%` }} transition={{ duration: 0.3 }} /></div>
        )}
        {restorable && <button onClick={() => restoreEpic(card.id)} title="This was an epic. Put it back together with the subtasks it had (offered for 24 hours)" className="self-start inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[11px] text-cyan-200! hover:text-white!"><Undo2 size={11} />Restore epic</button>}
        <div className={`flex items-center gap-x-2 gap-y-1 flex-wrap ${epic || tracking ? '' : 'opacity-50 group-hover:opacity-100 focus-within:opacity-100 transition-opacity'}`}>
          <button onClick={() => setActivityCat({ taskId: task ? card.taskId : card.id }, NEXT_CAT[card.cat])} title={`${CATS[card.cat].label} (click to change; also changes its time entries)`} aria-label={`Category: ${CATS[card.cat].label}`} className="p-0.5"><span className={`block h-2.5 w-2.5 rounded-full ${CATS[card.cat].dot}`} /></button>
          {epic ? null : linked
            ? <button onClick={() => onTake()} title="Remove from task list (deletes the task)" className="inline-flex items-center gap-1 text-[11px] text-cyan-300!"><ListChecks size={13} />{task?.done ? 'Task done' : 'On task list'}</button>
            : <button onClick={() => onPut()} title="Add to the task list" className="inline-flex items-center gap-1 text-[11px] text-zinc-400! hover:text-cyan-300!"><ListPlus size={13} />To tasks</button>}
          {canDue && !due && !editDue && <button onClick={() => setEditDue(true)} title="Set a due date" aria-label="Set due date" className="inline-flex items-center gap-1 text-[11px] text-zinc-400! hover:text-white!"><CalendarDays size={12} />Due</button>}
          {task && !task.done && !task.epicId && <button onClick={() => { const k = Object.keys(REPEATS) as Repeat[]; const i = task.repeat ? k.indexOf(task.repeat) : -1; setTaskRepeat(task, i + 1 < k.length ? k[i + 1] : undefined); }} title="Repeat: click to cycle (manage them in the Recurring tab). A new one is made each day it is due." className={`inline-flex items-center gap-1 text-[11px] hover:text-white! ${task.repeat ? 'text-cyan-300!' : 'text-zinc-400!'}`}><Repeat2 size={12} />{task.repeat ? REPEATS[task.repeat] : 'Repeat'}</button>}
          {!restorable && <button onClick={() => { if (epic) onSplit(); else convertToEpic(card.id); }} title={epic ? 'Turn into a task (its subtasks become separate tasks)' : 'Turn into an epic (it leaves the Tasks page; its subtasks stay there under it)'}
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[11px] ${epic ? 'border-cyan-300/25 bg-cyan-300/10 text-cyan-200!' : 'border-white/[0.1] text-zinc-400! hover:text-white!'}`}><Layers size={11} />{epic ? 'Epic' : '→ Epic'}</button>}
          {epic && (
            <button onClick={() => setOpen(o => !o)} aria-expanded={open} title="Subtasks" className="inline-flex items-center gap-0.5 text-[11px] text-zinc-400! hover:text-white!">
              {epicTasks.length ? `${doneCount}/${epicTasks.length}` : 'Subtasks'}<ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
          <button onClick={onTrack} title={tracking && running ? 'Pause the timer' : 'Track time on this card'} aria-label="Track time"
            className={`inline-flex items-center gap-1 text-[11px] ${tracking && running ? 'text-cyan-300!' : 'text-zinc-400! hover:text-cyan-300!'}`}>
            {tracking && running ? <Pause size={12} /> : <Play size={12} />}{logged > 0 ? fmtDur(logged) : 'Track'}
          </button>
          {tracking && <StopSave onStop={onStop} size={9} />}
          {task && <PtsBadge t={task} className="ml-auto" />}
          <button onClick={onDelete} aria-label="Delete card" title={task && !task.done ? 'Delete the card and its task' : 'Delete the card'} className={`${task ? '' : 'ml-auto '}text-zinc-500! hover:text-red-400! p-0.5`}><X size={13} /></button>
        </div>
        <AnimatePresence initial={false}>
          {open && epic && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
              <div className="flex flex-col gap-1 pt-1.5 border-t border-white/[0.07]">
                {epicTasks.map(x => (
                  <SubRow key={x.id} x={x} logged={loggedBy[x.id] || 0} active={trackingId === x.id} running={running}
                    onToggle={() => onToggleTask(x)} onTrack={() => onTrackTask(x)} onStop={onStop} />
                ))}
                <form onSubmit={addSub}><input className={`${field} !py-1 !text-[13px]`} placeholder="Add subtask…" autoComplete="off" value={subText} onChange={e => setSubText(e.target.value)} /></form>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

// A subtask is a normal task shown inside its epic: tick, rename, category, due date, track, delete.
// In the Claude backlog epic it also has notes and a state: the nightly run only builds tasks marked ready.
function SubRow({ x, logged, active, running, onToggle, onTrack, onStop }: { x: Task; logged: number; active: boolean; running: boolean; onToggle: () => void; onTrack: () => void; onStop: () => void }) {
  const tracking = active && running;   // `active` alone means the timer is on this subtask but paused
  const [editName, setEditName] = useState(false);
  const [val, setVal] = useState(x.title);
  const [editDue, setEditDue] = useState(false);
  const backlog = x.epicId === CLAUDE_EPIC;
  const [notes, setNotes] = useState<string | null>(null);   // the text being edited; null while the notes are closed
  // Only a real edit is written, and only when leaving the box, so notes Claude adds meanwhile are not overwritten by opening it
  const saveNotes = () => { if (notes !== null && notes.trim() !== (x.notes ?? '')) saveTask({ ...x, notes: notes.trim() }); };
  const overdue = !!x.due && !x.done && x.due < new Date().toLocaleDateString('en-CA');
  return (
    <div className="flex items-start gap-1.5 text-[13px]">
      <button onClick={onToggle} aria-label={x.done ? 'Mark open' : 'Mark done'} title={x.missed ? 'Not done. Click to reopen' : undefined} className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-[1.5px] grid place-items-center ${x.missed ? 'border-red-400/60 text-red-300!' : x.done ? 'bg-cyan-300 border-cyan-300 text-[var(--on-accent,#000)]!' : 'border-zinc-500 hover:border-cyan-300 hover:bg-cyan-300/15'}`}>{x.missed ? <X size={10} strokeWidth={3} /> : x.done && <Check size={11} strokeWidth={3} />}</button>
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        {editName
          ? <input autoFocus aria-label="Subtask name" className={`${field} !py-0.5 !text-[13px]`} value={val} onChange={e => setVal(e.target.value)}
              onBlur={() => { setEditName(false); renameTask(x.id, val); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setVal(x.title); setEditName(false); } }} />
          : <span onClick={() => { setVal(x.title); setEditName(true); }} title="Click to rename" className={`break-words cursor-text ${x.missed ? 'text-zinc-400' : x.done ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>{x.title}</span>}
        <div className="flex items-center gap-2.5 text-[11px] text-zinc-400 flex-wrap">
          <button onClick={() => setActivityCat({ taskId: x.id }, NEXT_CAT[x.cat])} title={`${CATS[x.cat].label} (click to change)`} aria-label={`Category: ${CATS[x.cat].label}`} className="p-0.5"><span className={`block h-2 w-2 rounded-full ${CATS[x.cat].dot}`} /></button>
          {editDue
            ? <input autoFocus type="date" aria-label="Due date" className={`${field} !py-0.5 !w-auto !text-[11px]`} value={x.due} onChange={e => saveTask({ ...x, due: e.target.value })} onBlur={() => setEditDue(false)} onKeyDown={e => { if (e.key === 'Escape' || e.key === 'Enter') setEditDue(false); }} />
            : <button onClick={() => setEditDue(true)} title="Change due date" className={`inline-flex items-center gap-1 text-[11px] hover:text-white! ${overdue ? 'text-red-400!' : 'text-zinc-400!'}`}><CalendarDays size={11} />{x.due ? `${overdue ? 'Overdue · ' : ''}${x.due.slice(5)}` : 'Due'}</button>}
          {!x.done && (
            <button onClick={onTrack} aria-label="Track time" title={tracking ? 'Pause the timer' : 'Track time on this subtask'} className={`inline-flex items-center gap-1 text-[11px] ${tracking ? 'text-cyan-300!' : 'text-zinc-400! hover:text-cyan-300!'}`}>
              {tracking ? <Pause size={11} /> : <Play size={11} />}{logged > 0 ? fmtDur(logged) : 'Track'}
            </button>
          )}
          {active && <StopSave onStop={onStop} size={8} />}
          {x.missed && <span className="text-red-300/80">Not done</span>}
          {x.done && logged > 0 && <span>{fmtDur(logged)}</span>}
          {backlog && <button onClick={() => { if (notes === null) setNotes(x.notes ?? ''); else { saveNotes(); setNotes(null); } }} aria-expanded={notes !== null} title={x.notes || 'Add notes'} className={`inline-flex items-center gap-1 text-[11px] hover:text-white! ${x.notes ? 'text-cyan-300!' : 'text-zinc-400!'}`}><StickyNote size={11} />Notes</button>}
          {backlog && !x.done && !x.repeat && (x.claude === 'pr_open'
            ? <span title="Claude opened a pull request. The link is in the notes." className={`${stageChip} border-cyan-300/25 bg-cyan-300/10 text-cyan-200`}><Sparkles size={10} />PR open</span>
            : <button onClick={() => saveTask({ ...x, claude: x.claude === 'ready' ? undefined : 'ready' })} aria-pressed={x.claude === 'ready'}
                title={x.claude === 'ready' ? 'Claude may build this in its nightly run. Click to take it back.' : x.claude === 'needs_answer' ? 'Claude left questions in the notes. Answer there, then click to let it build this.' : 'Let Claude build this in its nightly run'}
                className={`${stageChip} ${x.claude === 'ready' ? 'border-violet-300/40 bg-violet-300/15 text-violet-200!' : x.claude === 'needs_answer' ? 'border-gold-400/40 bg-gold-400/15 text-gold-400!' : 'border-white/[0.1] text-zinc-400! hover:text-white!'}`}><Sparkles size={10} />{x.claude === 'ready' ? 'Ready' : x.claude === 'needs_answer' ? 'Needs answer' : 'Ready?'}</button>
          )}
          <PtsBadge t={x} />
        </div>
        {backlog && notes !== null && <textarea autoFocus rows={4} maxLength={MAX_NOTES} aria-label="Notes" placeholder="What is wrong or wanted, and what does done look like?" className={`${field} !py-1.5 !text-[13px] mt-1 resize-y`} value={notes} onChange={e => setNotes(e.target.value)} onBlur={saveNotes} />}
      </div>
      <button onClick={() => detachSubtask(x.id)} aria-label="Make a free task" title="Take out of the epic (becomes a free task)" className="text-zinc-600! hover:text-cyan-300! shrink-0 mt-0.5"><Unlink size={12} /></button>
      <button onClick={() => { if (logged >= 60000 && !confirm(`Delete “${x.title}”? Its ${fmtDur(logged)} of tracked time stays in Stats but will no longer be listed under it.`)) return; removeTask(x.id); }} aria-label="Delete subtask" title="Delete (it is also a task)" className="text-zinc-600! hover:text-red-400! shrink-0 mt-0.5"><X size={12} /></button>
    </div>
  );
}
