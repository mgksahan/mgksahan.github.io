import { useEffect, useMemo, useState } from 'react';
import { apiService } from '../../apiService';
import { workingSets, epley, LB_PER_KG, type FitnessRow } from './gymPlan';
import { SHORT_NAME } from './strengthStandards';

// Strength trend for the /app hub: is each key lift getting stronger over its last few sessions?
// Lifts: the ranked compound lifts (bench, squat, barbell row) plus weighted pull-ups.
// Per session: best estimated 1RM (Epley) over working sets. Pull-ups are total load (body + added); old rows that
// logged added weight only get the nearest body weight added (same rule as gymPlan's pullUpTotal).
// Trend: least-squares slope across the last N sessions, as % of their mean per session, times (N-1) = the
// fitted change over the window. Within ±1% counts as flat.

export const TREND_LIFTS = ['Barbell Bench Press', 'Barbell Squat', 'Barbell Row', 'Weighted Pull-Up'];
export const TREND_SESSIONS = 5;
const FLAT_PCT = 1;
const CACHE_KEY = 'hub_lift_rows_v1';

export type Dir = 'up' | 'flat' | 'down';
export interface LiftTrend {
  name: string;
  short: string;
  sessions: { date: string; e1rm: number }[]; // oldest first, at most TREND_SESSIONS
  pct: number | null; // fitted change across the window, %
  dir: Dir | null; // null = fewer than 2 sessions
}
export interface StrengthTrend { lifts: LiftTrend[]; up: number; down: number; flat: number; rated: number; dir: Dir | null }

type Slim = Pick<FitnessRow, 'workout_date' | 'raw_logs' | 'set_types'>;
const slim = (rows: unknown): Slim[] => (Array.isArray(rows) ? rows as FitnessRow[] : [])
  .filter(r => r && /^\d{4}-\d{2}-\d{2}/.test(r.workout_date || '') && r.raw_logs)
  .map(r => ({ workout_date: r.workout_date.slice(0, 10), raw_logs: r.raw_logs, set_types: r.set_types }));

function readCache(): Record<string, Slim[]> {
  try {
    const own = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    if (Object.keys(own).length) return own;
    // First visit: borrow the gym page's offline copy so the hub has something to show before the fetch lands
    const peak = JSON.parse(localStorage.getItem('peak_history_cache') || '{}');
    return Object.fromEntries(TREND_LIFTS.map(n => [n, slim(peak[n])]));
  } catch { return {}; }
}

// History rows for TREND_LIFTS, fetched like the rest of the gym code and cached offline in localStorage.
export function useLiftRows(): Record<string, Slim[]> {
  const [rows, setRows] = useState<Record<string, Slim[]>>(readCache);
  useEffect(() => {
    let live = true;
    Promise.all(TREND_LIFTS.map(n => apiService.fetchFitnessHistory(n).then((r: unknown) => [n, slim(r)] as const).catch(() => null)))
      .then(res => {
        const got = res.filter((x): x is readonly [string, Slim[]] => !!x && x[1].length > 0);
        if (!live || !got.length) return;
        setRows(cur => {
          const next = { ...cur, ...Object.fromEntries(got) };
          try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* storage full */ }
          return next;
        });
      });
    return () => { live = false; };
  }, []);
  return rows;
}

// Body weight (kg) on or before a date, else the earliest known; weights sorted oldest first
function bodyLbAt(weights: { date: string; kg: number }[], date: string): number {
  if (!weights.length) return 0;
  let w = weights[0].kg;
  for (const x of weights) { if (x.date <= date) w = x.kg; else break; }
  return w * LB_PER_KG;
}

export function sessionE1RMs(name: string, rows: Slim[], weights: { date: string; kg: number }[]): { date: string; e1rm: number }[] {
  const pull = name === 'Weighted Pull-Up';
  const byDate = new Map<string, number>();
  for (const r of rows) {
    const bw = pull ? bodyLbAt(weights, r.workout_date) : 0;
    // Epley gets loose past ~12 reps; use those sets only when nothing heavier was done
    const sets = workingSets(r as FitnessRow);
    const pool = sets.some(s => s.reps <= 12) ? sets.filter(s => s.reps <= 12) : sets;
    const best = Math.max(0, ...pool.map(s => epley(pull && bw && s.lb < bw * 0.6 ? s.lb + bw : s.lb, s.reps)));
    if (best > 0) byDate.set(r.workout_date, Math.max(best, byDate.get(r.workout_date) || 0));
  }
  return [...byDate].sort((a, b) => a[0].localeCompare(b[0])).map(([date, e1rm]) => ({ date, e1rm }));
}

export function trendOf(values: number[]): { pct: number | null; dir: Dir | null } {
  const n = values.length;
  if (n < 2) return { pct: null, dir: null };
  const mx = (n - 1) / 2, my = values.reduce((a, v) => a + v, 0) / n;
  let sxy = 0, sxx = 0;
  values.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; });
  const pct = my > 0 ? (sxy / sxx) * (n - 1) / my * 100 : 0;
  return { pct, dir: pct > FLAT_PCT ? 'up' : pct < -FLAT_PCT ? 'down' : 'flat' };
}

export function strengthTrend(rows: Record<string, Slim[]>, weights: { date: string; kg: number }[]): StrengthTrend {
  const ws = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const lifts = TREND_LIFTS.map(name => {
    const sessions = sessionE1RMs(name, rows[name] || [], ws).slice(-TREND_SESSIONS);
    return { name, short: SHORT_NAME[name] || name, sessions, ...trendOf(sessions.map(s => s.e1rm)) };
  });
  const rated = lifts.filter(l => l.dir);
  const up = rated.filter(l => l.dir === 'up').length, down = rated.filter(l => l.dir === 'down').length;
  const dir: Dir | null = !rated.length ? null : up > down ? 'up' : down > up ? 'down' : 'flat';
  return { lifts, up, down, flat: rated.length - up - down, rated: rated.length, dir };
}

export function useStrengthTrend(weights: { date: string; kg: number }[]): StrengthTrend {
  const rows = useLiftRows();
  return useMemo(() => strengthTrend(rows, weights), [rows, weights]);
}
