import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Play, Pause, Square, X, Check, Minimize2, Maximize2, KanbanSquare, CloudOff, RefreshCw, Download, Layers, Repeat2, PictureInPicture2, ChevronLeft, ChevronRight } from 'lucide-react';
import { BoardTab } from './TrackBoard';
import { RecurringTab } from './TrackRecurring';
import { PtsBadge, PtsPicker } from './TrackPoints';
import { ThemeLink } from '../components/ThemeLink';
import { TripLink } from '../components/shopkit';
import { ACC, Big, fade, num } from '../components/appkit';
import {
  Cat, NEXT_CAT, MIN_ENTRY_MS, MIN_LISTED_MS, setActivityCat, Task, Entry, Segment, TrackState, useTrack, useTrackSync, startSync, syncNow,
  saveTask, earnedPts, REPEATS, Repeat, setTaskRepeat, markNotDone, addSeries, saveOuting, linkOuting, Outing, Card, isEpic, setEpicDone, renameTask, toggleTaskDone, migrateSubs, convertTaskToEpic, removeTask, saveEntry, removeEntry, saveTimer, saveSettings, uid,
  isPastRepeatDay, isReallyDone,
} from '../lib/trackStore';

// Organizer at /app/time (alias /app/organizer; for people with the organizer section, see components/Gate.tsx; /track redirects here). Tasks with story points, a calendar, and a running
// timer, all tagged Work / Learning / Personal. Points are earned by completing pointed tasks; time adds up per activity (not a reward). Optional focus blocks remind you when a block ends
// while the clock keeps counting. Data syncs through lib/trackStore.ts.

const CATS: Record<Cat, { label: string; dot: string; text: string; ring: string; bar: string; chipOn: string }> = {
  work:  { label: 'Work',     dot: 'bg-sky-400',     text: 'text-sky-300',     ring: 'border-sky-400',     bar: 'bg-sky-400',     chipOn: 'border-sky-400 bg-sky-400/15 text-white!' },
  learn: { label: 'Learning', dot: 'bg-gold-400',   text: 'text-gold-300',   ring: 'border-gold-400',   bar: 'bg-gold-400',   chipOn: 'border-gold-400 bg-gold-400/15 text-white!' },
  life:  { label: 'Personal', dot: 'bg-mint-400', text: 'text-mint-300', ring: 'border-mint-400', bar: 'bg-mint-400', chipOn: 'border-mint-400 bg-mint-400/15 text-white!' },
};
const CAT_KEYS = Object.keys(CATS) as Cat[];

// Hub look (see components/appkit.tsx): glass cards with a hairline border, soft gradient and a cyan glow in the corner.
// `glass` is a class string (not appkit's Glass) because the main card is itself a flex column that panes scroll inside.
const glass = 'relative isolate overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[var(--card-hi,color-mix(in_oklab,var(--color-white)_6%,transparent))] to-[var(--card-lo,color-mix(in_oklab,var(--color-white)_1.5%,transparent))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.6))]';
const card = `${glass} p-4 sm:p-5`;
// Accent glow, painted under the card's content (the card is `isolate`, the glow sits at -z-10)
const Glow = ({ color = ACC.org }: { color?: string }) => <div aria-hidden className="pointer-events-none absolute -z-10 -top-24 -right-20 h-56 w-56 rounded-full opacity-[0.16] blur-3xl" style={{ background: color }} />;
const sub = 'rounded-xl border border-white/[0.06] bg-white/[0.03]';   // inner panel, like the hub's "Today by category"
const field = 'w-full min-w-0 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-300/60 [&>option]:bg-[var(--raise,#17181b)]';
const btn = 'rounded-lg border border-white/[0.08] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-zinc-100! hover:bg-white/10 disabled:opacity-40 disabled:cursor-default transition-colors';
const btnPrimary = 'rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-[var(--on-accent,#000)]! hover:bg-cyan-200 disabled:opacity-40 disabled:cursor-default transition-colors';
const label = 'text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500';
// Section heading: small uppercase label with a pill count (instead of the site's big h2)
const Head = ({ children, n, className = '' }: { children: React.ReactNode; n?: number; className?: string }) => (
  <div className={`flex items-center gap-2 ${className}`}><span className={label}>{children}</span>{n !== undefined && <span className="rounded-full bg-white/[0.06] px-1.5 text-[11px] leading-[18px] text-zinc-400" style={num}>{n}</span>}</div>
);
const iconBtn = 'rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-zinc-400! hover:text-white! hover:bg-white/[0.08] transition-colors';

// ---------- helpers ----------
const pad = (n: number) => String(n).padStart(2, '0');
const dkey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dkey(new Date());
const fmtHMS = (ms: number) => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
const fmtMS = (ms: number) => { const s = Math.floor(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const fmtDur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
const entryMs = (e: Entry) => e.end - e.start;
// An activity is a linked task, or a free-text label. Time adds up per activity across sessions.
const keyOf = (taskId: string | null | undefined, note: string | undefined) =>
  taskId ? taskId : 'n:' + ((note || '').trim().toLowerCase() || 'untitled');

const elapsed = (seg: Segment | null, at: number) => (seg ? seg.acc + (seg.since ? at - seg.since : 0) : 0);
const blockMsOf = (b: { acc: number; since: number | null }, at: number) => b.acc + (b.since ? at - b.since : 0);
const blockRun = (b: { acc: number; since: number | null }, on: boolean) =>
  on ? (b.since ? b : { acc: b.acc, since: Date.now() }) : (b.since ? { acc: b.acc + Date.now() - b.since, since: null } : b);

// ---------- alerts: sound + browser notification ----------
let ac: AudioContext | null = null;
function unlock() {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ac ??= new AC();
    if (ac.state === 'suspended') void ac.resume();
  } catch { /* no audio */ }
}
// level 1 is a gentle double beep; 2 and 3 get more beeps, higher and louder, so they cut through deep work
const BEEPS: Record<1 | 2 | 3, { at: number[]; hz: number; vol: number }> = {
  1: { at: [0, 0.35], hz: 880, vol: 0.25 },
  2: { at: [0, 0.3, 0.6, 0.9], hz: 1000, vol: 0.5 },
  3: { at: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75], hz: 1200, vol: 0.9 },
};
function beep(level: 1 | 2 | 3 = 1) {
  try {
    if (!ac) return;
    const c = ac, b = BEEPS[level];
    b.at.forEach(d => {
      const o = c.createOscillator(), g = c.createGain();
      o.connect(g); g.connect(c.destination); o.frequency.value = b.hz;
      const t = c.currentTime + d;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(b.vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.start(t); o.stop(t + 0.22);
    });
  } catch { /* ignore */ }
}
function askPermission() {
  try { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* ignore */ }
}

// A block alert nags in 3 steps (1 min apart). If none of its buttons is clicked, tracking stops 1 minute after the third.
interface AlertInfo { title: string; body: string; kind: 'block' | 'break' | 'stopped'; endedAt?: number; level?: 1 | 2 | 3 }
const NAG_STEP = 60000, NAG_STOP = 180000;
interface Sel { cat: Cat; taskId: string | null; note: string }

// Pomodoro ring: the part of the focus block still left. Empty ring = block over.
function Ring({ left, total, size = 64, color = 'var(--acc-org,#67e8f9)', track = 'color-mix(in srgb, var(--color-white,#fff) 8%, transparent)', text = 'var(--color-white,#fff)' }: { left: number; total: number; size?: number; color?: string; track?: string; text?: string }) {
  const r = size / 2 - 4, c = 2 * Math.PI * r, f = total ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }} role="img" aria-label={`${fmtMS(Math.max(0, left))} left in this block`}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={5} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} style={{ transition: 'stroke-dashoffset 0.5s linear' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: size * 0.21, fontWeight: 600, color: text, fontVariantNumeric: 'tabular-nums' }}>{fmtMS(Math.max(0, left))}</div>
    </div>
  );
}

export function TrackPage() {
  useEffect(() => startSync({ hasOrganizer: true }), []);

  return <Tracker />;
}

// Wide screens get the animated side-by-side layout; narrow ones stack and simply hide the timer on Board
const useWide = () => {
  const q = '(min-width: 1024px)';
  const [w, setW] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q); const f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return w;
};
const LEVEL_PTS = 50;   // story points per level
const SLIDE = { duration: 0.32, ease: [0.4, 0, 0.2, 1] as const };

export function Tracker() {
  const s = useTrack();
  const sync = useTrackSync();
  const sRef = useRef(s);
  sRef.current = s;

  const [, setNow] = useState(Date.now());
  const [tab, setTab] = useState<'tasks' | 'rep' | 'board' | 'cal' | 'stats'>('tasks');
  // `view` is the tab on screen: it follows `tab` only after the old content has faded out, so the layout never jumps mid-fade
  const [view, setView] = useState<'tasks' | 'rep' | 'board' | 'cal' | 'stats'>('tasks');
  const [leaving, setLeaving] = useState(false);     // old content is fading out
  const viewRef = useRef(view); viewRef.current = view;
  const swapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (swapTimer.current) clearTimeout(swapTimer.current); }, []);
  // Switch tab: fade the old content out, swap, fade the new one in. The content is never unmounted mid-way,
  // and every click resets the timer, so clicking fast always ends on the last tab you clicked.
  const goTab = (k: 'tasks' | 'rep' | 'board' | 'cal' | 'stats') => {
    setTab(k);
    if (swapTimer.current) clearTimeout(swapTimer.current);
    if (k === viewRef.current) { setLeaving(false); return; }          // back to what is already on screen
    setLeaving(true);
    swapTimer.current = setTimeout(() => { const full = (v: string) => v === 'board' || v === 'cal'; setShifting(full(k) !== full(viewRef.current)); setView(k); setLeaving(false); }, 140);
  };
  const [shifting, setShifting] = useState(false);   // the layout is about to change: let the card finish growing before its content fades in
  const wide = useWide();
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('track_mini') === '1'; } catch { return false; } });
  const [sel, setSel] = useState<Sel>({ cat: 'learn', taskId: null, note: '' });
  const [alert, setAlert] = useState<AlertInfo | null>(null);

  // "Install as an app": Chrome and Edge offer it once the page has a manifest and a service worker
  const [installEvt, setInstallEvt] = useState<any>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvt(e); };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  const install = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try { await installEvt.userChoice; } catch { /* ignore */ }
    setInstallEvt(null);
  };

  const timerDoc = s.timer;
  const seg = timerDoc.timer;
  const running = !!seg?.since;
  const cur: Sel = seg ? { cat: seg.cat, taskId: seg.taskId, note: seg.note } : sel;
  const tasks = useMemo(() => Object.values(s.tasks), [s.tasks]);
  const entries = useMemo(() => Object.values(s.entries), [s.entries]);
  const taskTitle = (id: string | null | undefined) => (id ? s.tasks[id]?.title : undefined);
  const labelOf = (taskId: string | null | undefined, note: string | undefined) => taskTitle(taskId) || (note || '').trim() || 'Untitled activity';

  // The note box follows the running activity (including when another device switches it)
  const [noteText, setNoteText] = useState('');
  const segKey = seg ? keyOf(seg.taskId, seg.note) : '';
  useEffect(() => { if (seg) setNoteText(seg.note); }, [segKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- tick: clock, block end, break end, tab title ----
  const alertRef = useRef(alert);
  alertRef.current = alert;
  const autoStopRef = useRef<(endedAt: number) => void>(() => {});
  useEffect(() => {
    const id = setInterval(() => {
      const cs = sRef.current, at = Date.now();
      setNow(at);
      const doc = cs.timer, fm = cs.settings.focus * 60000;
      const lbl = (() => { const sg = doc.timer; if (!sg) return 'your activity'; const t = sg.taskId ? cs.tasks[sg.taskId]?.title : ''; return t || sg.note || 'Untitled activity'; })();
      if (fm && doc.block.since && blockMsOf(doc.block, at) >= fm) {
        const n = (cs.settings.days[today()] || 0) + 1;
        saveTimer({ block: { acc: 0, since: at } });
        saveSettings({ days: { ...cs.settings.days, [today()]: n } });
        notify({ title: `${cs.settings.focus}-minute block done`, body: `Block ${n} today. You are on: ${lbl}. Click Keep going or take a ${cs.settings.brk} minute break, or tracking stops in 3 minutes.`, kind: 'block', endedAt: at, level: 1 });
      }
      const al = alertRef.current;
      if (al?.kind === 'block' && al.endedAt) {
        const wait = at - al.endedAt;
        if (!doc.timer?.since) setAlert(null);                                  // paused or stopped elsewhere: nothing left to nag about
        else if (wait >= NAG_STOP) autoStopRef.current(al.endedAt);
        else {
          const level = (wait >= 2 * NAG_STEP ? 3 : wait >= NAG_STEP ? 2 : 1) as 1 | 2 | 3;
          if (level !== al.level) notify({ ...al, level, title: level === 3 ? 'Last warning: tracking stops soon' : 'Still there? Tracking is running', body: `Your ${cs.settings.focus}-minute block ended. Tracking on ${lbl} stops automatically unless you respond.` });
        }
      }
      if (doc.brk && at >= doc.brk.until) {
        saveTimer({ brk: null });
        notify({ title: 'Break over', body: 'Time to get back to it.', kind: 'break' });
      }
      const sg = doc.timer;
      const base = sg?.since ? `${fmtHMS(elapsed(sg, at))} · Organizer` : 'Organizer';
      document.title = alertRef.current && Math.floor(at / 1000) % 2 ? `⏰ ${alertRef.current.title}` : base;
    }, 1000);
    return () => { clearInterval(id); document.title = 'Organizer'; };
  }, []);
  function notify(a: AlertInfo) {
    setAlert(a); beep(a.level ?? 1);
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(a.title, { body: a.body, tag: 'timetracker', renotify: true, requireInteraction: a.kind === 'block' } as NotificationOptions);
        n.onclick = () => { window.focus(); n.close(); };
      }
    } catch { /* ignore */ }
  }

  // ---- per-activity totals ----
  const activityTotals = (key: string) => {
    let all = 0, td = 0;
    for (const e of entries) if (keyOf(e.taskId, e.note) === key) { const m = entryMs(e); all += m; if (dkey(new Date(e.start)) === today()) td += m; }
    return { all, td };
  };

  // ---- timer actions ----
  const commitSeg = (sg: Segment | null) => {
    if (!sg) return;
    // A paused stretch ends when it was paused, not when Stop is pressed (days later it would land on the wrong day).
    // Older pauses (and the phone's) have no pausedAt: the timer doc was last written then, so use that.
    const end = sg.since ? Date.now() : Math.min(Date.now(), sg.pausedAt ?? (sRef.current.timer.updatedAt || Date.now()));
    const ms = elapsed(sg, end);
    if (ms >= MIN_ENTRY_MS) { saveEntry({ id: uid(), start: end - ms, end, cat: sg.cat, taskId: sg.taskId || null, note: labelOf(sg.taskId, sg.note) }); }
  };
  // Pivot to another activity. If the timer was running, the new activity starts running right away.
  const switchTo = (next: Sel, start = false) => {
    const was = running;
    if (alert?.kind === 'block') setAlert(null);
    commitSeg(seg);
    setSel(next); setNoteText(next.note);
    if (was || start) saveTimer({ timer: { acc: 0, since: Date.now(), cat: next.cat, taskId: next.taskId, note: next.note }, block: blockRun(timerDoc.block, true), brk: null });
    else if (seg || timerDoc.brk) saveTimer({ timer: null, brk: null });
  };
  const startPause = () => {
    unlock(); askPermission(); setAlert(null);
    if (!seg) {
      const note = (noteText.trim() || labelOf(sel.taskId, '')).trim();
      saveTimer({ timer: { acc: 0, since: Date.now(), cat: sel.cat, taskId: sel.taskId, note: sel.taskId ? labelOf(sel.taskId, '') : note }, block: blockRun(timerDoc.block, true), brk: null });
    } else if (seg.since) {
      saveTimer({ timer: { ...seg, acc: seg.acc + Date.now() - seg.since, since: null, pausedAt: Date.now() }, block: blockRun(timerDoc.block, false) });
    } else {
      saveTimer({ timer: { ...seg, since: Date.now(), pausedAt: undefined }, block: blockRun(timerDoc.block, true), brk: null });
    }
  };
  const stop = () => {
    commitSeg(seg);
    saveTimer({ timer: null, block: { acc: 0, since: null }, brk: null });
    setAlert(null); setSel(p => ({ ...p, taskId: null, note: '' })); setNoteText('');
  };
  // Nobody answered the block alerts: save the time up to when the block ended (not the idle minutes after) and stop
  autoStopRef.current = (endedAt: number) => {
    const sg = sRef.current.timer.timer;
    if (!sg?.since) { setAlert(null); return; }
    const ms = Math.max(0, elapsed(sg, endedAt));
    const note = labelOf(sg.taskId, sg.note);
    if (ms >= MIN_ENTRY_MS) saveEntry({ id: uid(), start: endedAt - ms, end: endedAt, cat: sg.cat, taskId: sg.taskId || null, note });
    saveTimer({ timer: null, block: { acc: 0, since: null }, brk: null });
    setSel(p => ({ ...p, taskId: null, note: '' })); setNoteText('');
    const hm = new Date(endedAt); 
    notify({ title: 'Tracking stopped', body: `No response, so ${note} was saved and stopped at ${pad(hm.getHours())}:${pad(hm.getMinutes())} (${fmtDur(ms)}).`, kind: 'stopped' });
  };
  const takeBreak = () => {
    unlock();
    saveTimer({ timer: seg && seg.since ? { ...seg, acc: seg.acc + Date.now() - seg.since, since: null, pausedAt: Date.now() } : seg, block: { acc: 0, since: null }, brk: { until: Date.now() + s.settings.brk * 60000 } });
    setAlert(null);
  };
  const resumeFromBreak = () => {
    unlock();
    if (seg && !seg.since) saveTimer({ timer: { ...seg, since: Date.now() }, block: blockRun(timerDoc.block, true) });
    setAlert(null);
  };

  const pickCat = (cat: Cat) => {
    if (seg) { if (seg.cat !== cat) switchTo({ cat, taskId: seg.taskId, note: seg.note }); }
    else setSel(p => ({ ...p, cat }));
  };
  const pickTask = (id: string) => {
    const t = id ? s.tasks[id] : undefined;
    const cat = t ? t.cat : cur.cat;
    const note = t ? t.title : noteText.trim();
    if (seg) switchTo({ cat, taskId: id || null, note });
    else { setSel({ cat, taskId: id || null, note }); setNoteText(note); }
  };
  const commitNote = () => {
    const note = noteText.trim();
    if (!seg) { setSel(p => ({ ...p, note })); return; }
    if (seg.taskId) { if (note !== seg.note) saveTimer({ timer: { ...seg, note } }); return; }
    if (keyOf(null, note) !== keyOf(null, seg.note)) switchTo({ cat: seg.cat, taskId: null, note });
  };
  // Board cards: start tracking the card (or pause if it is already the running activity)
  const trackBoard = (cat: Cat, id: string, title: string) => {
    if (seg?.taskId === id) { startPause(); return; }
    unlock(); askPermission(); switchTo({ cat, taskId: id, note: title }, true);
  };
  const trackTask = (t: Task) => { unlock(); askPermission(); switchTo({ cat: t.cat, taskId: t.id, note: t.title }, true); };

  // ---- derived timer display ----
  const at = Date.now();
  const ms = elapsed(seg, at);
  const brk = timerDoc.brk;
  const stateText = brk ? `On break · ${fmtMS(Math.max(0, brk.until - at))} left` : seg ? `${seg.since ? 'Tracking' : timerDoc.pausedBy === 'phone' ? 'Paused by phone' : 'Paused'} · ${CATS[seg.cat].label}` : 'Ready';
  const curKey = keyOf(cur.taskId, seg ? cur.note : noteText.trim() || cur.note);
  const hasActivity = !!(cur.taskId || (seg ? cur.note : noteText.trim()));
  const tot = activityTotals(curKey);
  const fm = s.settings.focus * 60000;
  const bm = blockMsOf(timerDoc.block, at);
  const blocksToday = s.settings.days[today()] || 0;
  const openTasks = tasks.filter(t => !t.done);
  const recent = useMemo(() => [...new Set(entries.map(e => e.note).filter(Boolean))].slice(-30), [entries]);

  // ---- points ----
  // Story points: completing a pointed task earns its points (on the day it was done). Tracked time is not a reward.
  const points = tasks.reduce((a, t) => a + earnedPts(t), 0);
  const level = Math.floor(points / LEVEL_PTS) + 1, into = points % LEVEL_PTS;
  const doneTodayList = tasks.filter(t => t.done && !t.missed && t.doneAt && dkey(new Date(t.doneAt)) === today());
  const doneToday = doneTodayList.length;
  const ptsToday = doneTodayList.reduce((a, t) => a + earnedPts(t), 0);

  const toggleMini = () => setMini(m => { const n = !m; try { localStorage.setItem('track_mini', n ? '1' : '0'); } catch { /* ignore */ } return n; });
  // Ticking a task done while the timer is on it (running or paused) stops the timer and saves the time to that task
  const toggleDone = (t: Task) => { if (!t.done && seg?.taskId === t.id) stop(); toggleTaskDone(t); };
  const epicOf = (t: Task) => (t.epicId ? s.cards[t.epicId]?.text.split('\n')[0] : undefined);
  useEffect(() => { migrateSubs(); }, []);       // old in-card subtasks become real tasks

  // ---- floating timer (Document Picture-in-Picture, Chrome/Edge) ----
  // Always-on-top mini window with the running activity. "Float" button opens it; with auto on, it also opens by itself when
  // you switch away from this tab (browser permitting) and closes when you come back.
  const [pip, setPip] = useState<Window | null>(null);
  const pipRef = useRef<Window | null>(null);
  const pipAuto = useRef(false);
  const [floatOn, setFloatOn] = useState(() => { try { return localStorage.getItem('track_float') === '1'; } catch { return false; } });
  const pipApi = (window as any).documentPictureInPicture as { requestWindow: (o: object) => Promise<Window> } | undefined;
  const openPip = async (auto: boolean) => {
    if (!pipApi || pipRef.current) return;
    try {
      const w = await pipApi.requestWindow({ width: 380, height: 120 });
      if (pipRef.current) { w.close(); return; }
      for (const sh of Array.from(document.styleSheets)) {
        try { const st = w.document.createElement('style'); st.textContent = Array.from(sh.cssRules).map(r => r.cssText).join('\n'); w.document.head.appendChild(st); } catch { /* cross-origin sheet */ }
      }
      w.document.body.style.cssText = 'margin:0;background:#141518;color:#fff;font-family:system-ui,sans-serif';
      pipAuto.current = auto; pipRef.current = w; setPip(w);
      w.addEventListener('pagehide', () => { pipRef.current = null; setPip(null); });
    } catch { /* needs a click or a tab switch the browser accepts */ }
  };
  const closePip = () => { pipRef.current?.close(); pipRef.current = null; setPip(null); };
  const seenRunning = useRef(false);
  seenRunning.current = !!seg;
  useEffect(() => {
    if (!pipApi || !floatOn) return;
    const away = () => { if (document.visibilityState === 'hidden' && seenRunning.current) void openPip(true); else if (document.visibilityState === 'visible' && pipAuto.current) closePip(); };
    document.addEventListener('visibilitychange', away);
    try { (navigator as any).mediaSession?.setActionHandler('enterpictureinpicture', () => { if (seenRunning.current) void openPip(true); }); } catch { /* unsupported action */ }
    return () => { document.removeEventListener('visibilitychange', away); try { (navigator as any).mediaSession?.setActionHandler('enterpictureinpicture', null); } catch { /* ignore */ } };
  }, [floatOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { pipRef.current?.close(); }, []);
  const toggleFloat = () => {
    if (pip) { closePip(); return; }
    if (!floatOn) { setFloatOn(true); try { localStorage.setItem('track_float', '1'); } catch { /* ignore */ } }
    void openPip(false);
  };
  const stopFloating = () => { closePip(); setFloatOn(false); try { localStorage.setItem('track_float', '0'); } catch { /* ignore */ } };

  // Board and Calendar use the whole width: the timer column slides away and a compact timer sits in the tab bar
  const board = (view === 'board' || view === 'cal') && !mini;
  const alertBox = alert && (
      <div role="alert" className={`rounded-lg border p-3 flex flex-col gap-2 text-sm ${alert.level === 3 ? 'border-red-400 bg-red-400/15' : alert.level === 2 ? 'border-amber-400 bg-amber-400/10' : 'border-cyan-300/60 bg-cyan-300/10'}`}>
        <b className="text-white">{alert.title}</b>
        <span className="text-zinc-300">{alert.body}</span>
        {alert.kind === 'block' && alert.endedAt && <span className="text-[13px] text-zinc-200" style={num}>Stops in {fmtMS(Math.max(0, alert.endedAt + NAG_STOP - at))}</span>}
        <div className="flex gap-2 flex-wrap">
          {alert.kind === 'stopped' ? (
            <button className={btn} onClick={() => setAlert(null)}>Dismiss</button>
          ) : alert.kind === 'block' ? (
            <><button className={btnPrimary} onClick={takeBreak}>Take {s.settings.brk} min break</button><button className={btn} onClick={() => { unlock(); setAlert(null); }}>Keep going</button></>
          ) : (
            <><button className={btnPrimary} onClick={resumeFromBreak}>Back to it</button><button className={btn} onClick={() => setAlert(null)}>Dismiss</button></>
          )}
        </div>
      </div>
  );

  return (
    <div className={`track-app flex-1 min-h-0 w-full mx-auto p-4 sm:p-6 2xl:px-8 flex flex-col lg:flex-row gap-4 items-start lg:items-stretch lg:gap-0 max-lg:overflow-y-auto lg:overflow-hidden transition-[max-width] duration-[320ms] ease-in-out ${mini ? 'max-w-[340px] !p-4' : 'max-w-[2560px]'}`}>
      {pip && createPortal(
        <div style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#a1a1aa', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{hasActivity ? labelOf(cur.taskId, seg ? cur.note : noteText) : 'Nothing tracking'}</div>
            <div className="font-mono tabular-nums" style={{ fontSize: 34, lineHeight: 1.1, color: running ? '#67e8f9' : '#fff' }}>{fmtHMS(ms)}</div>
            <div style={{ fontSize: 11, color: '#71717a' }}>{brk ? stateText : running ? 'Tracking' : seg ? 'Paused' : 'Ready'}</div>
          </div>
          {fm > 0 && <Ring left={fm - bm} total={fm} size={64} />}
          <button onClick={startPause} aria-label={running ? 'Pause' : seg ? 'Resume' : 'Start'} style={{ background: '#67e8f9', color: '#000', border: 0, borderRadius: 10, padding: 12, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>{running ? <Pause size={20} /> : <Play size={20} />}</button>
        </div>, pip.document.body)}
      {/* Left column: collapses and slides out to the left while the card on the right grows into the space */}
      <motion.aside
        initial={false}
        animate={wide && !mini ? (board ? { width: 0, opacity: 0, x: -50, marginRight: 0 } : { width: 380, opacity: 1, x: 0, marginRight: 16 }) : undefined}
        transition={SLIDE}
        className={`w-full shrink-0 lg:min-h-0 lg:overflow-x-hidden lg:overflow-y-auto app-scroll ${board ? 'max-lg:hidden' : ''}`}>
      <div className={`flex flex-col gap-4 min-w-0 w-full ${mini ? '' : 'lg:w-[380px]'}`}>
        <div className={`${card} flex flex-col gap-3.5`}>
          <Glow />
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-semibold text-white flex items-center gap-2" style={{ margin: 0, fontSize: 18, lineHeight: 1.25, letterSpacing: 'normal', maxWidth: 'none' }}>{!mini && <Link to="/app" className="shell-hide text-zinc-500! hover:text-white! no-underline -ml-1 flex" title="All apps" aria-label="Back to apps"><ChevronLeft size={18} /></Link>}<span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: fade(ACC.org, 12), color: ACC.org }} aria-hidden><KanbanSquare size={17} /></span><span className="text-[15px]">Organizer</span></h1>
            <div className="flex items-center gap-2">
              <SyncPill sync={sync} />
              {installEvt && (
                <button onClick={() => void install()} className="inline-flex items-center gap-1 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[12px] text-cyan-200!" title="Install as an app" aria-label="Install as an app">
                  <Download size={13} />{!mini && 'Install'}
                </button>
              )}
              {pipApi && <button onClick={toggleFloat} onContextMenu={e => { e.preventDefault(); stopFloating(); }} className={`rounded-lg border p-1.5 hover:text-white! transition-colors ${pip || floatOn ? 'border-cyan-300/30 bg-cyan-300/10 text-cyan-300!' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400!'}`} title={pip ? 'Close floating timer' : floatOn ? 'Floating timer is on (opens when you leave this tab). Click to open now, right-click to turn off.' : 'Float the timer above other windows'} aria-label="Floating timer"><PictureInPicture2 size={14} /></button>}
              {!mini && <ThemeLink className="h-7 w-7 rounded-lg!" size={14} />}
              <button onClick={toggleMini} className={iconBtn} title={mini ? 'Full view' : 'Corner mode'} aria-label={mini ? 'Full view' : 'Corner mode'}>
                {mini ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
              </button>
            </div>
          </div>

          {alertBox}

          <div>
            <div className={`${label} flex items-center gap-2`} style={running ? { color: ACC.org } : undefined}>
              {running && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-300 opacity-60" /><span className="relative h-2 w-2 rounded-full bg-cyan-300" /></span>}
              {stateText}
            </div>
            <div className={`font-semibold leading-none tracking-tight mt-2 ${running ? 'text-cyan-300' : seg ? 'text-zinc-400' : 'text-white'} ${mini ? 'text-[44px]' : 'text-[56px]'}`} style={num}>{fmtHMS(ms)}</div>
            <div className="text-[13px] text-zinc-400 mt-1.5 min-h-5 break-words">
              {hasActivity
                ? <><b className="text-zinc-100 font-semibold">{labelOf(cur.taskId, seg ? cur.note : noteText)}</b>: {fmtDur(tot.all + ms)} total · {fmtDur(tot.td + ms)} today</>
                : 'Pick or type an activity to see its total.'}
            </div>
          </div>

          {fm > 0 && (
            <div className={`${sub} flex items-center gap-3.5 p-3`}>
              <Ring left={fm - bm} total={fm} size={72} />
              <div className="flex flex-col gap-0.5 text-[12.5px] text-zinc-400" style={num}>
                <span className="text-zinc-100 font-medium text-[13.5px]">{fmtMS(Math.max(0, fm - bm))} left in this block</span>
                <span>{blocksToday} blocks today · {s.settings.focus} min each</span>
              </div>
            </div>
          )}

          <input
            className={field} placeholder="What are you working on?" autoComplete="off" list="track-recent" enterKeyHint="done"
            value={noteText} onChange={e => setNoteText(e.target.value)} onBlur={commitNote}
            onKeyDown={e => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); } }}
          />
          <datalist id="track-recent">{recent.map(n => <option key={n} value={n} />)}</datalist>

          <div className="flex gap-1.5 flex-wrap">
            {CAT_KEYS.map(k => (
              <button key={k} onClick={() => pickCat(k)} aria-pressed={cur.cat === k}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] transition-colors ${cur.cat === k ? CATS[k].chipOn + ' font-semibold' : 'border-white/[0.08] bg-white/[0.03] text-zinc-300! hover:text-white!'}`}>
                <span className={`h-2 w-2 rounded-full ${CATS[k].dot}`} />{CATS[k].label}
              </button>
            ))}
          </div>

          <select className={field} aria-label="Activity from your tasks" value={cur.taskId && openTasks.some(t => t.id === cur.taskId) ? cur.taskId : ''} onChange={e => pickTask(e.target.value)}>
            <option value="">No linked task</option>
            {openTasks.map(t => { const a = activityTotals(t.id).all; return <option key={t.id} value={t.id}>{t.title}{a ? ` · ${fmtDur(a)}` : ''}</option>; })}
          </select>

          <div className="flex gap-2">
            <button className={`${btnPrimary} flex-1 inline-flex items-center justify-center gap-2`} onClick={startPause}>
              {running ? <><Pause size={15} />Pause</> : <><Play size={15} />{seg ? 'Resume' : 'Start'}</>}
            </button>
            <button className={`${btn} inline-flex items-center gap-2`} onClick={stop} disabled={!seg}><Square size={13} />Stop &amp; save</button>
          </div>

          {!mini && (
            <div className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500">
              <label htmlFor="track-focus" className="text-[11px] font-medium">Block</label>
              <select id="track-focus" className={field} value={s.settings.focus} onChange={e => saveSettings({ focus: +e.target.value })}>
                {[[0, 'Off'], [15, '15 min'], [25, '25 min'], [45, '45 min'], [50, '50 min'], [90, '90 min']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label htmlFor="track-break" className="text-[11px] font-medium">Break</label>
              <select id="track-break" className={field} value={s.settings.brk} onChange={e => saveSettings({ brk: +e.target.value })}>
                {[5, 10, 15, 20].map(v => <option key={v} value={v}>{v} min</option>)}
              </select>
            </div>
          )}
        </div>

        {!mini && (
          <div className={`${card} flex flex-col gap-3`}>
            <Glow />
            <div className="flex items-center"><span className={label}>Points today</span><span className="ml-auto rounded-md border border-cyan-300/25 bg-cyan-300/10 px-1.5 text-[11px] font-medium leading-[18px] text-cyan-200" style={num} title="Story points from completed tasks">Level {level} · {points} pts</span></div>
            <div className="flex items-baseline gap-2"><Big color={ACC.org}>{ptsToday}</Big><span className="text-[12.5px] text-zinc-500" style={num}>pts · {doneToday} done today</span></div>
            <div className="flex flex-col gap-1.5">
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${into / LEVEL_PTS * 100}%`, background: `linear-gradient(90deg, ${fade(ACC.org, 60)}, ${ACC.org})` }} /></div>
              <div className="flex text-[11.5px] text-zinc-500" style={num}><span>Level {level}</span><span className="ml-auto">{LEVEL_PTS - into} pts to level {level + 1}</span></div>
            </div>
          </div>
        )}
      </div>
      </motion.aside>

      {!mini && (
        <main className={`min-w-0 w-full max-lg:shrink-0 lg:flex-1 lg:min-h-0 flex flex-col ${card}`}>
          <Glow />
          {board && alertBox && <div className="mb-3 max-w-[520px]">{alertBox}</div>}
          <div className="flex gap-1 mb-4 items-center shrink-0 max-lg:overflow-x-auto max-lg:overflow-y-hidden [scrollbar-width:none]" role="tablist">
            {([['tasks', 'Tasks'], ['rep', 'Recurring'], ['board', 'Board'], ['cal', 'Calendar'], ['stats', 'Stats']] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => goTab(k)}
                className={`relative shrink-0 rounded-full px-3.5 max-sm:px-3 py-1.5 text-[13.5px] font-medium transition-colors ${tab === k ? 'text-white!' : 'text-zinc-500! hover:text-zinc-200!'}`}>
                {tab === k && <motion.span layoutId="tabline" className="absolute inset-0 -z-10 rounded-full border border-cyan-300/25 bg-cyan-300/10" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}{l}
              </button>
            ))}
            {board && (
              <div className="ml-auto flex items-center gap-2.5 pb-1 text-[13px] text-zinc-400 min-w-0">
                <span className="truncate max-w-[260px]">{hasActivity ? labelOf(cur.taskId, seg ? cur.note : noteText) : 'Nothing tracking'}</span>
                <span className={`text-[17px] font-semibold tracking-tight ${running ? 'text-cyan-300' : 'text-white'}`} style={num}>{fmtHMS(ms)}</span>
                <button onClick={startPause} className="rounded-lg bg-cyan-300 p-1.5 text-[var(--on-accent,#000)]!" aria-label={running ? 'Pause' : seg ? 'Resume' : 'Start'}>{running ? <Pause size={14} /> : <Play size={14} />}</button>
                {seg && <button onClick={stop} className={iconBtn} title="Stop the timer and save the time" aria-label="Stop and save"><Square size={14} fill="currentColor" /></button>}
                <button onClick={toggleMini} className={iconBtn} title="Corner mode" aria-label="Corner mode"><Minimize2 size={14} /></button>
              </div>
            )}
          </div>
          <motion.div key={view} className={`lg:flex-1 lg:min-h-0 ${view === 'board' ? 'lg:flex lg:flex-col' : 'lg:overflow-y-auto lg:pr-1 app-scroll'}`} initial={{ opacity: 0, y: 10 }} animate={leaving ? { opacity: 0, y: -8 } : { opacity: 1, y: 0 }}
            transition={{ duration: leaving ? 0.14 : shifting ? 0.2 : 0.14, delay: leaving ? 0 : shifting ? 0.2 : 0, ease: 'easeOut' }}>
            {view === 'tasks' && <TasksTab tasks={tasks} activityTotals={activityTotals} onToggle={toggleDone} onTrack={trackTask} epicOf={epicOf} />}
            {view === 'rep' && <RecurringTab tasks={tasks} onToggle={toggleDone} />}
            {view === 'board' && <BoardTab onTrack={trackBoard} onStop={stop} onToggleTask={toggleDone} trackingId={seg?.taskId ?? null} running={running} />}
            {view === 'cal' && <CalendarTab tasks={tasks} cards={s.cards} entries={entries} activityTotals={activityTotals} onToggle={toggleDone} onTrack={trackTask} epicOf={epicOf} labelOf={labelOf} />}
            {view === 'stats' && <StatsTab s={s} tasks={tasks} entries={entries} labelOf={labelOf} />}
          </motion.div>
        </main>
      )}
    </div>
  );
}

function SyncPill({ sync }: { sync: ReturnType<typeof useTrackSync> }) {
  if (sync.error) {
    return (
      <button onClick={() => void syncNow()} title={sync.error} className="inline-flex items-center gap-1 rounded-full border border-gold-400/40 px-2 py-0.5 text-[11px] text-gold-300!">
        <CloudOff size={11} />{sync.pending ? `${sync.pending} waiting` : 'Retry'}
      </button>
    );
  }
  if (sync.syncing || sync.pending) {
    return <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><RefreshCw size={11} className="animate-spin" />Syncing</span>;
  }
  return <span className="text-[11px] text-zinc-600">{sync.lastSync ? 'Synced' : ''}</span>;
}

// ---------- tasks ----------
type TotalsFn = (key: string) => { all: number; td: number };

function TaskRow({ t, totals, onToggle, onTrack, epic }: { t: Task; totals: TotalsFn; onToggle: (t: Task) => void; onTrack: (t: Task) => void; epic?: string }) {
  const [editTitle, setEditTitle] = useState(false);
  const [titleVal, setTitleVal] = useState(t.title);
  const logged = totals(t.id).all;
  const due = t.due ? (t.due === today() ? 'Due today' : `Due ${t.due.slice(5)}`) : 'No due date';
  return (
    <div className="flex items-center max-sm:flex-wrap gap-x-3 gap-y-1.5 rounded-xl px-2.5 py-2.5 -mx-2.5 hover:bg-white/[0.035] transition-colors">
      <button onClick={() => onToggle(t)} aria-label={t.done ? 'Mark open' : 'Mark done'} title={t.missed ? 'Not done. Click to reopen' : undefined}
        className={`h-5 w-5 shrink-0 rounded-full border-[1.5px] grid place-items-center transition-colors ${t.missed ? 'border-red-400/60 text-red-300!' : CATS[t.cat].ring} ${t.done && !t.missed ? CATS[t.cat].bar + ' text-[var(--on-accent,#000)]!' : 'hover:bg-white/[0.06]'}`}>
        {t.missed ? <X size={13} strokeWidth={3} /> : t.done && <Check size={14} strokeWidth={3} />}
      </button>
      <div className="flex-1 min-w-0">
        {editTitle
          ? <input autoFocus aria-label="Task name" className={`${field} !py-1`} value={titleVal} onChange={e => setTitleVal(e.target.value)}
              onBlur={() => { setEditTitle(false); renameTask(t.id, titleVal); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setTitleVal(t.title); setEditTitle(false); } }} />
          : <div onClick={() => { setTitleVal(t.title); setEditTitle(true); }} title="Click to rename" className={`break-words cursor-text text-[14px] ${t.done ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>{t.title}</div>}
        <div className="flex gap-x-2.5 gap-y-0.5 flex-wrap text-xs text-zinc-500 mt-0.5" style={num}>
          <button onClick={() => setActivityCat({ taskId: t.id }, NEXT_CAT[t.cat])} title="Change category (also changes its time entries)" className="inline-flex items-center gap-1.5 text-xs text-zinc-500! hover:text-white!"><span className={`h-2 w-2 rounded-full ${CATS[t.cat].dot}`} />{CATS[t.cat].label}</button>
          {epic && <span className="inline-flex items-center gap-1 text-cyan-300/80" title="This is a subtask of an epic"><Layers size={11} />{epic}</span>}
          {due && <span>{due}</span>}
          {t.missed && <span className="text-red-300/80">Not done</span>}
          {!t.done && <button onClick={() => { const k = Object.keys(REPEATS) as Repeat[]; const i = t.repeat ? k.indexOf(t.repeat) : -1; setTaskRepeat(t, i + 1 < k.length ? k[i + 1] : undefined); }} title="Repeat: click to cycle (manage them in the Recurring tab). A new one is made each day it is due." className={`inline-flex items-center gap-1 text-xs hover:text-white! ${t.repeat ? 'text-cyan-300/80!' : 'text-zinc-500!'}`}><Repeat2 size={11} />{t.repeat ? REPEATS[t.repeat] : 'Repeat'}</button>}
          {t.done && t.repeat && <span className="inline-flex items-center gap-1 text-cyan-300/80"><Repeat2 size={11} />{REPEATS[t.repeat]}</span>}
          {logged > 0 && <span>{fmtDur(logged)} logged</span>}
          <TripLink t={t} />
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 max-sm:basis-full max-sm:pl-8">
      <PtsBadge t={t} />
      {!t.done && !t.epicId && <button onClick={() => convertTaskToEpic(t.id)} className="max-sm:hidden rounded-lg border border-white/[0.08] p-1.5 text-zinc-500! hover:text-cyan-300! hover:border-cyan-300/40" title="Turn into an epic (it moves to the Board; its subtasks list here under it)" aria-label="Turn into an epic"><Layers size={13} /></button>}
      {!t.done && t.repeat && <button onClick={() => markNotDone(t)} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-xs text-zinc-500! hover:text-red-300! hover:border-red-400/40" title="Close it as not done today">Not done</button>}
      {!t.done && <button onClick={() => onTrack(t)} className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-xs text-zinc-400! hover:text-cyan-200! hover:border-cyan-300/30 hover:bg-cyan-300/10" title="Switch the timer to this task"><Play size={11} />Track</button>}
      <button onClick={() => { if (logged >= 60000 && !confirm(`Delete “${t.title}”? Its ${fmtDur(logged)} of tracked time stays in Stats but will no longer be listed under it.`)) return; removeTask(t.id); }} aria-label="Delete task" className="max-sm:ml-auto text-zinc-600! hover:text-red-400! p-1"><X size={14} /></button>
      </div>
    </div>
  );
}

function CatChips({ value, onChange }: { value: Cat; onChange: (c: Cat) => void }) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {CAT_KEYS.map(k => (
        <button type="button" key={k} onClick={() => onChange(k)} aria-pressed={value === k}
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] transition-colors ${value === k ? CATS[k].chipOn + ' font-semibold' : 'border-white/[0.08] bg-white/[0.03] text-zinc-300! hover:text-white!'}`}>
          <span className={`h-2 w-2 rounded-full ${CATS[k].dot}`} />{CATS[k].label}
        </button>
      ))}
    </div>
  );
}

function TasksTab({ tasks, activityTotals, onToggle, onTrack, epicOf }: { tasks: Task[]; activityTotals: TotalsFn; onToggle: (t: Task) => void; onTrack: (t: Task) => void; epicOf: (t: Task) => string | undefined }) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(today());
  const [noDue, setNoDue] = useState(false);
  const [cat, setCat] = useState<Cat>('work');
  const [repeat, setRepeat] = useState<Repeat | ''>('');
  const [pts, setPts] = useState(0);
  const open = tasks.filter(t => !t.done).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1));
  const done = tasks.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 8);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (repeat) addSeries({ title: title.trim(), cat, repeat, start: noDue || due < today() ? today() : due, ...(pts ? { pts, ptsBy: 'manual' as const } : {}) });
    else saveTask({ id: uid(), title: title.trim(), cat, pts, ptsBy: pts ? 'manual' : undefined, due: noDue ? '' : due, done: false });
    setTitle(''); setRepeat(''); setPts(0);
  };
  return (
    <div>
      <form onSubmit={add} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_140px_auto] gap-2 mb-2">
        <input className={field} placeholder="Add a task" autoComplete="off" required value={title} onChange={e => setTitle(e.target.value)} />
        <input className={`${field} ${noDue ? 'opacity-40' : ''}`} type="date" aria-label="Due date" disabled={noDue} value={due} onChange={e => setDue(e.target.value)} />
        <button className={btnPrimary}>Add</button>
      </form>
      <div className="flex items-center gap-2 flex-wrap mb-4"><CatChips value={cat} onChange={setCat} /><select className={`${field} !w-auto !py-1 !text-[13px]`} aria-label="Repeat" value={repeat} onChange={e => setRepeat(e.target.value as Repeat | '')}><option value="">No repeat</option>{(Object.keys(REPEATS) as Repeat[]).map(k => <option key={k} value={k}>{REPEATS[k]}</option>)}</select>
        <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500">Points<PtsPicker size="sm" value={pts} onChange={setPts} /></span>
        <label className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-zinc-400"><input type="checkbox" checked={noDue} onChange={e => setNoDue(e.target.checked)} />No due date</label></div>
      <OutingsInbox open={open} />
      <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] items-start">
        <div className="min-w-0">
          <Head n={open.length} className="mb-1.5">To do</Head>
          {open.length ? open.map(t => <TaskRow key={t.id} t={t} totals={activityTotals} onToggle={onToggle} onTrack={onTrack} epic={epicOf(t)} />)
            : <div className="mt-1 rounded-xl border border-dashed border-white/10 px-3 py-3 text-[13px] text-zinc-500">Nothing open. Add a task above.</div>}
        </div>
        {done.length > 0 && (
          <div className="min-w-0 xl:rounded-xl xl:border xl:border-white/[0.06] xl:bg-white/[0.03] xl:px-4 xl:py-3">
            <Head className="mb-1.5">Completed</Head>
            {done.map(t => <TaskRow key={t.id} t={t} totals={activityTotals} onToggle={onToggle} onTrack={onTrack} epic={epicOf(t)} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// Time away from home reported by the phone app: turn a stretch into time on a task, or into a new errand task
function OutingsInbox({ open }: { open: Task[] }) {
  const s = useTrack();
  const list = Object.values(s.outings || {}).filter(o => o.status === 'new' && o.end - o.start >= MIN_ENTRY_MS).sort((a, b) => b.start - a.start);
  if (!list.length) return null;
  return (
    <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.04] p-3 sm:p-4 mb-5">
      <Head n={list.length}>Outings</Head>
      <div className="text-[13px] text-zinc-400 mt-1 mb-2.5">Time you spent away from home. Add it to a task, make it an errand, or dismiss it.</div>
      <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto app-scroll">
        {list.map(o => <OutingRow key={o.id} o={o} open={open} />)}
      </div>
    </div>
  );
}
function OutingRow({ o, open }: { o: Outing; open: Task[] }) {
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const d = new Date(o.start), e = new Date(o.end);
  const hm = (x: Date) => `${pad(x.getHours())}:${pad(x.getMinutes())}`;
  const when = `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, ${hm(d)}–${hm(e)}`;
  const addToTask = () => {
    const t = open.find(x => x.id === pick); if (t) linkOuting(o, t);
  };
  const makeErrand = () => {
    const id = uid(), title = (name.trim() || 'Errand').slice(0, 120);
    saveTask({ id, title, cat: 'life', pts: 0, due: '', done: false });
    linkOuting(o, { id, cat: 'life' });
  };
  return (
    <div className="flex items-center gap-2 flex-wrap rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2">
      <div className="min-w-[170px]" style={num}><div className="text-sm text-zinc-100">{when}</div><div className="text-[12px] text-zinc-400">{fmtDur(o.end - o.start)} away{o.source === 'timeline' ? ' · from Timeline' : ''}</div></div>
      <select className={`${field} !w-[190px]`} aria-label="Task" value={pick} onChange={ev => setPick(ev.target.value)}>
        <option value="">Add to task…</option>
        {open.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
      <button className={btn} disabled={!pick} onClick={addToTask}>Add</button>
      <input className={`${field} !w-[140px]`} placeholder="Errand name" aria-label="Errand name" value={name} onChange={ev => setName(ev.target.value)} onKeyDown={ev => { if (ev.key === 'Enter') makeErrand(); }} />
      <button className={btn} onClick={makeErrand}>Make errand</button>
      <button aria-label="Dismiss outing" title="Dismiss" className="ml-auto text-zinc-500! hover:text-red-400!" onClick={() => saveOuting({ ...o, status: 'dismissed' })}><X size={15} /></button>
    </div>
  );
}

// ---------- calendar ----------
// Calendar: full width (the timer column slides away, like the Board). Month grid on the left with task names and tracked
// time per day; the selected day on the right. ‹ › (or the arrow keys) step one day; the month follows.
export function CalendarTab({ tasks, cards, entries, activityTotals, onToggle, onTrack, epicOf, labelOf }: { tasks: Task[]; cards: Record<string, Card>; entries: Entry[]; activityTotals: TotalsFn; onToggle: (t: Task) => void; onTrack: (t: Task) => void; epicOf: (t: Task) => string | undefined; labelOf: (id: string | null | undefined, note: string | undefined) => string }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selDay, setSelDay] = useState(today());
  const [title, setTitle] = useState('');
  const [cat, setCat] = useState<Cat>('work');
  const y = month.getFullYear(), mo = month.getMonth();
  const first = new Date(y, mo, 1), start = new Date(y, mo, 1 - ((first.getDay() + 6) % 7));
  type Day = { t: Task[]; ep: Card[]; ms: number; c: Record<Cat, number> };
  const byDay: Record<string, Day> = {};
  const slot = (k: string) => (byDay[k] ||= { t: [], ep: [], ms: 0, c: { work: 0, learn: 0, life: 0 } });
  tasks.forEach(t => { if (t.due) slot(t.due).t.push(t); });
  Object.values(cards).forEach(c => { if (c.due && !c.done && isEpic(c)) slot(c.due).ep.push(c); });
  entries.forEach(e => { const d = slot(dkey(new Date(e.start))); d.ms += entryMs(e); d.c[e.cat] += entryMs(e); });
  const order = (a: Task, b: Task) => Number(a.done) - Number(b.done) || a.title.localeCompare(b.title);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const info = byDay[selDay] || { t: [], ep: [], ms: 0, c: { work: 0, learn: 0, life: 0 } };
  const dayEntries = entries.filter(e => dkey(new Date(e.start)) === selDay).sort((a, b) => a.start - b.start);
  const hm = (v: number) => { const d = new Date(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const parseDay = (k: string) => { const [yy, mm, dd] = k.split('-').map(Number); return new Date(yy, mm - 1, dd); };
  const pick = (k: string) => { setSelDay(k); const d = parseDay(k); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const step = (n: number) => { const d = parseDay(selDay); pick(dkey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))); };
  const stepRef = useRef(step); stepRef.current = step;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepRef.current(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); stepRef.current(1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); stepRef.current(-7); }
      if (e.key === 'ArrowDown') { e.preventDefault(); stepRef.current(7); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    saveTask({ id: uid(), title: title.trim(), cat, pts: 0, due: selDay, done: false });
    setTitle('');
  };
  const td = today();
  const yest = dkey(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 1));
  const selD = parseDay(selDay);
  const selName = selDay === td ? 'Today' : selDay === yest ? 'Yesterday' : selD.toLocaleDateString(undefined, { weekday: 'long' });
  const nb = 'rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-zinc-400! hover:text-white! hover:bg-white/[0.08] transition-colors';
  const openN = info.t.filter(t => !t.done).length;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_440px] items-start">
      {/* month */}
      <div className="min-w-0">
        <div className="flex items-center gap-2 mb-3">
          <div className="mr-auto text-[17px] font-semibold text-white tracking-tight">{month.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</div>
          <button className={nb} onClick={() => setMonth(new Date(y, mo - 1, 1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
          <button className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[13px] text-zinc-300! hover:text-white!" onClick={() => pick(td)}>Today</button>
          <button className={nb} onClick={() => setMonth(new Date(y, mo + 1, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 content-start">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="text-[11px] uppercase tracking-[0.08em] text-zinc-500 text-center pb-1">{d}</div>)}
          {cells.map(d => {
            const k = dkey(d), i = byDay[k];
            const items = [...(i?.ep ?? []).map(c => ({ id: c.id, title: c.text.split('\n')[0], cat: c.cat, done: false, missed: false, epic: true })),
              ...(i?.t ?? []).sort(order).map(t => ({ id: t.id, title: t.title, cat: t.cat, done: t.done, missed: !!t.missed, epic: false }))];
            const more = items.length - 3;
            const sel = k === selDay, isToday = k === td;
            return (
              <button key={k} onClick={() => pick(k)} aria-pressed={sel} aria-label={d.toDateString()}
                className={`h-[64px] md:h-[104px] 2xl:h-[120px] min-w-0 rounded-lg md:rounded-xl border p-1.5 md:p-2 flex flex-col gap-[3px] text-left overflow-hidden transition-colors ${sel ? 'border-cyan-300/60 bg-cyan-300/[0.08] shadow-[0_0_24px_-8px_color-mix(in_srgb,var(--acc-org,#67e8f9)_45%,transparent)]' : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06]'} ${d.getMonth() !== mo ? 'opacity-35' : ''}`}>
                <span className="flex items-center justify-between gap-1">
                  <span className={`text-xs font-semibold leading-5 ${isToday ? 'bg-cyan-300 text-[var(--on-accent,#000)] rounded-full px-1.5' : 'text-zinc-200'}`} style={num}>{d.getDate()}</span>
                  {!!i?.ms && <span className="text-[10px] text-zinc-500" style={num}>{fmtDur(i.ms)}</span>}
                </span>
                {/* phones: dots; wider: names */}
                <span className="flex md:hidden gap-[3px] flex-wrap">{items.slice(0, 6).map(x => <span key={x.id} className={`h-[6px] w-[6px] rounded-full ${CATS[x.cat].dot} ${x.done ? 'opacity-40' : ''}`} />)}</span>
                {items.slice(0, 3).map(x => (
                  <span key={x.id} className="hidden md:flex items-center gap-1 min-w-0 text-[11px] leading-[14px]">
                    <span className={`shrink-0 h-[6px] w-[6px] ${x.epic ? 'rotate-45 rounded-[1px]' : 'rounded-full'} ${x.missed ? 'bg-red-400/70' : CATS[x.cat].dot} ${x.done && !x.missed ? 'opacity-40' : ''}`} />
                    <span className={`truncate ${x.missed ? 'text-red-300/70' : x.done ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>{x.title}</span>
                  </span>
                ))}
                {more > 0 && <span className="hidden md:block text-[10px] text-zinc-500">+{more} more</span>}
                {!!i?.ms && <span className="mt-auto flex h-[3px] rounded-full overflow-hidden bg-white/[0.07]">{CAT_KEYS.map(c => <span key={c} className={CATS[c].bar} style={{ width: `${i.c[c] / i.ms * 100}%` }} />)}</span>}
              </button>
            );
          })}
        </div>
        <div className="hidden lg:block text-[11px] text-zinc-600 mt-2">Arrow keys move the day (↑ ↓ a week).</div>
      </div>

      {/* selected day */}
      <div className={`min-w-0 ${sub} p-4`}>
        <div className="flex items-center gap-2">
          <button className={nb} onClick={() => step(-1)} aria-label="Previous day"><ChevronLeft size={16} /></button>
          <div className="flex-1 min-w-0 text-center">
            <div className="text-white font-semibold leading-tight text-[15px]">{selName}</div>
            <div className="text-[11px] uppercase tracking-[0.08em] text-zinc-500 mt-0.5" style={num}>{selD.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
          </div>
          <button className={nb} onClick={() => step(1)} aria-label="Next day"><ChevronRight size={16} /></button>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <Big className="text-white">{info.ms ? fmtDur(info.ms) : '0m'}</Big>
          <span className={label}>tracked</span>
        </div>
        <div className="flex h-1.5 rounded-full overflow-hidden bg-white/[0.07] gap-px mt-3">{info.ms > 0 && CAT_KEYS.map(c => <div key={c} className={CATS[c].bar} style={{ width: `${info.c[c] / info.ms * 100}%` }} />)}</div>
        {info.ms > 0 && <div className="flex gap-3 mt-2 text-[11.5px] text-zinc-400" style={num}>{CAT_KEYS.filter(c => info.c[c]).map(c => <span key={c} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${CATS[c].dot}`} />{fmtDur(info.c[c])}</span>)}</div>}

        <div className={`${label} mt-5 mb-1`}>Tasks{info.t.length ? ` · ${openN} open` : ''}</div>
        {info.ep.map(c => <EpicDueRow key={c.id} c={c} subs={tasks.filter(t => t.epicId === c.id && !isPastRepeatDay(t))} onToggle={onToggle} />)}
        {info.t.length ? [...info.t].sort(order).map(t => <DayTask key={t.id} t={t} logged={activityTotals(t.id).all} onToggle={onToggle} onTrack={onTrack} epic={epicOf(t)} />)
          : !info.ep.length && <div className="text-zinc-500 text-sm py-1.5">Nothing due.</div>}
        <form onSubmit={add} className="flex items-center gap-2 mt-2.5">
          <button type="button" onClick={() => setCat(NEXT_CAT[cat])} title={`${CATS[cat].label}: click to change`} aria-label={`Category: ${CATS[cat].label}`} className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2.5"><span className={`block h-2.5 w-2.5 rounded-full ${CATS[cat].dot}`} /></button>
          <input className={`${field} !py-1.5`} placeholder="Add a task for this day" autoComplete="off" required value={title} onChange={e => setTitle(e.target.value)} />
          <button className={`${btnPrimary} !px-3 !py-1.5`}>Add</button>
        </form>

        <div className={`${label} mt-5 mb-1`}>Time entries{dayEntries.length ? ` · ${dayEntries.length}` : ''}</div>
        {dayEntries.length ? dayEntries.map(e => (
          <div key={e.id} className="flex items-center gap-2.5 py-1.5 text-sm group">
            <button onClick={() => saveEntry({ ...e, cat: NEXT_CAT[e.cat] })} title={`${CATS[e.cat].label}: click to change this entry`} aria-label={`Category: ${CATS[e.cat].label}`} className={`shrink-0 w-1 self-stretch rounded-full ${CATS[e.cat].bar}`} />
            <span className="text-[12px] text-zinc-500 whitespace-nowrap" style={num}>{hm(e.start)}–{hm(e.end)}</span>
            <span className="min-w-0 flex-1 truncate text-zinc-200" title={labelOf(e.taskId, e.note)}>{labelOf(e.taskId, e.note)}</span>
            <span className="text-[12px] text-zinc-300 whitespace-nowrap" style={num}>{fmtDur(entryMs(e))}</span>
            <button onClick={() => removeEntry(e.id)} aria-label="Delete entry" className="text-zinc-600! hover:text-red-400! p-0.5 opacity-60 group-hover:opacity-100"><X size={13} /></button>
          </div>
        )) : <div className="text-zinc-500 text-sm py-1.5">No time tracked.</div>}
        <AddTime key={selDay} day={selDay} tasks={tasks} dayEntries={dayEntries} />
      </div>
    </div>
  );
}

// Add time you forgot to track: start and end on the selected day (an end before the start runs past midnight),
// on a task or a typed label. Saved like any timer stretch, so Stats and the task totals include it.
function AddTime({ day, tasks, dayEntries }: { day: string; tasks: Task[]; dayEntries: Entry[] }) {
  const [open, setOpen] = useState(false);
  const last = dayEntries.at(-1);
  const hm = (v: number) => { const d = new Date(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const [from, setFrom] = useState(() => (last ? hm(last.end) : '09:00'));
  const [to, setTo] = useState('');
  const [taskId, setTaskId] = useState('');
  const [note, setNote] = useState('');
  const [cat, setCat] = useState<Cat>('work');
  const [y, m, d] = day.split('-').map(Number);
  const at = (t: string) => { const [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
  const start = from ? at(from) : NaN;
  let end = to ? at(to) : NaN;
  if (end <= start) end += 86400000;                       // e.g. 23:30 -> 00:15 ends the next day
  const ms = end - start;
  const task = tasks.find(t => t.id === taskId);
  const overlap = Number.isFinite(ms) && dayEntries.some(e => e.start < end && e.end > start);
  const ok = Number.isFinite(ms) && ms >= 60000 && ms <= 16 * 3600000 && (!!task || !!note.trim());
  const dueHere = tasks.filter(t => t.due === day);
  const openOther = tasks.filter(t => !t.done && t.due !== day);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    saveEntry({ id: uid(), start, end, cat: task ? task.cat : cat, taskId: task ? task.id : null, note: task ? task.title : note.trim().slice(0, 120) });
    setFrom(to); setTo(''); setNote('');
  };
  if (!open) return <button onClick={() => setOpen(true)} className="mt-2 inline-flex items-center gap-1 text-[13px] text-cyan-300! hover:text-cyan-200!">+ Add time you forgot to track</button>;
  const tf = `${field} !w-auto !py-1.5 tabular-nums`;
  return (
    <form onSubmit={save} className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 flex-wrap text-[13px] text-zinc-400">
        <input type="time" aria-label="Start" className={tf} value={from} onChange={e => setFrom(e.target.value)} required />
        <span>to</span>
        <input type="time" aria-label="End" className={tf} value={to} onChange={e => setTo(e.target.value)} required autoFocus />
        <span className="ml-auto text-zinc-300" style={num}>{Number.isFinite(ms) && ms > 0 ? fmtDur(ms) : ''}</span>
      </div>
      <select className={`${field} !py-1.5`} aria-label="Activity" value={taskId} onChange={e => setTaskId(e.target.value)}>
        <option value="">Typed label…</option>
        {dueHere.length > 0 && <optgroup label="Due this day">{dueHere.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
        {openOther.length > 0 && <optgroup label="Open tasks">{openOther.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
      </select>
      {!task && <div className="flex items-center gap-2">
        <button type="button" onClick={() => setCat(NEXT_CAT[cat])} title={`${CATS[cat].label}: click to change`} aria-label={`Category: ${CATS[cat].label}`} className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2.5"><span className={`block h-2.5 w-2.5 rounded-full ${CATS[cat].dot}`} /></button>
        <input className={`${field} !py-1.5`} placeholder="What was it? e.g. Cooking" value={note} onChange={e => setNote(e.target.value)} />
      </div>}
      {overlap && <div className="text-[12px] text-gold-300/90">Overlaps time already on this day.</div>}
      {Number.isFinite(ms) && ms > 16 * 3600000 && <div className="text-[12px] text-gold-300/90">Longer than 16 hours: check the times.</div>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[13px] text-zinc-400! hover:text-white!">Close</button>
        <button disabled={!ok} className={`${btnPrimary} !px-3 !py-1.5`}>Add time</button>
      </div>
    </form>
  );
}

// A task in the Calendar's day panel: same actions as a task row, laid out for a narrow column
function DayTask({ t, logged, onToggle, onTrack, epic }: { t: Task; logged: number; onToggle: (t: Task) => void; onTrack: (t: Task) => void; epic?: string }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(t.title);
  const a = 'text-[11px] text-zinc-500! hover:text-white!';
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-white/[0.05] last:border-b-0">
      <button onClick={() => onToggle(t)} aria-label={t.done ? 'Mark open' : 'Mark done'} title={t.missed ? 'Not done. Click to change' : undefined}
        className={`mt-0.5 h-[18px] w-[18px] shrink-0 rounded-full border-[1.5px] grid place-items-center ${t.missed ? 'border-red-400/60 text-red-300!' : CATS[t.cat].ring} ${t.done && !t.missed ? CATS[t.cat].bar + ' text-[var(--on-accent,#000)]!' : ''}`}>
        {t.missed ? <X size={12} strokeWidth={3} /> : t.done && <Check size={13} strokeWidth={3} />}
      </button>
      <div className="flex-1 min-w-0">
        {edit
          ? <input autoFocus aria-label="Task name" className={`${field} !py-0.5`} value={val} onChange={e => setVal(e.target.value)}
              onBlur={() => { setEdit(false); renameTask(t.id, val); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setVal(t.title); setEdit(false); } }} />
          : <div onClick={() => { setVal(t.title); setEdit(true); }} title="Click to rename" className={`text-sm break-words cursor-text ${t.missed ? 'text-zinc-400' : t.done ? 'line-through text-zinc-500' : 'text-white'}`}>{t.title}</div>}
        <div className="flex items-center gap-x-2.5 gap-y-0.5 flex-wrap mt-0.5 text-[11px] text-zinc-500" style={num}>
          <button onClick={() => setActivityCat({ taskId: t.id }, NEXT_CAT[t.cat])} title="Change category" className={`inline-flex items-center gap-1 ${a}`}><span className={`h-1.5 w-1.5 rounded-full ${CATS[t.cat].dot}`} />{CATS[t.cat].label}</button>
          {epic && <span className="inline-flex items-center gap-1 text-cyan-300/80"><Layers size={10} />{epic}</span>}
          {t.repeat && <span className="inline-flex items-center gap-1 text-cyan-300/70"><Repeat2 size={10} />{REPEATS[t.repeat]}</span>}
          {t.missed && <span className="text-red-300/80">Not done</span>}
          {logged > 0 && <span>{fmtDur(logged)}</span>}
          <TripLink t={t} />
          {!t.done && <button onClick={() => onTrack(t)} className={`${a} hover:text-cyan-300!`}>Track</button>}
          {!t.done && t.repeat && <button onClick={() => markNotDone(t)} className={`${a} hover:text-red-300!`}>Not done</button>}
        </div>
      </div>
      <PtsBadge t={t} className="mt-0.5" />
      <button onClick={() => { if (logged >= 60000 && !confirm(`Delete “${t.title}”? Its ${fmtDur(logged)} of tracked time stays in Stats but will no longer be listed under it.`)) return; removeTask(t.id); }} aria-label="Delete task" className="text-zinc-600! hover:text-red-400! p-0.5"><X size={13} /></button>
    </div>
  );
}

// An epic due on a calendar day: tick to finish it (and its subtasks), same as on the Board
function EpicDueRow({ c, subs, onToggle }: { c: Card; subs: Task[]; onToggle: (t: Task) => void }) {
  const done = subs.filter(isReallyDone).length;
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-white/[0.05]">
      <button onClick={() => setEpicDone(c.id, true, onToggle)} aria-label="Complete the epic and all its subtasks" title="Complete the epic and all its subtasks"
        className="h-5 w-5 shrink-0 rounded-full border-[1.5px] border-cyan-300/70 hover:bg-cyan-300/15" />
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold text-white break-words"><Layers size={14} className="inline -mt-0.5 mr-1.5 text-cyan-300" aria-hidden />{c.text.split('\n')[0]}</div>
        <div className="text-[12px] text-zinc-400 flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${CATS[c.cat].dot}`} />Epic due{subs.length ? ` · ${done} of ${subs.length} subtasks done` : ''}</div>
      </div>
    </div>
  );
}

// ---------- stats ----------
export function StatsTab({ s, tasks, entries, labelOf }: { s: TrackState; tasks: Task[]; entries: Entry[]; labelOf: (id: string | null | undefined, note: string | undefined) => string }) {
  // Default is one day (today). Day and the 7/14/30 presets end on `anchor`; ‹ › (or the arrow keys) move it back and forward
  // by one day or one whole period. Custom takes any from/to dates.
  const [mode, setMode] = useState<'today' | 7 | 14 | 30 | 'custom'>('today');
  const [anchor, setAnchor] = useState(today());
  const [from, setFrom] = useState(() => { const d = new Date(); return dkey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6)); });
  const [to, setTo] = useState(today());
  const nowD = new Date();
  const span = mode === 'today' ? 1 : mode === 'custom' ? 0 : mode;
  const parse = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const anc = parse(anchor);
  let startD = span ? new Date(anc.getFullYear(), anc.getMonth(), anc.getDate() - (span - 1)) : parse(from || to || today());
  let endD = span ? anc : parse(to || from || today());
  const shift = (n: number) => { if (!span) return; const d = new Date(anc.getFullYear(), anc.getMonth(), anc.getDate() + n * span); const k = dkey(d); setAnchor(k > today() ? today() : k); };
  const shiftRef = useRef(shift); shiftRef.current = shift;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); shiftRef.current(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); shiftRef.current(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (startD > endD) [startD, endD] = [endD, startD];
  const count = Math.min(366, Math.round((endD.getTime() - startD.getTime()) / 86400000) + 1);
  const days = Array.from({ length: count }, (_, i) => dkey(new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + i)));
  const range = days.length;
  const per: Record<string, Record<Cat, number>> = {};
  days.forEach(k => { per[k] = { work: 0, learn: 0, life: 0 }; });
  const tot: Record<Cat, number> = { work: 0, learn: 0, life: 0 };
  const statLabel = (id: string | null | undefined, note: string | undefined) => {
    const t = id ? s.tasks[id] : undefined;
    const epic = t?.epicId ? s.cards[t.epicId]?.text.split('\n')[0] : undefined;
    return epic ? `${epic} › ${labelOf(id, note)}` : labelOf(id, note);
  };
  const acts: Record<string, { ms: number; cat: Cat; label: string; taskId: string | null; note: string }> = {};
  entries.forEach(e => {
    const k = dkey(new Date(e.start));
    if (!per[k]) return;
    per[k][e.cat] += entryMs(e); tot[e.cat] += entryMs(e);
    const ak = keyOf(e.taskId, e.note);
    const g = (acts[ak] ||= { ms: 0, cat: e.cat, label: statLabel(e.taskId, e.note), taskId: e.taskId || null, note: e.note });
    g.ms += entryMs(e);
  });
  const all = tot.work + tot.learn + tot.life;
  const max = Math.max(3600000, ...days.map(k => per[k].work + per[k].learn + per[k].life));
  const list = Object.values(acts).filter(a => a.ms >= MIN_LISTED_MS).sort((a, b) => b.ms - a.ms).slice(0, 10);   // under a minute would read as 0m
  const top = list[0]?.ms || 1;
  const doneTasks = tasks.filter(t => t.done && !t.missed && t.doneAt && days.includes(dkey(new Date(t.doneAt))));
  // Story points earned: pts of tasks completed in the range, on the day they were done
  const ptsPer: Record<string, Record<Cat, number>> = {};
  days.forEach(k => { ptsPer[k] = { work: 0, learn: 0, life: 0 }; });
  const ptsTot: Record<Cat, number> = { work: 0, learn: 0, life: 0 };
  doneTasks.forEach(t => { const n = earnedPts(t); if (!n) return; ptsPer[dkey(new Date(t.doneAt!))][t.cat] += n; ptsTot[t.cat] += n; });
  const ptsAll = ptsTot.work + ptsTot.learn + ptsTot.life;
  const ptsMax = Math.max(5, ...days.map(k => ptsPer[k].work + ptsPer[k].learn + ptsPer[k].life));
  const pointed = doneTasks.filter(t => earnedPts(t) > 0).sort((a, b) => earnedPts(b) - earnedPts(a) || (b.doneAt || 0) - (a.doneAt || 0));
  const unpointed = doneTasks.length - pointed.length;
  const legacyPts = Math.floor(all / 600000);   // the old reward: 1 per 10 min tracked
  const blocks = days.reduce((a, k) => a + (s.settings.days[k] || 0), 0);
  const dn = (k: string) => new Date(k + 'T00:00').toLocaleString(undefined, { weekday: 'short' }).slice(0, range > 7 ? 1 : 3);
  const showDn = range <= 31;
  const h2 = 'flex items-baseline flex-wrap gap-x-2 gap-y-1 text-[32px] font-semibold leading-none tracking-tight text-white';
  const panel = 'min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.03] p-4 sm:p-5';
  const yest = dkey(new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 1));
  const short = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const rangeName = span === 1 ? (anchor === today() ? 'Today' : anchor === yest ? 'Yesterday' : anc.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }))
    : `${short(startD)} – ${short(endD)}${anchor === today() ? ' (to today)' : ''}`;
  const nb = 'rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5 text-zinc-400! hover:text-white! hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors';
  return (
    <div>
      <div className="flex gap-1.5 mb-3 flex-wrap items-center">
        {([['today', 'Day'], [7, '7 days'], [14, '14 days'], [30, '30 days'], ['custom', 'Custom']] as const).map(([v, l]) => <button key={v} onClick={() => { setMode(v); setAnchor(today()); }} aria-pressed={mode === v}
          className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${mode === v ? 'border-cyan-300/30 bg-cyan-300/10 text-cyan-100! font-semibold' : 'border-white/[0.08] bg-white/[0.03] text-zinc-300! hover:text-white!'}`}>{l}</button>)}
      </div>
      {span > 0 && (
        <div className="flex items-center gap-2 mb-4">
          <button className={nb} onClick={() => shift(-1)} aria-label={span === 1 ? 'Previous day' : 'Previous period'}><ChevronLeft size={16} /></button>
          <div className="min-w-[180px] text-center text-white font-semibold" style={num}>{rangeName}</div>
          <button className={nb} onClick={() => shift(1)} disabled={anchor >= today()} aria-label={span === 1 ? 'Next day' : 'Next period'}><ChevronRight size={16} /></button>
          {anchor !== today() && <button onClick={() => setAnchor(today())} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-[13px] text-zinc-300! hover:text-white!">Today</button>}
          <span className="hidden lg:inline ml-auto text-[11px] text-zinc-600">← → to step</span>
        </div>
      )}
      {mode === 'custom' && (
        <div className="flex gap-2 items-center flex-wrap mb-3 text-[13px] text-zinc-400">
          <input className={`${field} !w-auto`} type="date" aria-label="From date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
          <span>to</span>
          <input className={`${field} !w-auto`} type="date" aria-label="To date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2 items-start">
      <div className={panel}>
      <div className={label}>Points earned</div>
      <div className={`${h2} mt-2`} style={num}><span style={{ color: ptsAll ? ACC.org : undefined }} className={ptsAll ? '' : 'text-[22px] text-zinc-300'}>{ptsAll ? `${ptsAll}` : 'No points yet'}</span>{ptsAll > 0 && <span className="text-[14px] font-normal tracking-normal text-zinc-500">pts</span>}<span className="text-[12.5px] font-normal tracking-normal text-zinc-500">{pointed.length} pointed task{pointed.length === 1 ? '' : 's'} done{unpointed ? ` · ${unpointed} unpointed` : ''}</span></div>
      <div className="flex h-1.5 gap-px rounded-full overflow-hidden bg-white/[0.07] mt-4 mb-3" role="img" aria-label="Share of points by category">
        {ptsAll > 0 && CAT_KEYS.map(k => <div key={k} className={CATS[k].bar} style={{ width: `${ptsTot[k] / ptsAll * 100}%` }} />)}
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {CAT_KEYS.map(k => (
          <div key={k} className="flex flex-col gap-0.5">
            <b className="text-[22px] leading-tight text-white font-semibold tabular-nums">{ptsTot[k]}<span className="text-[12px] text-zinc-500 font-normal"> pts</span></b>
            <span className="text-[12px] text-zinc-400 flex items-center gap-1.5" style={num}><span className={`h-2 w-2 rounded-full ${CATS[k].dot}`} />{CATS[k].label}{ptsAll ? ` · ${Math.round(ptsTot[k] / ptsAll * 100)}%` : ''}</span>
          </div>
        ))}
      </div>
      {range > 1 && <>
      <div className={`${label} mt-5`}>Points per day</div>
      <div className="flex items-end gap-2 h-[110px] mt-1.5">
        {days.map(k => {
          const p = ptsPer[k], t = p.work + p.learn + p.life;
          return (
            <button key={k} onClick={() => { setAnchor(k); setMode('today'); }} className="flex-1 min-w-0 h-full flex flex-col justify-end gap-1 hover:opacity-80" title={`${k}: ${t} pts. Click to see this day`}>
              {t > 0 && range <= 14 && <div className="text-[10px] text-zinc-400 text-center tabular-nums">{t}</div>}
              <div className="flex flex-col-reverse rounded-[4px] overflow-hidden bg-white/[0.07]" style={{ height: `${t / ptsMax * 100}%`, minHeight: t ? 3 : 0 }}>
                {CAT_KEYS.map(c => <div key={c} className={CATS[c].bar} style={{ height: `${p[c] / Math.max(1, t) * 100}%` }} />)}
              </div>
              <div className="text-[11px] text-zinc-500 text-center">{showDn ? dn(k) : ''}</div>
            </button>
          );
        })}
      </div>
      </>}
      {pointed.length > 0 && (
        <div className="flex flex-col gap-1 mt-3">
          {pointed.slice(0, 8).map(t => (
            <div key={t.id} className="flex items-center gap-2 text-[13.5px] min-w-0 py-0.5">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATS[t.cat].dot}`} />
              <span className="truncate text-zinc-200 flex-1 min-w-0">{t.title}</span>
              {t.ptsBy === 'claude' && <span className="text-violet-300 text-[11px]" title={t.ptsNote || 'Points set by Claude'}>✦</span>}
              <span className="shrink-0 rounded-md border border-cyan-300/25 bg-cyan-300/10 px-1.5 text-[11px] font-medium leading-[18px] text-cyan-200" style={num}>+{earnedPts(t)}</span>
            </div>
          ))}
          {pointed.length > 8 && <div className="text-[12px] text-zinc-500">+{pointed.length - 8} more</div>}
        </div>
      )}
      <div className="text-[11px] text-zinc-600 mt-2" title="The old reward: 1 point per 10 minutes tracked. Not part of your score.">Legacy (time-based): {legacyPts} pts</div>
      </div>

      <div className={panel}>
      <div className={label}>Time allocation</div>
      <div className={`${h2} mt-2`} style={num}><span className={all ? '' : 'text-[22px] text-zinc-300'}>{all ? fmtDur(all) : 'Nothing tracked yet'}</span>{all > 0 && <span className="text-[14px] font-normal tracking-normal text-zinc-500">tracked</span>}</div>
      <div className="flex h-1.5 gap-px rounded-full overflow-hidden bg-white/[0.07] mt-4 mb-3" role="img" aria-label="Share of time by category">
        {all > 0 && CAT_KEYS.map(k => <div key={k} className={CATS[k].bar} style={{ width: `${tot[k] / all * 100}%` }} />)}
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {CAT_KEYS.map(k => (
          <div key={k} className="flex flex-col gap-0.5">
            <b className="text-[22px] leading-tight text-white font-semibold" style={num}>{fmtDur(tot[k])}</b>
            <span className="text-[12px] text-zinc-400 flex items-center gap-1.5" style={num}><span className={`h-2 w-2 rounded-full ${CATS[k].dot}`} />{CATS[k].label}{all ? ` · ${Math.round(tot[k] / all * 100)}%` : ''}</span>
          </div>
        ))}
      </div>
      <div className={`${label} mt-6`}>Time per activity</div>
      <div className="flex flex-col gap-2.5 mt-2">
        {list.length ? list.map(a => (
          <div key={a.label + a.cat} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-1 items-center text-sm">
            <span className="flex items-center gap-2 min-w-0 break-words text-zinc-200"><button onClick={() => setActivityCat({ taskId: a.taskId, note: a.note }, NEXT_CAT[a.cat])} title={`${CATS[a.cat].label}: click to change this activity`} aria-label={`Category: ${CATS[a.cat].label}`} className="p-1 -m-1 shrink-0"><span className={`block h-2 w-2 rounded-full ${CATS[a.cat].dot}`} /></button>{a.label}</span>
            <span className="text-[13px] text-zinc-300" style={num}>{fmtDur(a.ms)}</span>
            <div className="col-span-2 h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div className={`h-full ${CATS[a.cat].bar}`} style={{ width: `${a.ms / top * 100}%` }} /></div>
          </div>
        )) : <div className="text-zinc-500 py-2">Track something and it shows up here.</div>}
      </div>
      {range > 1 && <>
      <div className={`${label} mt-6`}>Time per day</div>
      <div className="flex items-end gap-2 h-[130px] mt-1.5">
        {days.map(k => {
          const p = per[k], t = p.work + p.learn + p.life;
          return (
            <button key={k} onClick={() => { setAnchor(k); setMode('today'); }} className="flex-1 min-w-0 h-full flex flex-col justify-end gap-1 hover:opacity-80" title={`${k}: ${fmtDur(t)}. Click to see this day`}>
              <div className="flex flex-col-reverse rounded-[4px] overflow-hidden bg-white/[0.07]" style={{ height: `${t / max * 100}%` }}>
                {CAT_KEYS.map(c => <div key={c} className={CATS[c].bar} style={{ height: `${p[c] / Math.max(1, t) * 100}%` }} />)}
              </div>
              <div className="text-[11px] text-zinc-500 text-center">{showDn ? dn(k) : ''}</div>
            </button>
          );
        })}
      </div>
      </>}
      </div>
      </div>
      <div className={`${panel} mt-4 flex items-center gap-x-6 gap-y-2 flex-wrap`}>
        <span className={label}>Tasks and focus blocks</span>
        <span className="text-[13.5px] text-zinc-400" style={num}><b className="text-[20px] font-semibold text-white">{doneTasks.length}</b> tasks done</span>
        <span className="text-[13.5px] text-zinc-400" style={num}><b className="text-[20px] font-semibold text-white">{blocks}</b> focus blocks</span>
      </div>
    </div>
  );
}
