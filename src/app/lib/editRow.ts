import { FitnessRow, LB_PER_KG } from './gymPlan';
import { LogPayload, SetType, lbToKg } from './offlineLog';

// Fixing a session after it was logged. A day's exercise is one cloud row (see docs/gym-app.md), so an edit rebuilds the
// whole row. Whatever was not touched keeps its stored value: a weight you leave alone keeps its exact kg, and when only
// tags or the note change, the stored 1RM and volume stay as they are.
// The Android app has the same rules in GymLog.kt (editSets / editedPayload): change them together.

export interface EditSet {
  lb: string;          // as typed. Pull-ups: added weight, when the row holds total load
  reps: string;
  type: SetType;
  offsetLb: number;    // body weight inside the stored weight (pull-ups only, else 0)
  stored?: { kg: string; lb: string };   // what the row held; missing for a set added in the editor
}

const PULL_UP = 'Weighted Pull-Up';
const r2 = (n: number) => Math.round(n * 100) / 100;

// Body weight on a day: the latest weigh-in on or before it (the first one before any), 0 when there are none
export function bodyWeightOn(rows: FitnessRow[], date: string): number {
  const all = rows.filter(r => /^\d{4}-\d{2}-\d{2}/.test(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
    .sort((a, b) => a.workout_date.localeCompare(b.workout_date));
  const upTo = all.filter(r => r.workout_date.slice(0, 10) <= date.slice(0, 10));
  return Number((upTo[upTo.length - 1] ?? all[0])?.one_rep_max_lbs) || 0;
}

export function editSets(row: FitnessRow, bodyWeightLb: number): EditSet[] {
  const types = row.set_types ? row.set_types.split(',') : [];
  const sets = (row.raw_logs || '').split(',').map((s, i) => {
    const [kg, reps] = s.split('x');
    return { kg, lb: (parseFloat(kg) || 0) * LB_PER_KG, reps: parseInt(reps) || 0, type: types[i] };
  }).filter(s => s.reps > 0);
  const max = Math.max(0, ...sets.map(s => s.lb));
  return sets.map(s => {
    const offsetLb = row.exercise_name === PULL_UP && bodyWeightLb > 0 && s.lb >= bodyWeightLb * 0.6 ? bodyWeightLb : 0;
    const lb = String(Math.round(Math.max(0, s.lb - offsetLb) * 10) / 10);
    // Rows from before set types were stored: light sets count as warm-ups, like everywhere else
    const type = (s.type || (row.set_types || s.lb >= max * 0.75 ? 'default' : 'warm-up')) as SetType;
    return { lb, reps: String(s.reps), type, offsetLb, stored: { kg: s.kg, lb } };
  });
}

const parse = (v: string) => (/^\s*\d*[.,]?\d+\s*$|^\s*\d+[.,]\s*$/.test(v) ? parseFloat(v.replace(',', '.')) : NaN);

// The row to save, or null when a set has no weight or no whole number of reps
export function editedPayload(row: FitnessRow, sets: EditSet[], note: string, bodyWeightLb: number): LogPayload | null {
  const next = sets.map(s => {
    const typed = parse(s.lb), reps = parse(s.reps);
    if (Number.isNaN(typed) || !Number.isInteger(reps) || reps < 1) return null;
    const kept = s.stored && parse(s.stored.lb) === typed;
    const kg = kept ? s.stored!.kg : String(lbToKg(typed + s.offsetLb));
    return { kg, lb: kept ? (parseFloat(kg) || 0) * LB_PER_KG : typed + s.offsetLb, reps, type: s.type };
  });
  if (!next.length || next.some(s => !s)) return null;
  const all = next as { kg: string; lb: number; reps: number; type: SetType }[];

  const shape = (l: { kg: string; reps: number | string; type: SetType }[]) => l.map(s => `${s.kg}x${s.reps}${s.type === 'warm-up' ? 'w' : ''}`).join(',');
  const before = editSets(row, bodyWeightLb).map(s => ({ kg: s.stored!.kg, reps: s.reps, type: s.type }));
  const stats = { orm: Number(row.one_rep_max_lbs), vol: Number(row.total_volume_lbs) };
  const keep = shape(before) === shape(all) && stats.orm > 0 && stats.vol > 0;
  const best = Math.max(0, ...all.filter(s => s.type !== 'warm-up' && s.reps <= 10).map(s => (parseFloat(s.kg) || 0) * (1 + s.reps / 30)));
  return {
    exercise_name: row.exercise_name,
    workout_date: row.workout_date,
    raw_logs: all.map(s => `${s.kg}x${s.reps}`).join(','),
    set_types: all.map(s => s.type).join(','),
    one_rep_max_kg: keep ? Number(row.one_rep_max_kg) || r2(stats.orm / LB_PER_KG) : r2(best),
    one_rep_max_lbs: keep ? stats.orm : r2(best * LB_PER_KG),
    total_volume_lbs: keep ? stats.vol : r2(all.reduce((n, s) => n + s.lb * s.reps, 0)),
    ...(note.trim() ? { notes: note.trim() } : {}),
    source: 'peak',   // so the Jefit sync leaves the edited row alone
  };
}
