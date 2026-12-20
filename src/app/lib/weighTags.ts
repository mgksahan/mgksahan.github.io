// Weigh-in conditions: did Sahan poop before stepping on the scale, and had he already had his
// pre-workout / morning drink (~400-500 ml)? See docs/food-app.md ("Weigh-in tags").
//
// Stored as one pseudo-exercise row per date in the fitness table (like __SESSION_STATE__), NOT on the
// Body Weight row: the Renpho sync rewrites every Body Weight row daily with a full PutItem, which would
// wipe any extra field. Row: raw_logs = 'poop,drink' | 'poop' | 'drink' | 'none', one_rep_max_kg = the
// drink weight subtracted for that day (0 when no drink). Writes ride the gym's offline queue.
import { apiService } from '../../apiService';

export const WEIGH_TAGS = '__WEIGH_TAGS__';
export const DEFAULT_DRINK_KG = 0.45;

export interface WeighTag { poop: boolean; drink: boolean; drinkKg: number }

const KEY = 'weigh_tags_v1';          // date -> tag (offline cache)
const DIRTY_KEY = 'weigh_tags_dirty'; // dates changed here and maybe not yet in the cloud
const DRINK_KEY = 'weigh_drink_kg';   // default drink weight for new tags

const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked: memory only */ } };

let tags: Record<string, WeighTag> = typeof window !== 'undefined' ? read(KEY, {}) : {};
let dirty: Record<string, true> = typeof window !== 'undefined' ? read(DIRTY_KEY, {}) : {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const getWeighTags = () => tags;
export const subscribeWeighTags = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const getDrinkKg = () => { const v = Number(read(DRINK_KEY, DEFAULT_DRINK_KG)); return v > 0 && v < 3 ? v : DEFAULT_DRINK_KG; };
export const setDrinkKg = (kg: number) => { if (kg > 0 && kg < 3) write(DRINK_KEY, Math.round(kg * 100) / 100); emit(); };

export const hasTag = (t?: WeighTag | null) => !!t && (t.poop || t.drink);
/** Weight with the drink taken off. Poop is not adjusted (too variable): it is only a tag. */
export const adjustedKg = (kg: number, t?: WeighTag | null) => t?.drink ? Math.round((kg - t.drinkKg) * 100) / 100 : kg;
export const tagText = (t?: WeighTag | null) => !t ? '' : [t.poop ? 'post-poop' : 'pre-poop', t.drink ? `+drink ${t.drinkKg} kg` : ''].filter(Boolean).join(' · ');

const encode = (t: WeighTag) => [t.poop && 'poop', t.drink && 'drink'].filter(Boolean).join(',') || 'none';

/** Cloud rows (fetchFitnessHistory(WEIGH_TAGS)) -> date -> tag. 'none' rows (cleared) are dropped. */
export function tagsFromRows(rows: unknown): Record<string, WeighTag> {
  const out: Record<string, WeighTag> = {};
  if (!Array.isArray(rows)) return out;
  for (const r of rows as { workout_date?: string; raw_logs?: string; one_rep_max_kg?: number }[]) {
    const d = (r.workout_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const parts = String(r.raw_logs || '').split(',').map(s => s.trim());
    const poop = parts.includes('poop'), drink = parts.includes('drink');
    if (!poop && !drink) continue;
    const kg = Number(r.one_rep_max_kg);
    out[d] = { poop, drink, drinkKg: drink ? (kg > 0 && kg < 3 ? kg : DEFAULT_DRINK_KG) : 0 };
  }
  return out;
}

let inflight: Promise<void> | null = null;
let lastFetch = 0;
/** Pull tags from the cloud. Local edits not yet confirmed by the cloud win. Throttled to once a minute unless forced. */
export function refreshWeighTags(force = false): Promise<void> {
  if (inflight) return inflight;
  if (!force && Date.now() - lastFetch < 60_000) return Promise.resolve();
  lastFetch = Date.now();
  inflight = apiService.fetchFitnessHistory(WEIGH_TAGS).then((rows: unknown) => {
    if (!Array.isArray(rows)) return;
    const cloud = tagsFromRows(rows);
    const next: Record<string, WeighTag> = { ...cloud };
    for (const d of Object.keys(dirty)) {
      const mine = tags[d], theirs = cloud[d];
      if ((mine ? encode(mine) : 'none') === (theirs ? encode(theirs) : 'none')) delete dirty[d];
      else if (mine) next[d] = mine; else delete next[d];
    }
    tags = next;
    write(KEY, tags); write(DIRTY_KEY, dirty); emit();
  }).catch(() => { /* offline: keep the cache */ }).finally(() => { inflight = null; });
  return inflight;
}

/** Set (or clear) the tag for a weigh-in date. Saved locally at once, queued to the cloud (works offline). */
export function setWeighTag(date: string, t: { poop: boolean; drink: boolean; drinkKg?: number }) {
  const tag: WeighTag = { poop: t.poop, drink: t.drink, drinkKg: t.drink ? (t.drinkKg ?? tags[date]?.drinkKg ?? getDrinkKg()) : 0 };
  if (hasTag(tag)) tags = { ...tags, [date]: tag };
  else { tags = { ...tags }; delete tags[date]; }
  dirty[date] = true;
  write(KEY, tags); write(DIRTY_KEY, dirty); emit();
  const kg = tag.drinkKg;
  void import('./offlineLog').then(m => m.queueLog({
    exercise_name: WEIGH_TAGS, workout_date: date, raw_logs: encode(tag), set_types: '',
    one_rep_max_kg: kg, one_rep_max_lbs: Math.round(kg * 2.2046226218 * 100) / 100, total_volume_lbs: 0, source: 'peak',
  }));
}
