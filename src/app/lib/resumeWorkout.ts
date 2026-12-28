import { type FitnessRow, type RoutineDay, alternativesFor, assignedSessions } from './gymPlan';
import { SESSION_STATE, type DraftSet, type LogPayload } from './offlineLog';

// Reopening a workout that was finished by accident. Finish (and Discard) keep a copy of the session for the rest of
// the day; resuming puts it back as the unfinished workout. On another device there is no copy, so the workout is
// rebuilt from the sets saved in the cloud. Ported to Android in GymLog.kt / GymRepository.kt: change them together.

export const SESSION_KEY = 'peak_active_session';
const FINISHED_KEY = 'peak_finished_session';
const FINISHED_DATE = 'peak_finished_date';

export interface SavedDraft { name: string; sets: DraftSet[]; base: DraftSet[]; baseRaw?: string; baseTypes?: string; note: string; baseNote?: string }
export interface SavedSession {
  v: 2; date: string; dayId: string; startedAt: number; extras: string[]; drafts: Record<string, SavedDraft>;
  reopened?: boolean; // just reopened: check each draft against the saved row first (see draftMatchesRow)
}

const read = (key: string, today: string): SavedSession | null => {
  try {
    const s = JSON.parse(localStorage.getItem(key) || 'null');
    return s && s.v === 2 && s.date === today ? s : null;
  } catch { return null; }
};
const hasTicks = (s: SavedSession | null): s is SavedSession => !!s && Object.values(s.drafts || {}).some(d => d.sets?.some(x => x.done));

/** This device's unfinished workout from today, if any. */
export const readSession = (today: string) => read(SESSION_KEY, today);

/** Finish or discard: the workout is no longer open, but can be resumed until the end of the day. */
export function closeSession(today: string) {
  try {
    const s = read(SESSION_KEY, today);
    if (hasTicks(s)) localStorage.setItem(FINISHED_KEY, JSON.stringify(s));
    localStorage.removeItem(SESSION_KEY);
    localStorage.setItem(FINISHED_DATE, today);
  } catch { /* storage full or blocked */ }
}

type History = Record<string, FitnessRow[]>;
const on = (rows: FitnessRow[] | undefined, date: string) => (rows || []).find(r => r.workout_date.slice(0, 10) === date);
const loggedInApp = (history: History, today: string) => Object.keys(history).filter(n => {
  const r = on(history[n], today);
  return !!r?.raw_logs && r.source !== 'jefit' && n !== 'Body Weight' && !n.startsWith('__');
});

/** Today's workout was finished and has sets to go back to. */
export function canReopen(history: History, today: string): boolean {
  const marker = on(history[SESSION_STATE], today)?.raw_logs;
  let finished = marker === 'finished';
  try { finished ||= !marker && localStorage.getItem(FINISHED_DATE) === today; } catch { /* ignore */ }
  return finished && (loggedInApp(history, today).length > 0 || hasTicks(read(FINISHED_KEY, today)));
}

/** The plan day today's finished workout belongs to: from this device's copy, else worked out from the sets. */
export function finishedDay(history: History, today: string, days: RoutineDay[], nextDay: number): RoutineDay {
  const open = read(SESSION_KEY, today);
  const copy = hasTicks(open) ? open : read(FINISHED_KEY, today);
  const inferred = assignedSessions(history).find(s => s.date.slice(0, 10) === today)?.day ?? nextDay;
  return days.find(d => d.id === copy?.dayId) ?? days.find(d => Number(d.day_index) === inferred) ?? days[0];
}

/** Make today's finished workout the unfinished one again. The caller also writes the cloud marker. */
export function reopenSession(history: History, today: string, day: RoutineDay) {
  // A second workout already started today is the one to go back to
  const open = read(SESSION_KEY, today);
  const copy = hasTicks(open) ? open : read(FINISHED_KEY, today);
  const planned = new Set(day.exercises.flatMap(e => [e.name, ...alternativesFor(e.name)]).map(n => n.trim()));
  const session: SavedSession = copy && copy.dayId === day.id ? copy : {
    v: 2, date: today, dayId: day.id, startedAt: Date.now(), drafts: {},
    extras: loggedInApp(history, today).filter(n => !planned.has(n.trim())),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, reopened: true }));
    localStorage.removeItem(FINISHED_KEY);
    localStorage.removeItem(FINISHED_DATE);
  } catch { /* storage full: the workout is rebuilt from the saved sets */ }
}

/**
 * Whether a kept draft still says the same as today's saved rows. It doesn't when the sets were edited after Finish, or
 * on another device; the workout screen then starts from the saved row, so an edit is never overwritten.
 */
export function draftMatchesRow(names: string[], name: string, payload: LogPayload | null, history: History, today: string): boolean {
  if (!names.some(n => on(history[n], today))) return true; // nothing saved for this exercise: keep what was typed
  const row = on(history[name], today);
  return !!row && !!payload && payload.raw_logs === row.raw_logs && payload.set_types === (row.set_types ?? '') && (payload.notes ?? '') === (row.notes ?? '');
}
