// Food app targets math. Pure functions (no React, no store), kept identical to the backend's copy.
// See docs/food-app.md for the rules.
import type { Burn, FoodEntry, FoodGoal, Meal } from './trackStore';

export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_LABEL: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
export const KCAL_PER_KG = 7700;
export const DEFAULT_ACTIVITY = 1.45;
export const DEFAULT_PROTEIN_PER_KG = 1.8;
/** Share of tracked exercise calories added to the target (trackers overestimate burn by 20-50%). */
export const EXERCISE_FACTOR = 0.6;

export interface Weigh { date: string; kg: number }
export interface Totals { kcal: number; protein: number; carbs: number; fat: number; fibre: number }
export type Method = 'adaptive' | 'mifflin' | 'weight33' | 'mifflin12' | 'weight27';
export interface Targets {
  maintenance: number | null;     // base maintenance (excludes exercise when burn data exists)
  method: Method | null;
  baseKcal: number | null;        // kcalOverride ?? maintenance + rate (no exercise)
  kcal: number | null;            // today's target = baseKcal + exercise today
  exercise: number;               // kcal added today (EXERCISE_FACTOR x active)
  hasBurn: boolean;               // burn data in the last 28 days: base excludes exercise
  bmr: number | null;             // used to turn totalKcal into active kcal
  protein: number | null; carbs: number | null; fat: number | null;
  weight: number | null;          // latest weigh-in (or the goal's start weight)
  slopeKgPerWeek: number | null;  // trend over the last 28 days (adaptive only)
  loggedDays: number; weighIns: number;
  projected: string | null;       // date the target weight is reached at ratePerWeek
}

// --- dates (local, YYYY-MM-DD) ---
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k: string, n: number) => { const d = parseYmd(k); d.setDate(d.getDate() + n); return ymd(d); };
export const todayKey = () => ymd(new Date());
const dayNum = (k: string) => Math.round(parseYmd(k).getTime() / 86400000);

export const zero = (): Totals => ({ kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 });
export function sum(entries: FoodEntry[]): Totals {
  const t = zero();
  for (const e of entries) { t.kcal += e.kcal || 0; t.protein += e.protein || 0; t.carbs += e.carbs || 0; t.fat += e.fat || 0; t.fibre += e.fibre || 0; }
  return t;
}
/** date -> totals for that day */
export function dailyTotals(entries: FoodEntry[]): Record<string, Totals> {
  const out: Record<string, Totals> = {};
  const by: Record<string, FoodEntry[]> = {};
  for (const e of entries) (by[e.date] ??= []).push(e);
  for (const [d, list] of Object.entries(by)) out[d] = sum(list);
  return out;
}

/** Least-squares slope of weight over time, kg per day. Needs 2+ points on different days. */
export function slopeKgPerDay(ws: Weigh[]): number | null {
  if (ws.length < 2) return null;
  const xs = ws.map(w => dayNum(w.date)), ys = ws.map(w => w.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return den ? num / den : null;
}

export const latestWeight = (ws: Weigh[]) => (ws.length ? [...ws].sort((a, b) => a.date.localeCompare(b.date))[ws.length - 1].kg : null);

export function mifflin(kg: number, heightCm: number, age: number, sex: 'm' | 'f') {
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161);
}

/** BMR: Mifflin-St Jeor when height, age and sex are set, else weight x 22. */
export function bmrFor(weight: number | null, goal: FoodGoal | null): number | null {
  if (!weight) return null;
  return goal?.heightCm && goal?.age && goal?.sex ? mifflin(weight, goal.heightCm, goal.age, goal.sex) : weight * 22;
}

/** Share of the day gone: 1 for past days, now/24h for today, 0 for future days. */
export function dayFraction(day: string, today: string, now = new Date()): number {
  if (day < today) return 1;
  if (day > today) return 0;
  return (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
}

/** Active (exercise) kcal for a day: activeKcal, else totalKcal minus the BMR share of the day so far, else 0. */
export function activeFor(b: Burn | undefined, bmr: number | null, frac: number): number {
  if (!b) return 0;
  if (b.activeKcal != null) return Math.max(0, b.activeKcal);
  if (b.totalKcal != null) return Math.max(0, b.totalKcal - (bmr ?? 0) * frac);
  return 0;
}

/** kcal added to a day's target for exercise. */
export const exerciseKcal = (b: Burn | undefined, bmr: number | null, frac: number) => Math.round(EXERCISE_FACTOR * activeFor(b, bmr, frac));

/** Fat = 25% of kcal, carbs = the rest after protein. */
export function macroSplit(kcal: number | null, protein: number | null) {
  const fat = kcal ? Math.round(kcal * 0.25 / 9) : null;
  const carbs = kcal && protein !== null && fat !== null ? Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)) : null;
  return { fat, carbs };
}

/**
 * Daily targets.
 * maintenance: adaptive when the 28 days before today have >= 10 days with food logged and >= 2 weigh-ins
 *   (avg daily kcal on logged days - weight slope kg/day x 7700); else Mifflin-St Jeor x activity when height, age and sex
 *   are set; else latest weight x 33. Today is left out of the window because it is not finished yet.
 * kcal = kcalOverride ?? round(maintenance + ratePerWeek x 7700 / 7). protein = proteinPerKg x latest weight.
 * fat = 25% of kcal, carbs = the rest.
 * Exercise (burn kind, from Health Connect): when any burn exists in the last 28 days the base excludes exercise:
 *   adaptive also subtracts avg(EXERCISE_FACTOR x active) over the logged days; formula = Mifflin x 1.2, else weight x 27.
 *   Today's kcal = base + round(EXERCISE_FACTOR x active today). kcalOverride replaces only the base part.
 */
export function computeTargets(entries: FoodEntry[], weights: Weigh[], goal: FoodGoal | null, today = todayKey(),
  burn: Record<string, Burn> = {}, now = new Date()): Targets {
  const from = addDays(today, -28);
  const inWin = (d: string) => d >= from && d < today;
  const days = dailyTotals(entries.filter(e => inWin(e.date)));
  const logged = Object.values(days);
  const recentW = weights.filter(w => w.date >= from && w.date <= today);
  const weight = latestWeight(weights) ?? goal?.startWeight ?? null;

  const bmr = bmrFor(weight, goal);
  const hasBurn = Object.values(burn).some(b => b.date >= from && b.date <= today);

  let maintenance: number | null = null, method: Method | null = null, slope: number | null = null;
  const s = slopeKgPerDay(recentW);
  if (logged.length >= 10 && recentW.length >= 2 && s !== null) {
    const avg = logged.reduce((a, t) => a + t.kcal, 0) / logged.length;
    const ex = hasBurn ? Object.keys(days).reduce((a, d) => a + EXERCISE_FACTOR * activeFor(burn[d], bmr, 1), 0) / logged.length : 0;
    maintenance = avg - s * KCAL_PER_KG - ex; method = 'adaptive'; slope = s * 7;
  } else if (weight && goal?.heightCm && goal?.age && goal?.sex) {
    const m = mifflin(weight, goal.heightCm, goal.age, goal.sex);
    if (hasBurn) { maintenance = m * 1.2; method = 'mifflin12'; }
    else { maintenance = m * (goal.activity || DEFAULT_ACTIVITY); method = 'mifflin'; }
  } else if (weight) {
    if (hasBurn) { maintenance = weight * 27; method = 'weight27'; }
    else { maintenance = weight * 33; method = 'weight33'; }
  }
  if (maintenance !== null) maintenance = Math.round(maintenance);

  const rate = goal?.ratePerWeek ?? 0;
  const baseKcal = goal?.kcalOverride ?? (maintenance !== null ? Math.round(maintenance + rate * KCAL_PER_KG / 7) : null);
  const exercise = exerciseKcal(burn[today], bmr, dayFraction(today, today, now));
  const kcal = baseKcal !== null ? baseKcal + exercise : null;
  const protein = weight ? Math.round((goal?.proteinPerKg || DEFAULT_PROTEIN_PER_KG) * weight) : null;
  const { fat, carbs } = macroSplit(kcal, protein);

  let projected: string | null = null;
  if (goal && weight && rate) {
    const togo = goal.targetWeight - weight;
    if (Math.abs(togo) < 0.05) projected = today;
    else if (Math.sign(togo) === Math.sign(rate)) projected = addDays(today, Math.ceil(togo / rate * 7));
  }
  return { maintenance, method, baseKcal, kcal, exercise, hasBurn, bmr: bmr !== null ? Math.round(bmr) : null, protein, carbs, fat, weight, slopeKgPerWeek: slope, loggedDays: logged.length, weighIns: recentW.length, projected };
}

export const METHOD_LABEL: Record<Method, string> = {
  adaptive: 'Adaptive (your intake vs weight trend)',
  mifflin: 'Mifflin-St Jeor × activity',
  weight33: 'Body weight × 33',
  mifflin12: 'Mifflin-St Jeor × 1.2 (sedentary; exercise added daily)',
  weight27: 'Body weight × 27 (exercise added daily)',
};

/** Renpho rows from apiService.fetchFitnessHistory('Body Weight'): { workout_date, one_rep_max_lbs } -> kg, one per day (last wins). */
export function weighInsFromFitness(rows: unknown): Weigh[] {
  if (!Array.isArray(rows)) return [];
  const by: Record<string, number> = {};
  for (const r of rows as { workout_date?: string; one_rep_max_lbs?: number }[]) {
    const d = (r.workout_date || '').slice(0, 10), lbs = Number(r.one_rep_max_lbs);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && lbs > 0) by[d] = Math.round(lbs / 2.20462 * 10) / 10;
  }
  return Object.entries(by).map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
}
