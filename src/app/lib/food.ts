// Food app targets math. Pure functions (no React, no store), kept identical to the backend's copy.
// See docs/food-app.md for the rules.
import type { Burn, FoodEntry, FoodGoal, Meal, Portion, Recipe } from './trackStore';
import { adjustedKg, getWeighTags, hasTag, refreshWeighTags, type WeighTag } from './weighTags';

export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_LABEL: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
export const KCAL_PER_KG = 7700;
export const DEFAULT_ACTIVITY = 1.45;
export const DEFAULT_PROTEIN_PER_KG = 1.8;
/** Share of tracked exercise calories added to the target (trackers overestimate burn by 20-50%). */
export const EXERCISE_FACTOR = 0.6;

/** kg is the weight trends use: the scale reading minus the drink when that weigh-in is tagged (see weighTags.ts). */
export interface Weigh { date: string; kg: number; raw?: number; tag?: WeighTag }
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

/** Renpho rows from apiService.fetchFitnessHistory('Body Weight'): { workout_date, one_rep_max_lbs } -> kg, one per day (last wins).
 *  Tagged weigh-ins come back adjusted (drink subtracted) with the scale reading in `raw`. */
export function weighInsFromFitness(rows: unknown): Weigh[] {
  if (!Array.isArray(rows)) return [];
  const by: Record<string, number> = {};
  for (const r of rows as { workout_date?: string; one_rep_max_lbs?: number }[]) {
    const d = (r.workout_date || '').slice(0, 10), lbs = Number(r.one_rep_max_lbs);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && lbs > 0) by[d] = Math.round(lbs / 2.20462 * 10) / 10;
  }
  // Weigh-in tags (pooped / had the drink) live in their own rows; apply the cached copy and refresh it for next time.
  const tags = getWeighTags();
  if (typeof window !== 'undefined') void refreshWeighTags();
  return Object.entries(by).map(([date, kg]): Weigh => {
    const tag = tags[date];
    return hasTag(tag) ? { date, kg: adjustedKg(kg, tag), raw: kg, tag } : { date, kg };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// --- quick add ---
/** "Latte 180", "latte, 180 kcal" -> name and kcal. A single digit is an amount ("eggs 2"), not calories. */
export function parseQuick(text: string): { name: string; kcal: number | null } {
  const t = text.trim();
  const m = t.match(/^(.*\S?)[\s,]+(\d{2,4})\s*(?:k?cals?)?$/i);
  return m && /[a-z\u00c0-\uffff]/i.test(m[1]) ? { name: m[1].replace(/[\s,]+$/, ''), kcal: Number(m[2]) } : { name: t, kcal: null };
}

/**
 * Foods logged in the 60 days up to `day`, one per name + amount, with their latest numbers. The most usual come first: each
 * time counts, recent times and this meal's times count more. Foods already in this meal on `day` are left out.
 * `all` (for searching): everything ever logged, later days and this meal included.
 */
export function usualFoods(entries: FoodEntry[], day: string, meal: Meal, all = false): { entry: FoodEntry; timesAtMeal: number }[] {
  const from = addDays(day, -60);
  const key = (e: FoodEntry) => `${e.name.trim().toLowerCase()}|${(e.qty || '').trim().toLowerCase()}`;
  const by = new Map<string, { entry: FoodEntry; timesAtMeal: number; score: number }>();
  for (const e of entries) {
    if (!e.name.trim() || (!all && (e.date < from || e.date > day))) continue;
    const k = key(e), cur = by.get(k) ?? { entry: e, timesAtMeal: 0, score: 0 };
    if (e.date > cur.entry.date || (e.date === cur.entry.date && e.updatedAt > cur.entry.updatedAt)) cur.entry = e;
    if (e.meal === meal) cur.timesAtMeal++;
    cur.score += 0.97 ** Math.abs(dayNum(day) - dayNum(e.date)) * (e.meal === meal ? 3 : 1);
    by.set(k, cur);
  }
  const have = new Set(all ? [] : entries.filter(e => e.date === day && e.meal === meal).map(key));
  return [...by.entries()].filter(([k]) => !have.has(k)).map(([, v]) => v).sort((a, b) => b.score - a.score);
}

// --- recipes (see docs/food-app.md) ---
/** Batch totals: the sum of the ingredients (never stored). */
export const recipeTotals = (r: Pick<Recipe, 'ingredients'>): Totals => sum((r.ingredients || []) as unknown as FoodEntry[]);
export const familyOf = (r: Recipe) => r.familyId || r.id;

/** Every version of a family, newest first. */
export function versionsOf(all: Record<string, Recipe>, familyId: string): Recipe[] {
  const list = Object.values(all).filter(r => familyOf(r) === familyId);
  const byId = Object.fromEntries(list.map(r => [r.id, r]));
  const depth = (r: Recipe) => { let n = 0, c: Recipe | undefined = r; const seen = new Set<string>(); while (c?.prevId && !seen.has(c.id)) { seen.add(c.id); c = byId[c.prevId]; n++; } return n; };
  // Newest first: by date, then by place in the prevId chain (versions made the same day)
  return list.sort((a, b) => b.date.localeCompare(a.date) || depth(b) - depth(a) || b.updatedAt - a.updatedAt);
}

/** The latest version of each family (not superseded when possible), newest families first. */
export function latestRecipes(all: Record<string, Recipe>, includeArchived = false): Recipe[] {
  const by: Record<string, Recipe[]> = {};
  for (const r of Object.values(all)) (by[familyOf(r)] ??= []).push(r);
  const out: Recipe[] = [];
  for (const list of Object.values(by)) {
    const prevIds = new Set(list.map(r => r.prevId).filter(Boolean));
    const sorted = list.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
    // Head = not superseded and nothing points back to it; fall back to the newest if versions made elsewhere disagree
    const head = sorted.find(r => !r.superseded && !prevIds.has(r.id)) ?? sorted.find(r => !r.superseded) ?? sorted[0];
    if (includeArchived || !head.archived) out.push(head);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

/** Share of the batch a portion is; null when the recipe lacks servings / cooked weight for that mode. */
export function portionFraction(r: Pick<Recipe, 'servings' | 'cookedWeightG'>, p: Portion): number | null {
  if ('fraction' in p) return p.fraction > 0 ? p.fraction : null;
  if ('servings' in p) return r.servings && p.servings > 0 ? p.servings / r.servings : null;
  return r.cookedWeightG && p.grams > 0 ? p.grams / r.cookedWeightG : null;
}

const FRACTIONS: [number, string][] = [[1, 'whole batch'], [1 / 2, '1/2'], [1 / 3, '1/3'], [2 / 3, '2/3'], [1 / 4, '1/4'], [3 / 4, '3/4'], [1 / 5, '1/5'], [1 / 6, '1/6'], [1 / 8, '1/8']];
const trim = (n: number) => String(Math.round(n * 100) / 100);
/** Text for the entry's qty: "1/4 of batch", "350 g", "1.5 servings". */
export function portionText(p: Portion): string {
  if ('grams' in p) return `${trim(p.grams)} g`;
  if ('servings' in p) return `${trim(p.servings)} serving${p.servings === 1 ? '' : 's'}`;
  const f = FRACTIONS.find(([v]) => Math.abs(v - p.fraction) < 0.001);
  return f ? (f[0] === 1 ? f[1] : `${f[1]} of batch`) : `${trim(p.fraction * 100)}% of batch`;
}

/** The food entry fields for a portion of a recipe version: totals x fraction, rounded to 1 decimal. */
export function portionEntry(r: Recipe, p: Portion) {
  const f = portionFraction(r, p) ?? 0;
  const t = recipeTotals(r);
  const r1 = (n: number) => Math.round(n * f * 10) / 10;
  const anyFibre = r.ingredients.some(i => i.fibre != null);
  const sources = new Set(r.ingredients.map(i => i.source));
  return {
    name: r.name, qty: portionText(p), recipeId: r.id, portion: p,
    kcal: Math.round(t.kcal * f), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat),
    ...(anyFibre ? { fibre: r1(t.fibre) } : {}),
    source: (sources.has('estimate') ? 'estimate' : sources.size === 1 && sources.has('label') ? 'label' : 'manual') as FoodEntry['source'],
  };
}

// --- amounts ---
const UNICODE_FRAC: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };
/** The leading number of an amount: "3 pieces" 3, "1/4 cup" 0.25, "1 1/2 cups" 1.5, "½ bowl" 0.5, "x2" 2. null when there is none. */
export function qtyNumber(qty: string | undefined): number | null {
  const s = (qty || '').trim().replace(/^[x×]\s*/i, '');
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)/);
  if (m && +m[3]) return +m[1] + +m[2] / +m[3];
  m = s.match(/^(\d+(?:\.\d+)?)\s*([½⅓⅔¼¾⅛])/);
  if (m) return +m[1] + UNICODE_FRAC[m[2]];
  m = s.match(/^(\d+)\/(\d+)/);
  if (m) return +m[2] ? +m[1] / +m[2] : null;
  m = s.match(/^(\d*\.?\d+)/);
  if (m) return +m[1];
  if (s[0] in UNICODE_FRAC) return UNICODE_FRAC[s[0]];
  return null;
}

/** Macros (and a recipe portion) scaled by `ratio`: kcal whole, grams to 1 decimal. */
export function scaleEntry<T extends Pick<FoodEntry, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'portion'>>(e: T, ratio: number): Pick<FoodEntry, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'portion'> {
  const r1 = (n: number) => Math.round(n * ratio * 10) / 10;
  const p = e.portion;
  const portion: Portion | undefined = !p ? undefined : 'grams' in p ? { grams: r1(p.grams) } : 'servings' in p ? { servings: Math.round(p.servings * ratio * 100) / 100 } : { fraction: p.fraction * ratio };
  return {
    kcal: Math.round((e.kcal || 0) * ratio), protein: r1(e.protein || 0), carbs: r1(e.carbs || 0), fat: r1(e.fat || 0),
    fibre: e.fibre != null ? r1(e.fibre) : undefined, portion,
  };
}
