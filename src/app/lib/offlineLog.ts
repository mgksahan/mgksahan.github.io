import { apiService } from '../../apiService';

// Workout logging that survives bad signal. Each exercise/day is one row in the cloud
// (POST /fitness replaces the whole row), so we always queue the LATEST full set list for that
// key. Retrying is safe: the same payload just overwrites itself. Anything that can't be sent
// stays in localStorage and goes out when the phone is back online.

export interface LogPayload {
  exercise_name: string;
  workout_date: string;
  raw_logs: string;
  set_types: string;
  one_rep_max_kg: number;
  one_rep_max_lbs: number;
  total_volume_lbs: number;
  notes?: string;
  source: 'peak';
}

interface Entry { payload: LogPayload; v: number }

const KEY = 'peak_pending_logs';
const LB_PER_KG = 2.2046226218;

export interface SyncStatus { pending: number; syncing: boolean; error: string | null }

let queue: Record<string, Entry> = {};
let syncing = false;
let error: string | null = null;
let counter = 0;
const listeners = new Set<() => void>();

try {
  queue = JSON.parse(localStorage.getItem(KEY) || '{}');
  counter = Math.max(0, ...Object.values(queue).map(e => e.v));
} catch { queue = {}; }

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(queue)); } catch { /* storage full or blocked: still in memory */ } };
const emit = () => listeners.forEach(l => l());

export const getSyncStatus = (): SyncStatus => ({ pending: Object.keys(queue).length, syncing, error });
export const subscribeSync = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

// Rows still waiting to be sent, laid over the server's copy, so an edit doesn't seem to vanish on a reload
export const isQueued = (exercise: string, date: string) => `${exercise}|${date}` in queue;
export function withQueued<T extends { workout_date: string }>(exercise: string, rows: T[]): (T | LogPayload)[] {
  const mine = Object.values(queue).map(e => e.payload).filter(p => p.exercise_name === exercise);
  if (!mine.length) return rows;
  return [...rows.filter(r => !mine.some(p => p.workout_date === r.workout_date)), ...mine]
    .sort((a, b) => a.workout_date.localeCompare(b.workout_date));
}

export async function flushLogs(): Promise<void> {
  if (syncing || !Object.keys(queue).length) return;
  syncing = true; error = null; emit();
  try {
    for (const [key, entry] of Object.entries(queue)) {
      await apiService.createFitnessLog(entry.payload);
      // Only drop it if nothing newer was queued for the same key while we were sending
      if (queue[key]?.v === entry.v) delete queue[key];
      save();
      emit();
    }
  } catch (e: any) {
    error = navigator.onLine ? (e?.message || 'Sync failed') : 'Offline';
  } finally {
    syncing = false; emit();
  }
}

export function queueLog(payload: LogPayload) {
  queue[`${payload.exercise_name}|${payload.workout_date}`] = { payload, v: ++counter };
  save(); emit();
  void flushLogs();
}

// Cloud-synced "is today's workout finished?" marker, so every device agrees. One pseudo-exercise row per day
// (like Body Weight); raw_logs is 'open' or 'finished'. Rides the same queue, so it also works offline.
export const SESSION_STATE = '__SESSION_STATE__';
export function markSession(date: string, state: 'open' | 'finished') {
  queueLog({
    exercise_name: SESSION_STATE, workout_date: date, raw_logs: state, set_types: '',
    one_rep_max_kg: 0, one_rep_max_lbs: 0, total_volume_lbs: 0, source: 'peak',
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushLogs());
  setInterval(() => { if (Object.keys(queue).length) void flushLogs(); }, 30000);
  setTimeout(() => void flushLogs(), 1500);
}

// --- building a row from what was entered ---

export type SetType = 'warm-up' | 'default' | 'drop' | 'failure';
export interface DraftSet { lb: number; reps: number; type: SetType; done: boolean }

export const lbToKg = (lb: number) => Math.round((lb / LB_PER_KG) * 100) / 100;

// Pull-ups: the app shows ADDED weight; Jefit and the cloud store total load (body + added).
// `base` = sets already in the cloud row for this exercise today (from an earlier session): they are
// kept exactly as stored (baseRaw/baseTypes) and this session's sets are added after them.
export function buildPayload(
  exercise: string, date: string, sets: DraftSet[],
  opts: { isPullUp: boolean; bodyWeightLb: number; base?: DraftSet[]; baseRaw?: string; baseTypes?: string; notes?: string },
): LogPayload | null {
  const mine = sets.filter(s => s.done && s.reps > 0);
  if (!mine.length) return null;
  const base = opts.base ?? [];
  const all = [...base, ...mine];
  const total = (s: DraftSet) => (opts.isPullUp ? s.lb + opts.bodyWeightLb : s.lb);
  const best = Math.max(0, ...all.filter(s => s.type !== 'warm-up' && s.reps <= 10).map(s => lbToKg(total(s)) * (1 + s.reps / 30)));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const raw = [opts.baseRaw, ...mine.map(s => `${lbToKg(total(s))}x${s.reps}`)].filter(Boolean).join(',');
  const types = [opts.baseTypes || base.map(s => s.type).join(','), ...mine.map(s => s.type)].filter(Boolean).join(',');
  return {
    exercise_name: exercise,
    workout_date: date,
    raw_logs: raw,
    set_types: types,
    one_rep_max_kg: r2(best),
    one_rep_max_lbs: r2(best * LB_PER_KG),
    total_volume_lbs: r2(all.reduce((sum, s) => sum + total(s) * s.reps, 0)),
    ...(opts.notes && opts.notes.trim() ? { notes: opts.notes.trim() } : {}),
    source: 'peak',
  };
}
