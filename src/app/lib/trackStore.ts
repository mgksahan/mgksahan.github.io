import { useSyncExternalStore } from 'react';
import { apiService } from '../../apiService';
import { linkOutingChanges } from './outings.mjs';
import type { ShopItem } from './shopping.mjs';

// Time tracker data. Everything is saved in localStorage first, so the timer responds instantly and
// works offline. Each task, time entry, the running timer and the settings is one item in the cloud
// (TrackerItems table). Last write wins per item, compared by updatedAt. A delete leaves a tombstone
// so a device with an old copy cannot bring the item back.

export type Cat = 'work' | 'learn' | 'life';
// A subtask is a normal task with epicId set to its epic card (it shows on the Tasks page and Calendar like any task, grouped under the epic on the Board). ord keeps their order inside the epic.
// Recurring: a series (settings.series) is the template; each day it is due, one task is made for that day (id r_<day>_<series>).
// An open one from an earlier day is closed as "not done" (done + missed), so nothing piles up. See ensureRecurring().
export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly';
export const REPEATS: Record<Repeat, string> = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Every week', monthly: 'Every month' };
export interface Task { id: string; title: string; cat: Cat; pts: number; due: string; done: boolean; doneAt?: number | null; epicId?: string; ord?: number; repeat?: Repeat; missed?: boolean; ptsBy?: PtsBy; ptsNote?: string; notes?: string; claude?: ClaudeStage; split?: { epic: string; at: number; ord?: number }; updatedAt: number }   // missed: closed as not done (done is true too, so it leaves every open list)
// Notes and Claude's state exist only on tasks in this one epic, the backlog for Claude's nightly run (docs/track-app.md). It is found by
// id, so it can be renamed; every other epic is a plain one. notes: what is wrong or wanted. claude: where the task is, absent = new.
// Only the owner sets 'ready', which is the go-ahead to build it.
export const CLAUDE_EPIC = 'kta0lvmqc0';
export type ClaudeStage = 'needs_answer' | 'ready' | 'pr_open';
// Story points (the Organizer's reward). pts is Fibonacci 1 2 3 5 8 13; 0/absent = unpointed. ptsBy says who set it ("manual" in the
// UI, "claude" from the MCP agent, which also leaves a one-line ptsNote). Older tasks carry pts: 10 from when it was unused, so a
// task only counts as pointed when ptsBy is set (taskPts). Points are earned when the task is completed (done && !missed), on doneAt's day.
export type PtsBy = 'manual' | 'claude';
export const PTS_SCALE = [1, 2, 3, 5, 8, 13] as const;
export const isPts = (n: unknown): n is number => (PTS_SCALE as readonly number[]).includes(n as number);
// Pointed only when ptsBy is set and pts is on the scale (legacy pts: 10 counts as unpointed)
export const taskPts = (t: { pts?: number; ptsBy?: PtsBy }) => (t.ptsBy && isPts(t.pts) ? t.pts : 0);
export const earnedPts = (t: Task) => (t.done && !t.missed && t.doneAt ? taskPts(t) : 0);
// Board: sticky-note cards in swim lanes. A card can be linked to a task so it shows on the task list.
// Legacy: subtasks used to live inside the card. migrateSubs() turns them into tasks and clears this.
export interface Sub { id: string; text: string; done: boolean; taskId?: string | null }
export interface Card { id: string; text: string; lane: string; pos: number; cat: Cat; taskId?: string | null; subs?: Sub[]; epic?: boolean; due?: string; done?: boolean; split?: { at: number; series: string[] }; updatedAt: number }   // split (card and task): the epic was turned into a task, see convertToTask   // done: only for epics (a task keeps its own done)   // due: only used while the card has no linked task (a task keeps its own due date)
export interface Lane { id: string; name: string }
export const DEFAULT_LANES: Lane[] = [{ id: 'ideas', name: 'Ideas' }, { id: 'next', name: 'Next up' }, { id: 'doing', name: 'Doing' }, { id: 'done', name: 'Done' }];
export interface Entry { id: string; start: number; end: number; cat: Cat; taskId?: string | null; note: string; updatedAt: number }
export interface Segment { acc: number; since: number | null; cat: Cat; taskId: string | null; note: string; pausedAt?: number }   // pausedAt: when it was paused, so a stop days later saves the time where it happened
export interface TimerDoc {
  timer: Segment | null;
  block: { acc: number; since: number | null };   // continuous run time in the current focus block
  brk: { until: number } | null;                   // break countdown
  pausedBy?: string;                               // set by the phone app when it pauses the timer
  updatedAt: number;
}
export interface Series { id: string; title: string; cat: Cat; repeat: Repeat; start: string; paused?: boolean; epicPaused?: boolean; epicId?: string; pts?: number; ptsBy?: PtsBy; ptsNote?: string }   // story points each day's task gets (same rules as Task)
export interface SettingsDoc { focus: number; brk: number; days: Record<string, number>; lanes?: Lane[]; series?: Series[]; seriesInit?: boolean; updatedAt: number }
// An outing: a stretch of time away from home, reported by the phone app (geofence or Timeline import).
// 'new' waits in the Tasks tab inbox; 'used' became time on a task (entryId is that time entry); 'dismissed' was ignored.
export interface Outing { id: string; start: number; end: number; source: string; status: 'new' | 'used' | 'dismissed'; entryId?: string; updatedAt: number }
// Food app (/app/food): one item per logged food, plus the goal (id "current"). See docs/food-app.md.
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export interface FoodEntry {
  id: string; date: string; time?: string; meal: Meal; name: string; qty?: string;
  kcal: number; protein: number; carbs: number; fat: number; fibre?: number;
  source: 'label' | 'estimate' | 'manual'; note?: string; photoUrl?: string;
  recipeId?: string;          // recipe version this portion came from (kcal/macros are a snapshot)
  portion?: Portion;
  by?: string; editedBy?: string;   // a friend's name, when they added or changed it (set by the server)
  updatedAt: number;
}
export type Portion = { servings: number } | { grams: number } | { fraction: number };
// A recipe version. Editing makes a new version (new id, same familyId, prevId = old id); the old one gets superseded.
// Totals are never stored: sum the ingredients. Claude (MCP) creates and edits these too.
export interface RecipeIngredient {
  name: string; qty?: string; kcal: number; protein: number; carbs: number; fat: number; fibre?: number;
  source: 'label' | 'estimate' | 'manual';
}
export interface Recipe {
  id: string; name: string; date: string; ingredients: RecipeIngredient[]; servings?: number; cookedWeightG?: number;
  note?: string; familyId: string; prevId?: string; superseded?: boolean; archived?: boolean; updatedAt: number;
}
export interface FoodGoal {
  targetWeight: number; ratePerWeek: number; startDate: string; startWeight?: number; heightCm?: number; age?: number;
  sex?: 'm' | 'f'; activity?: number; proteinPerKg?: number; kcalOverride?: number; updatedAt: number;
}
// Exercise burn for one day, written by the person's Android app (Health Connect) or iPhone Shortcut (Apple Health, /app/activity). id = date. Read-only on the web.
export interface Burn {
  date: string; activeKcal?: number; totalKcal?: number; steps?: number; source: 'health-connect' | 'apple-health'; syncedAt: number; updatedAt: number;
}
export interface TrackState {
  food: Record<string, FoodEntry>;
  recipes: Record<string, Recipe>;
  burn: Record<string, Burn>;
  foodGoal: FoodGoal | null;
  shop: Record<string, ShopItem>;   // shopping list: one item per product, see lib/shopping.mjs
  tasks: Record<string, Task>;
  outings: Record<string, Outing>;
  cards: Record<string, Card>;
  entries: Record<string, Entry>;
  timer: TimerDoc;
  settings: SettingsDoc;
}
type Kind = 'task' | 'card' | 'entry' | 'timer' | 'settings' | 'outing' | 'food' | 'foodgoal' | 'burn' | 'recipe' | 'shop';
interface Pending { kind: Kind; id: string; op: 'put' | 'delete'; data?: unknown; updatedAt: number }
export interface SyncStatus { pending: number; syncing: boolean; error: string | null; lastSync: number | null }

const KEY = 'track_state_v1';

const emptyState = (): TrackState => ({
  tasks: {}, cards: {}, entries: {}, outings: {}, food: {}, recipes: {}, burn: {}, foodGoal: null, shop: {},
  timer: { timer: null, block: { acc: 0, since: null }, brk: null, updatedAt: 0 },
  settings: { focus: 25, brk: 5, days: {}, updatedAt: 0 },
});

let state: TrackState = emptyState();
let dead: Record<string, number> = {};          // "<kind>#<id>" -> when it was deleted
let pending: Record<string, Pending> = {};
let status: SyncStatus = { pending: 0, syncing: false, error: null, lastSync: null };
let statusSnap: SyncStatus = status;
const listeners = new Set<() => void>();

try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s?.state) {
    const base = emptyState();
    state = { ...base, ...s.state, timer: { ...base.timer, ...s.state.timer }, settings: { ...base.settings, ...s.state.settings } };
    dead = s.dead || {};
    pending = s.pending || {};
  }
} catch { /* start empty */ }

const persist = () => {
  try { localStorage.setItem(KEY, JSON.stringify({ state, dead, pending })); } catch { /* storage full or blocked: still in memory */ }
};
const emit = () => listeners.forEach(l => l());
const setStatus = (patch: Partial<SyncStatus>) => {
  status = { ...status, ...patch, pending: Object.keys(pending).length };
  statusSnap = status;
  emit();
};
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

// Repeat tasks: ticking one creates the next (id r_<due>_<series>) straight away, but it should not show up until its day.
// The data stays in the store and in the cloud (so sync, the phone widget and the other device are unaffected); only the view the
// pages read hides a not-yet-due spawned task and its board card. Day changes are noticed by a timer in startSync.
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const isFutureRepeat = (t: Task, today = dayKey()) => !!t.repeat && !t.done && /^r_\d{4}-\d{2}-\d{2}_/.test(t.id) && t.due > today;
let viewFor: { state: TrackState; day: string; view: TrackState } | null = null;
function currentView(): TrackState {
  const day = dayKey();
  if (viewFor && viewFor.state === state && viewFor.day === day) return viewFor.view;
  const hidden = new Set(Object.values(state.tasks).filter(t => isFutureRepeat(t, day)).map(t => t.id));
  let view = state;
  if (hidden.size) {
    const tasks = Object.fromEntries(Object.entries(state.tasks).filter(([id]) => !hidden.has(id)));
    const cards = Object.fromEntries(Object.entries(state.cards).filter(([, c]) => !(c.taskId && hidden.has(c.taskId))));
    view = { ...state, tasks, cards };
  }
  viewFor = { state, day, view };
  return view;
}
export const useTrack = () => useSyncExternalStore(subscribe, currentView);
export const useTrackSync = () => useSyncExternalStore(subscribe, () => statusSnap);

const sk = (kind: Kind, id: string) => `${kind}#${id}`;
const now = () => Date.now();
export const uid = () => Math.random().toString(36).slice(2, 9) + now().toString(36).slice(-3);

function enqueue(p: Pending) {
  pending[sk(p.kind, p.id)] = p;
  persist();
  setStatus({});
  void syncSoon();
}

// --- writes ---
export function saveTask(t: Omit<Task, 'updatedAt'>) {
  const task: Task = { ...t, updatedAt: now() };
  for (const k of ['ptsBy', 'ptsNote', 'notes', 'claude'] as const) if (!task[k]) delete task[k];
  state = { ...state, tasks: { ...state.tasks, [t.id]: task } };
  delete dead[sk('task', t.id)];
  enqueue({ kind: 'task', id: t.id, op: 'put', data: task, updatedAt: task.updatedAt });
}
// Set a task's story points from the UI (0 clears). Marks them as set by hand; Claude's note no longer applies.
export function setTaskPts(t: Task, pts: number) {
  const { ptsNote: _n, ptsBy: _b, ...rest } = t;
  saveTask(pts > 0 ? { ...rest, pts, ptsBy: 'manual' } : { ...rest, pts: 0 });
}
export const MAX_NOTES = 4000;   // same limit as the MCP server; an item may be 20 KB
// Names: a task, its board card (and epic subtasks that are tasks) share one title, so it is changed in one place and
// the others follow. A card's text may have extra lines; only the first line is the title.
const firstLine = (t: string) => (t.split('\n')[0] || 'Untitled').slice(0, 120);

export function renameTask(id: string, title: string) {
  const t = state.tasks[id];
  title = title.trim().slice(0, 120);
  if (!t || !title || title === t.title) return;
  saveTask({ ...t, title });
  for (const c of Object.values(state.cards)) {
    const hasSub = (c.subs ?? []).some(x => x.taskId === id);
    if (c.taskId !== id && !hasSub) continue;
    const next: Card = { ...c };
    if (c.taskId === id) next.text = [title, ...c.text.split('\n').slice(1)].join('\n');
    if (hasSub) next.subs = (c.subs ?? []).map(x => (x.taskId === id ? { ...x, text: title } : x));
    saveCard(next);
  }
}

export function renameCard(c: Card, text: string) {
  text = text.trim();
  if (!text || text === c.text) return;
  saveCard({ ...c, text });
  const title = firstLine(text);
  const t = c.taskId ? state.tasks[c.taskId] : undefined;
  if (t) { if (t.title !== title) saveTask({ ...t, title }); return; }
  // A card tracked on its own: its time entries and a running timer carry the name, so they follow
  for (const e of Object.values(state.entries)) if (e.taskId === c.id && e.note !== title) saveEntry({ ...e, note: title });
  const seg = state.timer.timer;
  if (seg && seg.taskId === c.id && seg.note !== title) saveTimer({ timer: { ...seg, note: title } });
}

export function renameSub(card: Card, subId: string, text: string) {
  text = text.trim();
  const sub = (card.subs ?? []).find(x => x.id === subId);
  if (!sub || !text || text === sub.text) return;
  if (sub.taskId && state.tasks[sub.taskId]) { renameTask(sub.taskId, text); return; }
  saveCard({ ...card, subs: (card.subs ?? []).map(x => (x.id === subId ? { ...x, text } : x)) });
}

export const NEXT_CAT: Record<Cat, Cat> = { work: 'learn', learn: 'life', life: 'work' };

// Change an activity's category after the fact. An activity is a task (or board card id) or a typed label. The change
// covers everything that belongs to it, so the Stats totals follow: its past time entries, its task and its board cards.
export function setActivityCat(ref: { taskId?: string | null; note?: string }, cat: Cat) {
  const key = (t?: string | null, n?: string) => (t ? t : 'n:' + ((n || '').trim().toLowerCase() || 'untitled'));
  const k = key(ref.taskId, ref.note);
  for (const e of Object.values(state.entries)) if (key(e.taskId, e.note) === k && e.cat !== cat) saveEntry({ ...e, cat });
  if (!ref.taskId) return;
  const t = state.tasks[ref.taskId];
  if (t && t.cat !== cat) saveTask({ ...t, cat });
  for (const c of Object.values(state.cards)) if ((c.taskId === ref.taskId || c.id === ref.taskId) && c.cat !== cat) saveCard({ ...c, cat });
}

// Tick a task off (or reopen it) and move its board card to match: done -> top of the Done lane, reopened -> Next up
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A past day marked not done becomes done when ticked (you did it after all); it cannot be reopened, it would only be closed again
export function toggleTaskDone(t: Task) { if (t.missed && t.repeat && t.due && t.due < dayKey()) setTaskDone(t, true); else setTaskDone(t, !t.done); }
// Close a task as not done (a recurring day you skipped). It counts as closed everywhere but is not counted as done.
export function markNotDone(t: Task) { setTaskDone(t, true, true); }
function setTaskDone(t: Task, done: boolean, missed = false) {
  saveTask({ ...t, done, doneAt: done ? now() : null, missed: missed || undefined });
  const laneIds = (state.settings.lanes?.length ? state.settings.lanes : DEFAULT_LANES).map(l => l.id);
  const doneLane = laneIds.includes('done') ? 'done' : laneIds[laneIds.length - 1];
  const todoLane = laneIds.includes('next') ? 'next' : laneIds[0];
  for (const c of Object.values(state.cards)) {
    if (c.taskId !== t.id) continue;
    const inLane = (l: string) => Object.values(state.cards).filter(x => x.lane === l && x.id !== c.id).map(x => x.pos);
    if (done && c.lane !== doneLane) saveCard({ ...c, lane: doneLane, pos: Math.min(1, ...inLane(doneLane)) - 1 });
    else if (!done && c.lane === doneLane) saveCard({ ...c, lane: todoLane, pos: Math.max(0, ...inLane(todoLane)) + 1 });
  }
}
// ---- recurring series ----
const parseDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const seriesIdOf = (t: Task) => (t.repeat ? t.id.replace(/^r_\d{4}-\d{2}-\d{2}_/, '') : undefined);
export const seriesList = () => state.settings.series ?? [];
// A recurring day before today (done or not done). Epics list only today's day of a series, not its whole history. The first
// day of a series made from an existing task keeps that task's own id, so the id is not checked here.
export const isPastRepeatDay = (t: Task, today = dayKey()) => !!seriesIdOf(t) && !!t.due && t.due < today;
// Done, and not just closed as not done: what an epic's progress counts.
export const isReallyDone = (t: Task) => t.done && !t.missed;
// Keep a series' epic in step when one of its days is moved into or out of an epic on the Board (future days follow).
function syncSeriesEpic(t: Task, epicId: string | undefined) {
  const sid = seriesIdOf(t);
  if (!sid || !seriesList().some(z => z.id === sid && z.epicId !== epicId)) return;
  putSeries(seriesList().map(z => (z.id === sid ? { ...z, epicId } : z)));
}
// Completing an epic pauses its series, reopening it resumes them. epicPaused marks that the epic's completion was applied, so a
// series you paused yourself stays paused on reopening, and one you resume by hand is not paused again. It is stored as a normal
// pause, so every device (older phone apps too) stops making days. A deleted epic changes nothing: a finished series stays stopped.
function syncEpicPauses() {
  let changed = false;
  const list = seriesList().map(sr => {
    const epic = sr.epicId ? state.cards[sr.epicId] : undefined;
    if (epic?.done && !sr.epicPaused && !sr.paused) { changed = true; return { ...sr, paused: true, epicPaused: true }; }
    if (sr.epicPaused && (epic ? !epic.done : !sr.epicId)) { changed = true; const { epicPaused: _e, paused: _p, ...rest } = sr; return rest; }
    return sr;
  });
  if (changed) putSeries(list);
}
// Is the series due on this day? Weekly keeps the start's weekday, monthly its day of the month (clamped to short months).
export function onRhythm(sr: Series, day: string): boolean {
  if (day < sr.start) return false;
  const d = parseDay(day), st = parseDay(sr.start);
  if (sr.repeat === 'weekdays') return d.getDay() > 0 && d.getDay() < 6;
  if (sr.repeat === 'weekly') return d.getDay() === st.getDay();
  if (sr.repeat === 'monthly') return d.getDate() === Math.min(st.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
  return true;
}
const instanceOf = (sid: string, day: string) => Object.values(state.tasks).find(t => t.due === day && seriesIdOf(t) === sid);
function putSeries(list: Series[]) { saveSettings({ series: list }); }
export function addSeries(x: Omit<Series, 'id'>, id = uid()) {
  putSeries([...seriesList().filter(z => z.id !== id), { ...x, id }]);
  ensureRecurring();
}
// Story points for a series (0 clears), set by hand: future days get them, and so does any open day already made.
export function setSeriesPts(id: string, pts: number) {
  const sr = seriesList().find(z => z.id === id); if (!sr) return;
  const { pts: _p, ptsBy: _b, ptsNote: _n, ...rest } = sr;
  putSeries(seriesList().map(z => (z.id === id ? (pts > 0 ? { ...rest, pts, ptsBy: 'manual' as const } : rest) : z)));
  for (const t of Object.values(state.tasks)) if (!t.done && seriesIdOf(t) === id) setTaskPts(t, pts);
}
// Edit a series; open days that belong to it follow (name, category, rhythm). Past days keep what they were.
export function updateSeries(id: string, patch: Partial<Omit<Series, 'id'>>) {
  const sr = seriesList().find(z => z.id === id); if (!sr) return;
  const next = { ...sr, ...patch };
  if (patch.paused === false && next.epicId && state.cards[next.epicId]?.done) next.epicPaused = true;   // resumed by hand under a finished epic: keep it running
  if (patch.paused) next.epicPaused = undefined;   // paused by hand: reopening the epic does not resume it
  putSeries(seriesList().map(z => (z.id === id ? next : z)));
  for (const t of Object.values(state.tasks)) {
    if (t.done || seriesIdOf(t) !== id) continue;
    if (t.title !== next.title) renameTask(t.id, next.title);
    const cur = state.tasks[t.id];
    if (cur && (cur.cat !== next.cat || cur.repeat !== next.repeat)) { saveTask({ ...cur, cat: next.cat, repeat: next.repeat }); for (const c of Object.values(state.cards)) if (c.taskId === t.id && c.cat !== next.cat) saveCard({ ...c, cat: next.cat }); }
    // Epic changed: the open day moves into the new epic (its own board card goes away) or back out as a free task
    const now2 = state.tasks[t.id];
    const want = next.epicId && state.cards[next.epicId] ? next.epicId : undefined;
    if (now2 && 'epicId' in patch && now2.epicId !== want) {
      if (want) { saveTask({ ...now2, epicId: want, ord: now() }); for (const c of Object.values(state.cards)) if (c.taskId === now2.id && !c.epic) removeCard(c.id); }
      else detachSubtask(now2.id);
    }
  }
  ensureRecurring();
}
// Delete a series: its open day goes too; finished and not-done days stay as history
export function deleteSeries(id: string) {
  putSeries(seriesList().filter(z => z.id !== id));
  for (const t of Object.values(state.tasks)) if (!t.done && seriesIdOf(t) === id) removeTask(t.id);
}
// The Repeat chip on a task row or card: turn a task into a series (it becomes the first day), change the rhythm, or stop it
export function setTaskRepeat(t: Task, repeat: Repeat | undefined) {
  const sid = seriesIdOf(t) ?? t.id;
  const exists = seriesList().some(z => z.id === sid);
  if (!repeat) { if (exists) putSeries(seriesList().filter(z => z.id !== sid)); saveTask({ ...t, repeat: undefined }); return; }
  if (exists) { updateSeries(sid, { repeat }); return; }
  const day = dayKey(), due = t.due && t.due >= day ? t.due : day;
  saveTask({ ...t, repeat, due });
  addSeries({ title: t.title, cat: t.cat, repeat, start: due, epicId: t.epicId, ...(taskPts(t) ? { pts: t.pts, ptsBy: t.ptsBy, ptsNote: t.ptsNote } : {}) }, sid);
}
// Old data: series used to live only in their tasks. Build the list once from every task that repeats.
function initSeries() {
  if (state.settings.seriesInit) return;
  const found: Record<string, Series> = {};
  const byDue = Object.values(state.tasks).filter(t => t.repeat).sort((a, b) => (a.due || '').localeCompare(b.due || ''));
  for (const t of byDue) {
    const sid = seriesIdOf(t)!;
    const prev = found[sid];
    found[sid] = { id: sid, title: t.title, cat: t.cat, repeat: t.repeat!, start: prev?.start || t.due || dayKey(), epicId: t.epicId };
  }
  const have = new Set(seriesList().map(z => z.id));
  saveSettings({ series: [...seriesList(), ...Object.values(found).filter(z => !have.has(z.id))], seriesInit: true });
}
// Runs after every sync (only once the cloud copy has been read, so deletes from other devices are known): close stale
// open days as not done, then make today's task for each series due today. Ids come from the day, so devices agree.
export function ensureRecurring() {
  if (!pruned) return;
  initSeries();
  syncEpicPauses();
  const day = dayKey();
  for (const t of Object.values(state.tasks)) if (t.repeat && !t.done && t.due && t.due < day && seriesIdOf(t)) markNotDone(t);
  for (const sr of seriesList()) {
    if (sr.paused || !onRhythm(sr, day)) continue;
    const id = `r_${day}_${sr.id}`;
    if (dead[sk('task', id)] || instanceOf(sr.id, day)) continue;
    const epicId = sr.epicId && state.cards[sr.epicId] ? sr.epicId : undefined;
    const sp = taskPts(sr);
    saveTask({ id, title: sr.title, cat: sr.cat, pts: sp, ptsBy: sp ? sr.ptsBy : undefined, ptsNote: sp ? sr.ptsNote : undefined, due: day, done: false, repeat: sr.repeat, epicId, ord: epicId ? now() : undefined });
  }
}

// Time shorter than this is an accidental start/stop: it is not saved, and not listed in Stats
export const MIN_ENTRY_MS = 30000;
export const MIN_LISTED_MS = 60000;

// Clean-up of accidental start/stop entries saved before the minimum existed. Runs after the first sync of a session.
export function pruneTinyEntries() {
  Object.values(state.entries).filter(e => e.end - e.start < MIN_ENTRY_MS).forEach(e => removeEntry(e.id));
}

export function removeTask(id: string) {
  const { [id]: _gone, ...rest } = state.tasks;
  const at = now();
  state = { ...state, tasks: rest };
  dead[sk('task', id)] = at;
  enqueue({ kind: 'task', id, op: 'delete', updatedAt: at });
  if (state.cards['c_' + id]) removeCard('c_' + id);      // the card that was made for this task goes with it
  // A task made by accident usually has a few seconds of tracked time: those go with it. Real time (a minute or more) is kept.
  const mine = Object.values(state.entries).filter(e => e.taskId === id);
  if (mine.length && mine.reduce((a, e) => a + (e.end - e.start), 0) < MIN_LISTED_MS) mine.forEach(e => removeEntry(e.id));
}
export function saveCard(c: Omit<Card, 'updatedAt'>) {
  const card = { ...c, updatedAt: now() };
  state = { ...state, cards: { ...state.cards, [c.id]: card } };
  delete dead[sk('card', c.id)];
  enqueue({ kind: 'card', id: c.id, op: 'put', data: card, updatedAt: card.updatedAt });
}
export function removeCard(id: string) {
  const gone = state.cards[id];
  const { [id]: _gone, ...rest } = state.cards;
  const at = now();
  state = { ...state, cards: rest };
  dead[sk('card', id)] = at;
  enqueue({ kind: 'card', id, op: 'delete', updatedAt: at });
  // Deleting a finished task's card must not make adoptTasks() recreate it (an open task always gets its card back)
  if (gone?.taskId && id !== 'c_' + gone.taskId) {
    dead[sk('card', 'c_' + gone.taskId)] = at;
    enqueue({ kind: 'card', id: 'c_' + gone.taskId, op: 'delete', updatedAt: at });
  }
}

// A task can be ticked somewhere that cannot move cards (the phone widget). When the board opens, move the card of any
// task that was completed after the card was last touched. Cards you dragged out of Done afterwards stay where you put them.
export function settleDoneTasks(laneIds: string[]) {
  if (!laneIds.length) return;
  const doneLane = laneIds.includes('done') ? 'done' : laneIds[laneIds.length - 1];
  for (const c of Object.values(state.cards)) {
    const t = c.taskId ? state.tasks[c.taskId] : undefined;
    if (!t?.done || !t.doneAt || c.lane === doneLane || t.doneAt <= c.updatedAt) continue;
    const top = Math.min(1, ...Object.values(state.cards).filter(x => x.lane === doneLane).map(x => x.pos));
    saveCard({ ...c, lane: doneLane, pos: top - 1 });
  }
}

// The other way round: a task reopened somewhere that cannot move cards (Claude) goes back to Next up, so open work is not
// left among the finished cards. A card changed in the last minute is left alone unless the task is newer: its task's own
// "done" may still be on the way from another device.
export function settleOpenTasks(laneIds: string[]) {
  if (!laneIds.includes('done')) return;
  for (const c of Object.values(state.cards)) {
    const t = c.taskId ? state.tasks[c.taskId] : undefined;
    if (!t || t.done || c.lane !== 'done' || (t.updatedAt <= c.updatedAt && now() - c.updatedAt < 60000)) continue;
    const lane = todoLaneId(laneIds);
    saveCard({ ...c, lane, pos: laneBottom(lane) });
  }
}

// A plain note (no task, not an epic) sitting in Done counts as finished work: give it a completed task so it is struck
// through on the Board and listed under Completed in Tasks. The id is derived from the card, so two devices make the same one.
// Also repairs a note whose task was deleted. Dragging it back out of Done reopens that task as usual.
export function completeDoneNotes(laneIds: string[]) {
  if (!laneIds.length) return;
  const doneLane = laneIds.includes('done') ? 'done' : laneIds[laneIds.length - 1];
  for (const c of Object.values(state.cards)) {
    if (c.lane !== doneLane || isEpic(c)) continue;
    if (c.taskId && state.tasks[c.taskId]) continue;
    const id = ('d_' + c.id).slice(0, 40);
    if (dead[sk('task', id)]) continue;
    saveTask({ id, title: firstLine(c.text), cat: c.cat, pts: 0, due: c.due ?? '', done: true, doneAt: c.updatedAt || Date.now() });
    saveCard({ ...c, taskId: id, due: undefined });
  }
}

// Every task gets a board card (id "c_<taskId>", so two devices make the same one). Open tasks go to
// "Next up", done ones to "Done". Tasks that are a card's subtask, or already have a card, are skipped. A card deleted
// earlier stays deleted only for a finished task: an open task is always on the Board (its card may have gone when the
// task was dropped into an epic that was deleted later).
// ---- epics and tasks ----
// An epic is a board card with epic = true and NO task of its own: it lives on the Board and its subtasks (tasks with
// epicId = the card) show it as their parent. Its own time and done state live on the card. Converting between the two
// moves everything across, so no tracked time is lost.
export const currentLaneIds = () => (state.settings.lanes?.length ? state.settings.lanes : DEFAULT_LANES).map(l => l.id);
export const doneLaneId = (ids = currentLaneIds()) => (ids.includes('done') ? 'done' : ids[ids.length - 1]);
export const todoLaneId = (ids = currentLaneIds()) => (ids.includes('next') ? 'next' : ids[0]);
export const isEpic = (c: Card) => c.epic ?? Object.values(state.tasks).some(t => t.epicId === c.id);

function dropTask(id: string) {       // remove the task item only (its card and time are handled by the caller)
  const { [id]: _g, ...rest } = state.tasks;
  const at = now();
  state = { ...state, tasks: rest };
  dead[sk('task', id)] = at;
  enqueue({ kind: 'task', id, op: 'delete', updatedAt: at });
}
function moveTime(from: string, to: string) {       // entries and a running timer follow when the activity id changes
  for (const e of Object.values(state.entries)) if (e.taskId === from) saveEntry({ ...e, taskId: to });
  const seg = state.timer.timer;
  if (seg && seg.taskId === from) saveTimer({ timer: { ...seg, taskId: to } });
}
const laneBottom = (lane: string) => Math.max(0, ...Object.values(state.cards).filter(x => x.lane === lane).map(x => x.pos)) + 1;
const laneTop = (lane: string) => Math.min(1, ...Object.values(state.cards).filter(x => x.lane === lane).map(x => x.pos)) - 1;

/** Task card -> epic: the task disappears from the Tasks page; its due date, category, done state and time go to the card. */
export function convertToEpic(cardId: string) {
  const c = state.cards[cardId];
  if (!c) return;
  const t = c.taskId ? state.tasks[c.taskId] : undefined;
  if (t) { moveTime(t.id, c.id); dropTask(t.id); }
  saveCard({ ...c, epic: true, taskId: null, split: undefined, cat: t?.cat ?? c.cat, due: t ? t.due : c.due, done: t ? t.done : c.done });
}

/** How long an epic that was turned into a task can be put back together. */
export const SPLIT_GRACE_MS = 24 * 3600 * 1000;
export const canRestoreEpic = (c: Card) => !c.epic && !!c.split && now() - c.split.at < SPLIT_GRACE_MS;

/**
 * Epic -> task card: the card gets a task of its own again, and every subtask becomes a free (epicless) task with its own card.
 * Its series leave it too, or their next days would be made inside an epic that is gone. The card and each task remember the
 * split, so restoreEpic() can reverse it on any device.
 */
export function convertToTask(cardId: string) {
  const c = state.cards[cardId];
  if (!c) return;
  const done = !!c.done, at = now();
  const ids = currentLaneIds();
  Object.values(state.tasks).filter(t => t.epicId === c.id).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0)).forEach((k, i) => {
    saveTask({ ...k, epicId: undefined, ord: undefined, split: { epic: c.id, at, ord: k.ord } });
    if (!state.cards['c_' + k.id]) saveCard({ id: 'c_' + k.id, text: k.title, lane: k.done ? doneLaneId(ids) : c.lane, pos: c.pos + (i + 1) / 1000, cat: k.cat, taskId: k.id });
  });
  const series = seriesList().filter(z => z.epicId === c.id).map(z => z.id);
  if (series.length) putSeries(seriesList().map(z => (z.epicId === c.id ? { ...z, epicId: undefined } : z)));
  const id = uid();
  saveTask({ id, title: firstLine(c.text), cat: c.cat, pts: 0, due: c.due ?? '', done, doneAt: done ? at : null });
  moveTime(c.id, id);
  saveCard({ ...c, epic: false, taskId: id, due: undefined, done: undefined, split: { at, series } });
}

/**
 * Undo convertToTask: the card is an epic again with the subtasks it had, in their old order. Anything changed since (a tick, a
 * name, a due date) is kept. A task deleted or moved into another epic meanwhile stays that way; days its series made since join it.
 */
export function restoreEpic(cardId: string) {
  const c = state.cards[cardId], split = c?.split;
  if (!c || !split || c.epic) return;
  convertToEpic(cardId);
  const since = dayKey(new Date(split.at));
  for (const t of Object.values(state.tasks)) {
    if (t.epicId) continue;
    const mine = t.split?.epic === cardId && t.split.at === split.at;
    const newDay = !mine && split.series.includes(seriesIdOf(t) ?? '') && t.due >= since;
    if (!mine && !newDay) continue;
    saveTask({ ...t, epicId: cardId, ord: mine ? t.split!.ord : now(), split: undefined });
    for (const x of Object.values(state.cards)) if (x.taskId === t.id) removeCard(x.id);
  }
  if (split.series.length) putSeries(seriesList().map(z => (split.series.includes(z.id) && !z.epicId ? { ...z, epicId: cardId } : z)));
  ensureRecurring();
}

/** Turn a task into an epic from anywhere (the Tasks page too): finds or makes its card first. */
export function convertTaskToEpic(taskId: string) {
  const t = state.tasks[taskId];
  if (!t || t.epicId) return;
  let c = Object.values(state.cards).find(x => x.taskId === taskId);
  if (!c) { adoptTasks(currentLaneIds()); c = Object.values(state.cards).find(x => x.taskId === taskId); }
  if (c) convertToEpic(c.id);
}

/** Drop a free task (or a plain card) into an epic: it becomes one of its subtasks and its own board card goes away. */
export function moveIntoEpic(cardId: string, epicId: string) {
  const c = state.cards[cardId], e = state.cards[epicId];
  if (!c || !e || c.id === e.id) return;
  let t = c.taskId ? state.tasks[c.taskId] : undefined;
  if (!t) {                                   // a jotted card with no task yet: make the task now
    const id = uid();
    saveTask({ id, title: firstLine(c.text), cat: c.cat, pts: 0, due: c.due ?? '', done: false });
    moveTime(c.id, id);
    t = state.tasks[id];
  }
  saveTask({ ...t, epicId, ord: now() });
  removeCard(c.id);
  syncSeriesEpic(t, epicId);
}

/** A subtask becomes a free task again (it gets its own board card next to the epic). */
export function detachSubtask(taskId: string) {
  const t = state.tasks[taskId];
  if (!t?.epicId) return;
  const epic = state.cards[t.epicId];
  saveTask({ ...t, epicId: undefined, ord: undefined });
  syncSeriesEpic(t, undefined);
  const ids = currentLaneIds();
  if (!state.cards['c_' + t.id]) saveCard({ id: 'c_' + t.id, text: t.title, lane: t.done ? doneLaneId(ids) : epic?.lane ?? todoLaneId(ids), pos: (epic?.pos ?? 0) + 0.5, cat: t.cat, taskId: t.id });
}

/** Check or uncheck an epic: its subtasks follow when checking, and the card moves to Done (or back to Next up). */
export function setEpicDone(cardId: string, done: boolean, tick: (t: Task) => void = toggleTaskDone) {
  const c = state.cards[cardId];
  if (!c) return;
  if (done) Object.values(state.tasks).filter(t => t.epicId === cardId && !t.done).forEach(tick);
  const ids = currentLaneIds(), dl = doneLaneId(ids);
  const lane = done ? dl : c.lane === dl ? todoLaneId(ids) : c.lane;
  saveCard({ ...c, done, lane, pos: lane === c.lane ? c.pos : done ? laneTop(lane) : laneBottom(lane) });
  ensureRecurring();   // its recurring tasks stop with it (or start again)
}

export function addSubtask(epic: Card, title: string) {
  title = title.trim().slice(0, 120);
  if (!title) return;
  saveTask({ id: uid(), title, cat: epic.cat, pts: 0, due: '', done: false, epicId: epic.id, ord: now() });
}

// One-off conversion of old in-card subtasks into real tasks (same ids on every device, so it is safe to run anywhere, repeatedly)
export function migrateSubs() {
  for (const c of Object.values(state.cards)) {
    const subs = c.subs ?? [];
    if (!subs.length) continue;
    subs.forEach((x, i) => {
      const id = x.taskId && state.tasks[x.taskId] ? x.taskId : 's_' + x.id;
      const t = state.tasks[id];
      if (t) { if (t.epicId !== c.id) saveTask({ ...t, epicId: c.id, ord: t.ord ?? c.updatedAt + i }); }
      else if (!dead[sk('task', id)]) saveTask({ id, title: x.text, cat: c.cat, pts: 0, due: '', done: x.done, doneAt: x.done ? now() : null, epicId: c.id, ord: c.updatedAt + i });
    });
    saveCard({ ...c, subs: undefined, epic: true });
  }
  // Older data: an epic that still has a task item of its own becomes a pure epic, like every other epic
  for (const c of Object.values(state.cards)) if (c.taskId && state.tasks[c.taskId] && isEpic(c)) convertToEpic(c.id);
}

export function adoptTasks(laneIds: string[]) {
  if (!laneIds.length) return;
  const cards = Object.values(state.cards);
  const taken = new Set<string>();
  cards.forEach(c => { if (c.taskId) taken.add(c.taskId); (c.subs ?? []).forEach(x => { if (x.taskId) taken.add(x.taskId); }); });
  const tail: Record<string, number> = {};
  cards.forEach(c => { tail[c.lane] = Math.max(tail[c.lane] ?? 0, c.pos); });
  const todo = laneIds.includes('next') ? 'next' : laneIds[0];
  const done = laneIds.includes('done') ? 'done' : laneIds[laneIds.length - 1];
  const fresh = Object.values(state.tasks).filter(t => !t.missed && !taken.has(t.id) && !(t.epicId && state.cards[t.epicId]) && !state.cards['c_' + t.id] && !(t.done && dead[sk('card', 'c_' + t.id)]));   // subtasks live inside their epic
  fresh.sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : a.done ? (b.doneAt || 0) - (a.doneAt || 0) : (a.due || '9').localeCompare(b.due || '9')));
  for (const t of fresh) {
    const lane = t.done ? done : todo;
    tail[lane] = (tail[lane] ?? 0) + 1;
    saveCard({ id: 'c_' + t.id, text: t.title, lane, pos: tail[lane], cat: t.cat, taskId: t.id });
  }
}
export function saveEntry(e: Omit<Entry, 'updatedAt'>) {
  const entry = { ...e, updatedAt: now() };
  state = { ...state, entries: { ...state.entries, [e.id]: entry } };
  enqueue({ kind: 'entry', id: e.id, op: 'put', data: entry, updatedAt: entry.updatedAt });
}
export function saveOuting(o: Omit<Outing, 'updatedAt'>) {
  const outing = { ...o, updatedAt: now() };
  state = { ...state, outings: { ...state.outings, [o.id]: outing } };
  enqueue({ kind: 'outing', id: o.id, op: 'put', data: outing, updatedAt: outing.updatedAt });
}
// Put an outing's time on a task. The rules are shared with the MCP server (see outings.mjs).
export function linkOuting(o: Outing, task: Pick<Task, 'id' | 'cat'>) {
  const { entry, outing } = linkOutingChanges(o, task, Object.values(state.entries));
  saveEntry(entry);
  saveOuting(outing);
}
export function removeEntry(id: string) {
  const { [id]: _gone, ...rest } = state.entries;
  const at = now();
  state = { ...state, entries: rest };
  dead[sk('entry', id)] = at;
  enqueue({ kind: 'entry', id, op: 'delete', updatedAt: at });
}
export function saveTimer(patch: Partial<Omit<TimerDoc, 'updatedAt'>>) {
  // Any change made here clears the phone's "paused by" mark
  const doc = { ...state.timer, pausedBy: undefined, ...patch, updatedAt: now() };
  state = { ...state, timer: doc };
  enqueue({ kind: 'timer', id: 'active', op: 'put', data: doc, updatedAt: doc.updatedAt });
}
export function saveSettings(patch: Partial<Omit<SettingsDoc, 'updatedAt'>>) {
  const doc = { ...state.settings, ...patch, updatedAt: now() };
  state = { ...state, settings: doc };
  enqueue({ kind: 'settings', id: 'main', op: 'put', data: doc, updatedAt: doc.updatedAt });
}

// --- food ---
export function saveFood(e: Omit<FoodEntry, 'updatedAt'>) {
  const item = { ...e, updatedAt: now() };
  state = { ...state, food: { ...state.food, [e.id]: item } };
  delete dead[sk('food', e.id)];
  enqueue({ kind: 'food', id: e.id, op: 'put', data: item, updatedAt: item.updatedAt });
}
export function removeFood(id: string) {
  const { [id]: _gone, ...rest } = state.food;
  const at = now();
  state = { ...state, food: rest };
  dead[sk('food', id)] = at;
  enqueue({ kind: 'food', id, op: 'delete', updatedAt: at });
}
export function saveFoodGoal(g: Omit<FoodGoal, 'updatedAt'>) {
  const doc = { ...g, updatedAt: now() };
  state = { ...state, foodGoal: doc };
  delete dead[sk('foodgoal', 'current')];
  enqueue({ kind: 'foodgoal', id: 'current', op: 'put', data: doc, updatedAt: doc.updatedAt });
}
export function saveRecipe(r: Omit<Recipe, 'updatedAt'>) {
  const item = { ...r, updatedAt: now() };
  state = { ...state, recipes: { ...state.recipes, [r.id]: item } };
  delete dead[sk('recipe', r.id)];
  enqueue({ kind: 'recipe', id: r.id, op: 'put', data: item, updatedAt: item.updatedAt });
}
/** Save an edit as a new version (new id, same family, prevId = old id, dated today); the old version is marked superseded. */
export function saveRecipeVersion(old: Recipe, next: Omit<Recipe, 'id' | 'updatedAt' | 'familyId' | 'prevId' | 'date' | 'superseded'>, date: string): string {
  const id = uid();
  const fam = old.familyId || old.id;
  // Supersede the edited version and any other open head of the family (e.g. when editing an older version)
  for (const r of Object.values(state.recipes)) {
    if ((r.familyId || r.id) !== fam || r.superseded || r.id === old.id) continue;
    const { updatedAt: _o, ...rest } = r;
    saveRecipe({ ...rest, superseded: true });
  }
  const { updatedAt: _u, ...prev } = old;
  saveRecipe({ ...prev, superseded: true });
  saveRecipe({ ...next, id, familyId: fam, prevId: old.id, date, superseded: undefined });
  return id;
}
/** Archive (or restore) every version of a recipe family. */
export function archiveRecipe(familyId: string, archived = true) {
  for (const r of Object.values(state.recipes)) {
    if ((r.familyId || r.id) !== familyId || !!r.archived === archived) continue;
    const { updatedAt: _u, ...rest } = r;
    saveRecipe({ ...rest, archived: archived || undefined });
  }
}
const currentRecipes = () => state.recipes;
/** All recipe versions (by id); re-renders only when recipes change. */
export const useRecipes = () => useSyncExternalStore(subscribe, currentRecipes);
const foodSnap = { state: null as TrackState | null, view: { entries: {} as Record<string, FoodEntry>, goal: null as FoodGoal | null, burn: {} as Record<string, Burn> } };
const currentFood = () => {
  if (foodSnap.state?.food !== state.food || foodSnap.state?.foodGoal !== state.foodGoal || foodSnap.state?.burn !== state.burn) foodSnap.view = { entries: state.food, goal: state.foodGoal, burn: state.burn };
  foodSnap.state = state;
  return foodSnap.view;
};
/** Food entries (by id), the goal and exercise burn (by date); re-renders only when food data changes. */
export const useFood = () => useSyncExternalStore(subscribe, currentFood);

// --- shopping list ---
export function saveShop(item: ShopItem) {
  const next = { ...item, updatedAt: now() };
  state = { ...state, shop: { ...state.shop, [item.id]: next } };
  delete dead[sk('shop', item.id)];
  enqueue({ kind: 'shop', id: item.id, op: 'put', data: next, updatedAt: next.updatedAt });
}
export function removeShop(id: string) {
  const { [id]: _gone, ...rest } = state.shop;
  const at = now();
  state = { ...state, shop: rest };
  dead[sk('shop', id)] = at;
  enqueue({ kind: 'shop', id, op: 'delete', updatedAt: at });
}
export const currentShop = () => state.shop;
/** Every product by id, on the list or bought before; re-renders only when one changes. */
export const useShop = () => useSyncExternalStore(subscribe, currentShop);
export const currentTasks = () => state.tasks;

// --- sync ---
interface Remote { kind: Kind; id: string; data?: any; deleted?: boolean; updatedAt: number }

function localStamp(kind: Kind, id: string): number | undefined {
  if (kind === 'task') return state.tasks[id]?.updatedAt;
  if (kind === 'card') return state.cards[id]?.updatedAt;
  if (kind === 'entry') return state.entries[id]?.updatedAt;
  if (kind === 'outing') return state.outings[id]?.updatedAt;
  if (kind === 'food') return state.food[id]?.updatedAt;
  if (kind === 'recipe') return state.recipes[id]?.updatedAt;
  if (kind === 'foodgoal') return state.foodGoal?.updatedAt;
  if (kind === 'burn') return state.burn[id]?.updatedAt;
  if (kind === 'shop') return state.shop[id]?.updatedAt;
  if (kind === 'timer') return state.timer.updatedAt || undefined;
  return state.settings.updatedAt || undefined;
}

function applyRemote(items: Remote[]) {
  let next = state;
  for (const r of items) {
    const key = sk(r.kind, r.id);
    if (pending[key] && pending[key].updatedAt >= r.updatedAt) continue;     // our newer change is still waiting to go out
    const mine = Math.max(localStamp(r.kind, r.id) ?? -1, dead[key] ?? -1);
    if (mine >= r.updatedAt) continue;
    if (r.deleted) {
      dead[key] = r.updatedAt;
      if (r.kind === 'task') { const { [r.id]: _g, ...rest } = next.tasks; next = { ...next, tasks: rest }; }
      if (r.kind === 'card') { const { [r.id]: _g, ...rest } = next.cards; next = { ...next, cards: rest }; }
      if (r.kind === 'entry') { const { [r.id]: _g, ...rest } = next.entries; next = { ...next, entries: rest }; }
      if (r.kind === 'outing') { const { [r.id]: _g, ...rest } = next.outings; next = { ...next, outings: rest }; }
      if (r.kind === 'food') { const { [r.id]: _g, ...rest } = next.food; next = { ...next, food: rest }; }
      if (r.kind === 'recipe') { const { [r.id]: _g, ...rest } = next.recipes; next = { ...next, recipes: rest }; }
      if (r.kind === 'foodgoal') next = { ...next, foodGoal: null };
      if (r.kind === 'burn') { const { [r.id]: _g, ...rest } = next.burn; next = { ...next, burn: rest }; }
      if (r.kind === 'shop') { const { [r.id]: _g, ...rest } = next.shop; next = { ...next, shop: rest }; }
    } else if (r.data) {
      delete dead[key];
      const val = { ...r.data, updatedAt: r.updatedAt };
      if (r.kind === 'task') next = { ...next, tasks: { ...next.tasks, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'card') next = { ...next, cards: { ...next.cards, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'entry') next = { ...next, entries: { ...next.entries, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'outing') next = { ...next, outings: { ...next.outings, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'food') next = { ...next, food: { ...next.food, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'recipe') next = { ...next, recipes: { ...next.recipes, [r.id]: { ...val, id: r.id, familyId: val.familyId || r.id, ingredients: Array.isArray(val.ingredients) ? val.ingredients : [] } } };
      if (r.kind === 'foodgoal') next = { ...next, foodGoal: val };
      if (r.kind === 'burn') next = { ...next, burn: { ...next.burn, [r.id]: { ...val, date: val.date || r.id } } };
      if (r.kind === 'shop') next = { ...next, shop: { ...next.shop, [r.id]: { ...val, id: r.id } } };
      if (r.kind === 'timer') next = { ...next, timer: { ...emptyState().timer, ...val } };
      if (r.kind === 'settings') next = { ...next, settings: { ...emptyState().settings, ...val } };
    }
  }
  if (next !== state) { state = next; persist(); emit(); }
}

let syncing = false;
let pruned = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let organizer = true;   // false for someone without the Organizer: skip its housekeeping, which writes tasks and settings

function syncSoon() {
  if (!started) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(); }, 600);
}

export async function syncNow(): Promise<void> {
  if (!started || syncing) return;
  syncing = true;
  setStatus({ syncing: true, error: null });
  try {
    let refused: string | null = null;
    for (const [key, p] of Object.entries({ ...pending })) {
      try {
        if (p.op === 'put') await apiService.putTrack(p.kind, p.id, p.data, p.updatedAt);
        else await apiService.deleteTrack(p.kind, p.id, p.updatedAt);
      } catch (e: any) {
        if (e?.status !== 403) throw e;
        refused = e.message;   // that item's section was switched off: keep it, and let the others through
        continue;
      }
      if (pending[key]?.updatedAt === p.updatedAt) delete pending[key];   // keep it if a newer change arrived meanwhile
      persist();
    }
    applyRemote(await apiService.fetchTrack());
    if (organizer) {
      if (!pruned) { pruned = true; pruneTinyEntries(); migrateSubs(); }
      ensureRecurring();
    }
    setStatus({ syncing: false, lastSync: now(), error: refused });
  } catch (e: any) {
    setStatus({ syncing: false, error: navigator.onLine ? (e?.message || 'Sync failed') : 'Offline' });
  } finally {
    syncing = false;
  }
}

// Start syncing the signed-in person's items. Returns a function that stops it.
export function startSync({ hasOrganizer }: { hasOrganizer: boolean }): () => void {
  started = true;
  organizer = hasOrganizer;
  void syncNow();
  // While the timer is running, check every 5 s so a pause from the phone shows up quickly; otherwise every 30 s
  let beat = 0;
  const poll = setInterval(() => {
    beat++;
    const running = !!state.timer.timer?.since;
    if (document.visibilityState === 'visible' && (running || beat % 6 === 0)) void syncNow();
  }, 5000);
  // When midnight passes: re-read (hidden future repeats show) and sync, which closes yesterday's open days and makes today's
  let day = dayKey();
  const dayWatch = setInterval(() => { if (dayKey() !== day) { day = dayKey(); emit(); void syncNow(); } }, 30000);
  const wake = () => { if (document.visibilityState === 'visible') { if (dayKey() !== day) { day = dayKey(); emit(); } void syncNow(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('focus', wake);
  return () => {
    started = false;
    clearInterval(poll);
    clearInterval(dayWatch);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
    window.removeEventListener('focus', wake);
    if (timer) clearTimeout(timer);
  };
}
