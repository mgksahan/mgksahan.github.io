// Training plan for the /gym landing page.
//
// Main lifts (bench, squat, weighted pull-up) use a top set + back-offs on a
// 4-week wave (5s, 4s, 3s, 2s). The estimated max (E) is replayed from history
// since PLAN_START:
//   - top set prescribed at ~1 rep in reserve: E / (1 + (reps + 1) / 30)
//   - hit it (Epley of what you did >= Epley of what was prescribed): E += bump
//     (or jumps to your actual Epley if that is higher)
//   - miss it: E resets to the Epley of what you did, never below 95% of your
//     best E in the last 60 days (97.5% when one rep short at the target weight)
//   - two misses in a row, or every 4th completed cycle: next week is a deload
// Accessories use double progression in 8-12 reps, from the weight he has recently shown he can do in that range
// (see planAccessory): never from a heavy low-rep set or a drop set.
//
// Pull-ups: every session counts with that day's body weight (rows from onDayWeight), and targets are that day's body
// weight plus added weight in 5 lb steps.
//
// All weights here are in lb; FitnessTracker stores kg in raw_logs.

export interface RoutineExercise {
  name: string;
  setcount: number;
  timer: number;
}

export interface RoutineDay {
  id: string;
  name: string;
  day_index: string;
  exercises: RoutineExercise[];
}

export interface Routine {
  id: string;
  name: string;
  description: string;
  days: RoutineDay[];
}

export interface FitnessRow {
  exercise_name: string;
  workout_date: string;
  raw_logs?: string;
  set_types?: string;
  one_rep_max_kg?: number;
  one_rep_max_lbs?: number;
  total_volume_lbs?: number;
  notes?: string;
  source?: string;
  body_lb?: number;       // set by onDayWeight, never saved: the body weight this row is based on
  shown_lb?: number;      // set by onDayWeight, never saved: the body weight it was logged with, which set the plates shown then
  stored?: FitnessRow;    // set by onDayWeight, never saved: the row as it is in the cloud (editing needs it)
}

export interface LoggedSet {
  lb: number;
  reps: number;
  type: string; // warm-up | default | failure | drop
}

export function getPowerbuildingRoutine(): Routine {
  return {
    id: 'powerbuilding',
    name: 'Powerbuilding Routine',
    description: 'Autoregulated 5-day cycle combining powerlifting peaking (Bench, Squat, Pull-Ups) with non-erasable bodybuilder accessories.',
    days: [
      {
        id: 'pb-day-1',
        name: 'Day 1: Powerbuilding Push A (Bench Focus)',
        day_index: '1',
        exercises: [
          { name: 'Barbell Bench Press', setcount: 4, timer: 180 },
          { name: 'Barbell Incline Bench Press', setcount: 4, timer: 120 },
          { name: 'Machine Deltoid Raise', setcount: 4, timer: 90 },
          { name: 'unilateral tricep machine extension blue machine ', setcount: 4, timer: 120 },
          { name: 'Machine Ab Crunch', setcount: 4, timer: 120 }
        ]
      },
      {
        id: 'pb-day-2',
        name: 'Day 2: Powerbuilding Pull + Squats A (Squat & Pull-Up Focus)',
        day_index: '2',
        exercises: [
          { name: 'Weighted Pull-Up', setcount: 3, timer: 240 },
          { name: 'Barbell Squat', setcount: 5, timer: 240 },
          { name: 'Barbell Row', setcount: 3, timer: 120 },
          { name: 'Close Grip Cable Seated Row', setcount: 4, timer: 120 },
          { name: 'Machine Reverse Fly', setcount: 4, timer: 90 },
          { name: 'Machine Bicep Curls Unilateral', setcount: 4, timer: 90 }
        ]
      },
      {
        id: 'pb-day-3',
        name: 'Day 3: Shoulders, Abs & Arms (Accessory Day)',
        day_index: '3',
        exercises: [
          { name: 'Machine Deltoid Raise', setcount: 6, timer: 90 },
          { name: 'Machine Ab Crunch', setcount: 5, timer: 90 },
          { name: 'unilateral tricep machine extension blue machine ', setcount: 5, timer: 120 },
          { name: 'Machine Bicep Curls Unilateral', setcount: 5, timer: 90 }
        ]
      },
      {
        id: 'pb-day-4',
        name: 'Day 4: Powerbuilding Push B (Bench Focus)',
        day_index: '4',
        exercises: [
          { name: 'Barbell Bench Press', setcount: 4, timer: 180 },
          { name: 'Dumbbell Incline Bench Press', setcount: 4, timer: 120 },
          { name: 'Machine Deltoid Raise', setcount: 4, timer: 90 },
          { name: 'Dumbbell Seated One-Arm Tricep Extension', setcount: 4, timer: 120 },
          { name: 'Machine Ab Crunch', setcount: 4, timer: 120 }
        ]
      },
      {
        id: 'pb-day-5',
        name: 'Day 5: Powerbuilding Pull + Squats B (Squat & Pull-Up Focus)',
        day_index: '5',
        exercises: [
          { name: 'Weighted Pull-Up', setcount: 3, timer: 240 },
          { name: 'Barbell Squat', setcount: 5, timer: 240 },
          { name: 'Barbell Row', setcount: 3, timer: 120 },
          { name: 'Cable Seated Row', setcount: 4, timer: 120 },
          { name: 'Dumbbell Seated Bent-Over Reverse Fly', setcount: 4, timer: 90 },
          { name: 'Dumbbell Alternating Bicep Curl', setcount: 4, timer: 90 }
        ]
      }
    ]
  };
}

// The old tracker saves all its routines to the cloud. Powerbuilding always comes from code so there is
// one source of truth; the other (older) routines keep their saved copies.
export function withCodeRoutine(saved: Routine[]): Routine[] {
  const code = getPowerbuildingRoutine();
  return saved.some(r => r.id === code.id) ? saved.map(r => (r.id === code.id ? code : r)) : [...saved, code];
}

// Working sets per accessory, by day. These override the routine's set counts (which were arbitrary)
// and aim for roughly 10 hard sets a week for delts, arms and abs and 12+ for back, on top of what the
// main lifts already give chest, back and triceps. Main lifts ignore this: top set + back-offs.
const ACCESSORY_SETS: Record<string, Record<string, number>> = {
  '1': { 'Barbell Incline Bench Press': 3, 'Machine Deltoid Raise': 3, 'unilateral tricep machine extension blue machine ': 2, 'Machine Ab Crunch': 3 },
  '2': { 'Barbell Row': 3, 'Close Grip Cable Seated Row': 3, 'Machine Reverse Fly': 3, 'Machine Bicep Curls Unilateral': 3 },
  '3': { 'Machine Deltoid Raise': 4, 'Machine Ab Crunch': 3, 'unilateral tricep machine extension blue machine ': 4, 'Machine Bicep Curls Unilateral': 3 },
  '4': { 'Dumbbell Incline Bench Press': 3, 'Machine Deltoid Raise': 3, 'Dumbbell Seated One-Arm Tricep Extension': 2, 'Machine Ab Crunch': 3 },
  '5': { 'Barbell Row': 3, 'Cable Seated Row': 3, 'Dumbbell Seated Bent-Over Reverse Fly': 3, 'Dumbbell Alternating Bicep Curl': 3 },
};

export const accessorySets = (dayIndex: string, name: string, fallback: number) => ACCESSORY_SETS[dayIndex]?.[name] ?? fallback;

// Shown on the workout screen. Day 3 has no heavy lift to tire him first, so it is easy to overdo the muscles the bench
// day after it needs. Advice only: the planned sets stay as they are.
const HOLD_BACK_TRICEPS = 'Hold back: bench is your next session. Leave about 2 reps in every set and stop after 3 sets.';
const HOLD_BACK_DELTS = "Train these as normal, but don't grind the last set: bench is your next session.";
const EFFORT_NOTES: Record<string, Record<string, string>> = {
  '3': {
    'unilateral tricep machine extension blue machine': HOLD_BACK_TRICEPS,
    'Dumbbell Seated One-Arm Tricep Extension': HOLD_BACK_TRICEPS,
    'Machine Deltoid Raise': HOLD_BACK_DELTS,
    'Dumbbell Seated Side Lateral Raise': HOLD_BACK_DELTS,
  },
};

export const effortNote = (dayIndex: string, name: string): string | null => EFFORT_NOTES[dayIndex]?.[name.trim()] ?? null;

// --- Constants ---

export const PLAN_START = '2026-10-13'; // first session judged by the plan; its week (Mon 2026-10-12) is week 1
export const LB_PER_KG = 2.2046226218;
export const MAIN_LIFTS = ['Barbell Bench Press', 'Barbell Squat', 'Weighted Pull-Up'];
const WAVE_REPS = [5, 4, 3, 2];
const BUMP_LB: Record<string, number> = { 'Barbell Bench Press': 1.25, 'Barbell Squat': 2.5, 'Weighted Pull-Up': 1.25 };
const BACKOFF = { sets: 3, reps: 6, pct: 0.85 };
const DELOAD = { pct: 0.70, reps: 5, backoffSets: 2 };
export const SESSIONS_PER_WEEK = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

// --- Helpers ---

export const epley = (lb: number, reps: number) => lb * (1 + reps / 30);
export const roundTo = (lb: number, step: number) => Math.round(lb / step) * step;
export const toKg = (lb: number) => lb / LB_PER_KG;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const parseDay = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const mondayOf = (s: string) => {
  const t = parseDay(s);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY_MS).toISOString().slice(0, 10);
};

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseSets(row: FitnessRow): LoggedSet[] {
  const types = row.set_types ? row.set_types.split(',') : [];
  return (row.raw_logs || '').split(',').map((s, i) => {
    const [w, r] = s.split('x');
    return { lb: (parseFloat(w) || 0) * LB_PER_KG, reps: parseInt(r) || 0, type: types[i] || 'default' };
  }).filter(s => s.reps > 0);
}

// Rows synced from Jefit tag warm-ups; older rows don't, so treat light sets as warm-ups there
export function workingSets(row: FitnessRow): LoggedSet[] {
  const sets = parseSets(row);
  if (row.set_types) return sets.filter(s => s.type !== 'warm-up');
  const max = Math.max(0, ...sets.map(s => s.lb));
  return sets.filter(s => s.lb >= max * 0.75);
}

function datedRows(rows: FitnessRow[]): FitnessRow[] {
  return rows.filter(r => isDate(r.workout_date)).sort((a, b) => a.workout_date.localeCompare(b.workout_date));
}

// Pull-ups: Jefit logs total weight (body + added); some older rows logged added weight only
function pullUpTotal(lb: number, bodyWeightLb: number) {
  return lb < bodyWeightLb * 0.6 ? lb + bodyWeightLb : lb;
}

// --- Pull-ups: body weight of the day ---
//
// A pull-up row stores body + added in one number, and the body part is whatever weigh-in the phone had at the time.
// The scale syncs in the evening, so that is usually an earlier day's. Subtracting the day's own weigh-in from such a
// total gives fractions that were never on the belt (+49.2 for +50). So first take out the body weight that went in,
// then put the day's own weigh-in under the added weight. Nothing stored changes.

export const PULL_UP = 'Weighted Pull-Up';

// Body weight on a day: the latest weigh-in on or before it (the first one before any), 0 when there are none
export function bodyWeightOn(rows: FitnessRow[], date: string): number {
  const all = rows.filter(r => /^\d{4}-\d{2}-\d{2}/.test(r.workout_date) && Number(r.one_rep_max_lbs) > 0)
    .sort((a, b) => a.workout_date.localeCompare(b.workout_date));
  const upTo = all.filter(r => r.workout_date.slice(0, 10) <= date.slice(0, 10));
  return Number((upTo[upTo.length - 1] ?? all[0])?.one_rep_max_lbs) || 0;
}

const near = (lb: number, step: number) => Math.abs(lb - roundTo(lb, step)) <= 0.05;   // stored kg are rounded to 0.01

// The body weight inside a stored pull-up row. The first warm-up is plain body weight, so it is the lightest set, as
// long as that is close to the day's weigh-in. Otherwise (or when plates fit the day's weigh-in exactly) the weigh-in.
export function bodyInside(row: FitnessRow, dayLb: number): number {
  const totals = parseSets(row).map(s => s.lb).filter(lb => lb >= dayLb * 0.6);
  if (!(dayLb > 0) || !totals.length) return dayLb;
  if (totals.every(lb => lb >= dayLb - 0.05 && near(lb - dayLb, 2.5))) return dayLb;
  const lightest = Math.min(...totals);
  return Math.abs(lightest - dayLb) <= 4 ? lightest : dayLb;
}

// Added weight in a stored total. Clean numbers stay as typed; anything else mixes two weigh-ins, so: nearest 5 lb.
// Totals far under body weight are old rows that logged added weight only.
export function addedLb(total: number, insideLb: number): number {
  if (total < insideLb * 0.6) return roundTo(total, 0.1);
  const lb = Math.max(0, total - insideLb);
  return near(lb, 1) ? Math.round(lb) : near(lb, 2.5) ? roundTo(lb, 2.5) : roundTo(lb, 5);
}

// Pull-up rows as body weight of that day + added weight, with 1RM and volume to match
export function onDayWeight(rows: FitnessRow[], bodyWeightRows: FitnessRow[]): FitnessRow[] {
  return rows.map(row => {
    const day = bodyWeightOn(bodyWeightRows, row.workout_date);
    const inside = bodyInside(row, day);
    const sets = parseSets(row).map(s => ({ ...s, lb: day + addedLb(s.lb, inside) }));
    if (!(day > 0) || !sets.length) return row;
    const best = Math.max(0, ...sets.filter(s => s.type !== 'warm-up' && s.reps <= 10).map(s => epley(s.lb, s.reps)));
    const oneRm = best || Number(row.one_rep_max_lbs) || 0;
    return {
      ...row,
      raw_logs: sets.map(s => `${toKg(s.lb)}x${s.reps}`).join(','),
      one_rep_max_lbs: Math.round(oneRm * 100) / 100,
      one_rep_max_kg: Math.round(toKg(oneRm) * 100) / 100,
      total_volume_lbs: Math.round(sets.reduce((n, s) => n + s.lb * s.reps, 0) * 100) / 100,
      body_lb: day,
      shown_lb: inside,
      stored: row,
    };
  });
}

// A set's weight for lists: pull-ups show the added weight ("+50"), everything else the load ("210")
export const setWeight = (row: FitnessRow, lb: number): string =>
  row.body_lb ? `+${Math.round((lb - row.body_lb) * 10) / 10}` : String(Math.round(lb));

// --- Main lifts ---

export type Phase = 1 | 2 | 3 | 4 | 'deload';

export interface MainLiftPlan {
  kind: 'main';
  name: string;
  phase: Phase;
  cycle: number;
  estMaxLb: number;
  top: { lb: number; reps: number };
  backoff: { sets: number; reps: number; lb: number };
  warmups: { lb: number; reps: number }[];
  rest: { warmups: string; toTop: string; toBackoff: string; backoffs: string };
  isPullUp: boolean;
  bodyWeightLb: number;
  reason: string;
  lastTop?: { date: string; lb: number; reps: number };
  projected?: boolean;
}

const BAR_LB = 45;

// Pull-ups sit at the upper end: grip fatigue recovers slower than leg or press fatigue
const REST = {
  main: { warmups: '1–2 min', toTop: '3–4 min', toBackoff: '3–4 min', backoffs: '2–3 min' },
  pullUp: { warmups: '1–2 min', toTop: '4–5 min', toBackoff: '4 min', backoffs: '3 min' },
};

export const restLabel = (sec: number) => (sec < 120 ? `${sec} sec` : `${Math.round(sec / 60)} min`);

// Ramp to the top set: about 19 reps, so warm-ups never tire the top set. For pull-ups the ramp
// is on the added weight and lb is the total (body + added), like every other pull-up number here.
function warmupsFor(topLb: number, isPullUp: boolean, bodyWeightLb: number) {
  if (isPullUp) {
    const added = topLb - bodyWeightLb;
    const sets = [{ lb: bodyWeightLb, reps: 5 }];
    if (added >= 10) sets.push({ lb: bodyWeightLb + roundTo(added * 0.5, 5), reps: 3 });
    if (added >= 15) sets.push({ lb: bodyWeightLb + roundTo(added * 0.75, 5), reps: 1 });
    return sets.filter((s, i) => i === 0 || (s.lb > sets[i - 1].lb && s.lb < topLb));
  }
  const sets = [{ lb: BAR_LB, reps: 10 }, { lb: roundTo(topLb * 0.5, 5), reps: 5 }, { lb: roundTo(topLb * 0.7, 5), reps: 3 }, { lb: roundTo(topLb * 0.85, 5), reps: 1 }];
  return sets.filter((s, i) => i === 0 || (s.lb > sets[i - 1].lb && s.lb < topLb));
}

// bodyLb (pull-ups, else 0): only the added weight can be loaded, so that is what gets rounded to the step. shownLb: the
// body weight the plates were worked out with. For past sessions that can be an older weigh-in; a later one for the
// same day must not turn "did what it said" into a miss.
function prescribe(E: number, phase: Phase, step: number, bodyLb: number, shownLb = bodyLb) {
  const load = (lb: number) => bodyLb + (bodyLb ? Math.max(0, roundTo(lb - shownLb, step)) : roundTo(lb, step));
  const reps = phase === 'deload' ? DELOAD.reps : WAVE_REPS[phase - 1];
  const raw = phase === 'deload' ? E * DELOAD.pct : E / (1 + (reps + 1) / 30);
  const lb = load(raw);
  return {
    top: { lb, reps },
    backoff: { sets: phase === 'deload' ? DELOAD.backoffSets : BACKOFF.sets, reps: BACKOFF.reps, lb: load(lb * BACKOFF.pct) },
  };
}

// shownLb: only for a past session's target, see prescribe.
// projectNextWeek: plan the week after the current one, assuming every remaining top set this week is hit
export function planMainLift(name: string, rows: FitnessRow[], bodyWeightLb: number, projectNextWeek = false, shownLb = bodyWeightLb): MainLiftPlan | null {
  const isPullUp = name === 'Weighted Pull-Up';
  const step = 5;
  const bodyNow = isPullUp ? bodyWeightLb : 0;
  const sessions = datedRows(rows).map(r => {
    const body = isPullUp ? r.body_lb ?? bodyWeightLb : 0;
    const sets = workingSets(r).map(s => ({ ...s, lb: isPullUp ? pullUpTotal(s.lb, body) : s.lb }));
    const top = sets.reduce<LoggedSet | null>((best, s) => (!best || s.lb > best.lb || (s.lb === best.lb && s.reps > best.reps) ? s : best), null);
    const best = Math.max(0, ...sets.filter(s => s.reps <= 10).map(s => epley(s.lb, s.reps)));
    return { date: r.workout_date, body, shown: r.shown_lb ?? body, top, best };
  }).filter((s): s is { date: string; body: number; shown: number; top: LoggedSet; best: number } => !!s.top);
  if (sessions.length === 0) return null;

  // Calibrate from the best set in the 30 days before the plan started (or the first session after it)
  const before = sessions.filter(s => s.date < PLAN_START && parseDay(PLAN_START) - parseDay(s.date) <= 30 * DAY_MS);
  const seed = before.length ? before : sessions.slice(0, 1);
  let E = Math.max(...seed.map(s => s.best || epley(s.top.lb, Math.min(s.top.reps, 10))));
  const eHistory: { date: string; E: number }[] = [{ date: PLAN_START, E }];

  let phase = 1 as Phase;
  let cycle = 1;
  let misses = 0;
  let reason = 'Week 1 of the plan.';
  // A plan week is SESSIONS_PER_WEEK sessions of this lift, counted in order rather than by calendar,
  // so the phase advances as soon as the second session is logged. Sessions earlier in week 1 of the
  // plan (before PLAN_START) fill their slot but aren't judged.
  const closeWeek = () => {
    if (phase === 'deload') {
      phase = 1;
      cycle += 1;
      reason = 'Deload done: new cycle.';
    } else if (misses >= 2) {
      phase = 'deload';
      misses = 0;
      reason = 'Two misses in a row: deload week.';
    } else if (phase === 4) {
      if (cycle % 4 === 0) {
        phase = 'deload';
        reason = `Finished cycle ${cycle}: planned deload.`;
      } else {
        phase = 1;
        cycle += 1;
        reason = `Finished cycle ${cycle - 1}: new cycle.`;
      }
    } else {
      phase = (phase + 1) as Phase;
    }
  };
  const planWeekStart = mondayOf(PLAN_START);
  const slots = sessions.filter(s => s.date >= planWeekStart);

  for (let i = 0; i < slots.length; i += SESSIONS_PER_WEEK) {
    const block = slots.slice(i, i + SESSIONS_PER_WEEK);
    for (const s of block) {
      if (phase === 'deload' || s.date < PLAN_START) continue;
      const { top } = prescribe(E, phase, step, s.body, s.shown);
      const did = epley(s.top.lb, s.top.reps);
      // 0.5% slack: kg-rounded logs (264.6 lb for 265) shouldn't count as misses
      if (did >= epley(top.lb, top.reps) * 0.995) {
        E = Math.max(E + BUMP_LB[name], did);
        misses = 0;
        reason = `Hit ${Math.round(s.top.lb)}×${s.top.reps} on ${s.date}: max up.`;
      } else {
        const best60 = Math.max(...eHistory.filter(h => parseDay(s.date) - parseDay(h.date) <= 60 * DAY_MS).map(h => h.E));
        // One rep short at the target weight is a near miss: floor 97.5% instead of 95%
        const nearMiss = s.top.lb >= top.lb * 0.995 && s.top.reps === top.reps - 1;
        E = Math.max(did, best60 * (nearMiss ? 0.975 : 0.95));
        misses += 1;
        reason = `Missed on ${s.date} (${Math.round(s.top.lb)}×${s.top.reps} vs ${Math.round(top.lb)}×${top.reps}): max reset.`;
      }
      eHistory.push({ date: s.date, E });
    }
    // The week isn't finished: keep its phase for the rest of it
    if (block.length < SESSIONS_PER_WEEK) break;
    closeWeek();
  }

  if (projectNextWeek) {
    if (phase !== 'deload') {
      for (let k = slots.length % SESSIONS_PER_WEEK; k < SESSIONS_PER_WEEK; k++) {
        const { top } = prescribe(E, phase, step, bodyNow);
        E = Math.max(E + BUMP_LB[name], epley(top.lb, top.reps));
      }
      misses = 0;
    }
    closeWeek();
    reason = 'Projected: assumes every top set this week is hit.';
  }

  const { top, backoff } = prescribe(E, phase, step, bodyNow, shownLb);
  const last = sessions[sessions.length - 1];
  return {
    kind: 'main', name, phase, cycle, estMaxLb: E, top, backoff, warmups: warmupsFor(top.lb, isPullUp, bodyWeightLb), rest: isPullUp ? REST.pullUp : REST.main, isPullUp, bodyWeightLb, reason,
    lastTop: { date: last.date, lb: last.top.lb, reps: last.top.reps },
    projected: projectNextWeek,
  };
}

// --- Accessories ---

export interface AccessoryPlan {
  kind: 'accessory';
  name: string;
  lb: number | null;
  sets: number;
  repLow: number;
  repHigh: number;
  reps: number[];   // target per set, always within repLow..repHigh
  note: string;
  restSec: number;
  last?: { date: string; sets: LoggedSet[] };
}

const REP_LOW = 8;
const REP_HIGH = 12;
const RECENT_SESSIONS = 3;    // sessions the working weight is read from
const TREND_SESSIONS = 5;     // sessions the strength trend is read from
const TREND_UP_PCT = 1;       // fitted change over those sessions that counts as getting stronger
const SAME_LB = 2;            // 120 and a kg-rounded 121.3 are the same pin

const clampReps = (reps: number) => Math.min(REP_HIGH, Math.max(REP_LOW, reps));
// Reps a set should turn into at another weight (Epley, rounded down)
const repsAt = (s: LoggedSet, lb: number) => Math.floor((epley(s.lb, s.reps) / lb - 1) * 30 + 1e-6);

// Fitted change (%) in the best 8-12 rep set across the last few sessions. Reps past 12 count as 12.
function accessoryTrend(sessions: LoggedSet[][]): number {
  const best = sessions.map(sets => Math.max(0, ...sets.filter(s => s.reps >= REP_LOW).map(s => epley(s.lb, Math.min(s.reps, REP_HIGH)))))
    .filter(v => v > 0).slice(-TREND_SESSIONS);
  const n = best.length;
  if (n < 3) return 0;
  const mx = (n - 1) / 2, my = best.reduce((x, v) => x + v, 0) / n;
  let sxy = 0, sxx = 0;
  best.forEach((v, i) => { sxy += (i - mx) * (v - my); sxx += (i - mx) ** 2; });
  return (sxy / sxx) * (n - 1) / my * 100;
}

// Warm-ups and drop sets never count. The working weight is the heaviest one done for 8+ reps in at least two sets
// (that weight or heavier) over the last 3 sessions, so one heavy set doesn't set it and a real jump does right away.
//   - every set at it hit 12: add a step
//   - strength trending up, a set at 12, and the rest strong enough to stay at 8+ on the next step: add it early
//   - most sets at it under 8 in two sessions running: down 10%
//   - otherwise keep it and aim for one rep more than last time
export function planAccessory(name: string, rows: FitnessRow[], setcount: number, restSec = 90): AccessoryPlan {
  const logged = datedRows(rows).map(r => ({ date: r.workout_date, sets: workingSets(r) })).filter(s => s.sets.length > 0);
  const last = logged[logged.length - 1];
  const sessions = logged.map(s => s.sets.filter(x => x.type !== 'drop' && x.lb > 0)).filter(s => s.length > 0);
  const base = { kind: 'accessory' as const, name, sets: setcount, repLow: REP_LOW, repHigh: REP_HIGH, restSec };
  const targets = (from: number[]) => Array.from({ length: setcount }, (_, i) => clampReps(from[i] ?? REP_LOW));
  if (sessions.length === 0) {
    return { ...base, lb: null, reps: targets([]), note: `No history yet: pick a weight you can do for ${REP_LOW}–${REP_HIGH}.`, last };
  }
  // Barbell loads snap to what the plates can make (5 lb steps); a logged 51.75 kg / 114.1 lb shows as 115
  const barbell = /barbell/i.test(name);
  const shown = (lb: number) => (barbell ? roundTo(lb, 5) : roundTo(lb, 0.5));
  const stepOf = (lb: number) => (lb < 30 ? 2.5 : 5);

  const recent = sessions.slice(-RECENT_SESSIONS);
  const inRange = recent.flat().filter(s => s.reps >= REP_LOW);
  if (inRange.length === 0) {
    // Everything lately was heavy and short: go by the best set of the last session
    const latest = recent[recent.length - 1];
    const best = latest.reduce((x, s) => (epley(s.lb, s.reps) > epley(x.lb, x.reps) ? s : x));
    const raw = epley(best.lb, best.reps) / (1 + (REP_LOW + 2) / 30);
    const lb = shown(roundTo(raw, stepOf(raw)));
    return { ...base, lb, reps: targets([]), note: `Recent sets were under ${REP_LOW} reps: lighter, to get you ${REP_LOW}–${REP_HIGH}.`, last };
  }
  const proven = inRange.filter(s => inRange.filter(x => x.lb >= s.lb - SAME_LB).length >= 2);
  const heaviest = Math.max(...(proven.length ? proven : inRange).map(s => s.lb));
  const same = (s: LoggedSet) => Math.abs(s.lb - heaviest) < SAME_LB;
  const atWeight = recent.map(s => s.filter(same)).filter(s => s.length > 0);
  const sets = atWeight[atWeight.length - 1];
  const W = Math.max(...sets.map(s => s.lb));
  const step = stepOf(W);

  const up = shown(W + step);
  const upReps = targets(sets.map(s => repsAt(s, up)));
  if (sets.length >= Math.min(2, setcount)) {
    if (sets.every(s => s.reps >= REP_HIGH)) {
      return { ...base, lb: up, reps: upReps, note: `Hit ${REP_HIGH}+ on every set last time: +${step} lb.`, last };
    }
    if (sets.some(s => s.reps >= REP_HIGH) && sets.every(s => repsAt(s, up) >= REP_LOW) && accessoryTrend(sessions) > TREND_UP_PCT) {
      return { ...base, lb: up, reps: upReps, note: `Getting stronger over your last sessions: +${step} lb.`, last };
    }
  }
  const short = (s: LoggedSet[]) => s.filter(x => x.reps < REP_LOW).length * 2 > s.length;
  if (atWeight.length >= 2 && atWeight.slice(-2).every(short)) {
    const lb = shown(roundTo(W * 0.9, step));
    return { ...base, lb, reps: targets(sets.map(s => repsAt(s, lb))), note: `Under ${REP_LOW} reps two sessions running: down 10%.`, last };
  }
  const reps = targets(sets.map(s => s.reps));
  if (sets.some(s => s.reps < REP_LOW)) {
    return { ...base, lb: shown(W), reps, note: `Same weight; get every set to ${REP_LOW}+.`, last };
  }
  const next = reps.findIndex(r => r < REP_HIGH);
  if (next >= 0) reps[next] += 1;
  return { ...base, lb: shown(W), reps, note: `Same weight; add reps until every set hits ${REP_HIGH}.`, last };
}

// --- Either/or accessories ---

// Exercises he swaps between depending on what's free. toB converts a weight on `a` to the
// equivalent on `b` when that's well known (dumbbell weights are per hand); null means unknown.
const ALTERNATIVE_PAIRS: { a: string; b: string; toB: number | null }[] = [
  { a: 'Barbell Incline Bench Press', b: 'Dumbbell Incline Bench Press', toB: 0.4 },
  { a: 'Machine Bicep Curls Unilateral', b: 'Dumbbell Alternating Bicep Curl', toB: null },
  { a: 'unilateral tricep machine extension blue machine ', b: 'Dumbbell Seated One-Arm Tricep Extension', toB: null },
  { a: 'Close Grip Cable Seated Row', b: 'Cable Seated Row', toB: 1 },
  { a: 'Machine Reverse Fly', b: 'Dumbbell Seated Bent-Over Reverse Fly', toB: null },
  { a: 'Close Grip Cable Seated Row', b: 'Dumbbell One-Arm Row', toB: null },
  { a: 'Cable Seated Row', b: 'Dumbbell One-Arm Row', toB: null },
  { a: 'Machine Deltoid Raise', b: 'Dumbbell Seated Side Lateral Raise', toB: null },
];

export function alternativesFor(name: string): string[] {
  return ALTERNATIVE_PAIRS.flatMap(p => (p.a === name ? [p.b] : p.b === name ? [p.a] : []));
}

function convertLb(from: string, to: string, lb: number): number | null {
  const p = ALTERNATIVE_PAIRS.find(x => (x.a === from && x.b === to) || (x.a === to && x.b === from));
  if (!p || p.toB === null) return null;
  return p.a === from ? lb * p.toB : lb / p.toB;
}

export interface AccessoryOption {
  plan: AccessoryPlan;
  lastDate: string | null;
  estimated: boolean;
}

// The routine's exercise first, then its alternatives, minus any already in that day (`skip`). An option
// with no history of its own gets an estimated weight from the other one when the conversion is known,
// and its own plan after one session.
export function planAccessoryOptions(name: string, history: Record<string, FitnessRow[]>, setcount: number, restSec = 90, skip: string[] = []): AccessoryOption[] {
  const names = [name, ...alternativesFor(name).filter(a => !skip.includes(a))];
  const own = names.map(n => {
    const rows = datedRows(history[n] || []).filter(r => workingSets(r).length > 0);
    return { n, plan: planAccessory(n, history[n] || [], setcount, restSec), lastDate: rows.length ? rows[rows.length - 1].workout_date : null };
  });
  return own.map(o => {
    if (o.plan.lb !== null) return { plan: o.plan, lastDate: o.lastDate, estimated: false };
    const donor = own.filter(d => d.n !== o.n && d.plan.lb !== null)
      .sort((x, y) => (y.lastDate ?? '').localeCompare(x.lastDate ?? ''))[0];
    const converted = donor ? convertLb(donor.n, o.n, donor.plan.lb as number) : null;
    if (!donor || converted === null) return { plan: o.plan, lastDate: o.lastDate, estimated: false };
    const lb = roundTo(converted, 2.5);
    return {
      plan: { ...o.plan, lb, note: `No history yet: estimated from ${donor.n.trim()}. Adjust to what gets you 8–12.` },
      lastDate: o.lastDate,
      estimated: true,
    };
  });
}

// --- Which day is next ---

const ACCESSORY_DAY_LIFTS = [
  'Machine Deltoid Raise', 'Machine Ab Crunch', 'unilateral tricep machine extension blue machine ',
  'Machine Bicep Curls Unilateral', 'Dumbbell External Rotation', 'Barbell Incline Bench Press',
  'Dumbbell One-Arm Row', 'Close Grip Cable Seated Row', 'Machine Reverse Fly', 'Dumbbell Incline Bench Press',
  'Dumbbell Seated One-Arm Tricep Extension', 'Barbell Row', 'Cable Seated Row',
  'Dumbbell Seated Bent-Over Reverse Fly', 'Dumbbell Alternating Bicep Curl', 'Dumbbell Seated Side Lateral Raise',
];

// Same state machine as the old tracker: bench days are 1/4, squat + pull-up days 2/5, accessory-only days 3
// Every logged session, in date order, with the program day it counts as
export function assignedSessions(history: Record<string, FitnessRow[]>): { date: string; day: number }[] {
  const dates: Record<string, { bench: boolean; squatPull: boolean; acc: boolean }> = {};
  const mark = (name: string, key: 'bench' | 'acc') => (history[name] || []).forEach(r => {
    if (!isDate(r.workout_date)) return;
    dates[r.workout_date] ??= { bench: false, squatPull: false, acc: false };
    dates[r.workout_date][key] = true;
  });
  mark('Barbell Bench Press', 'bench');
  ACCESSORY_DAY_LIFTS.forEach(n => mark(n, 'acc'));
  const pullDates = new Set((history['Weighted Pull-Up'] || []).map(r => r.workout_date));
  (history['Barbell Squat'] || []).forEach(r => {
    if (!isDate(r.workout_date) || !pullDates.has(r.workout_date)) return;
    dates[r.workout_date] ??= { bench: false, squatPull: false, acc: false };
    dates[r.workout_date].squatPull = true;
  });

  let last = 0;
  const out: { date: string; day: number }[] = [];
  for (const date of Object.keys(dates).sort()) {
    const d = dates[date];
    let assigned = 0;
    if (d.squatPull) assigned = last === 0 || last === 1 || last === 5 ? 2 : 5;
    else if (d.bench) assigned = last === 2 || last === 3 ? 4 : 1;
    else if (d.acc) assigned = 3;
    if (assigned) {
      last = assigned;
      out.push({ date, day: assigned });
    }
  }
  return out;
}

// Program days that were skipped: a logged session that does not follow the previous one in the 1..5 cycle
// leaves the days in between missed. Each is dated with the session that came after it.
export function missedDays(sessions: { date: string; day: number }[], cycleLen = 5): { date: string; day: number }[] {
  const out: { date: string; day: number }[] = [];
  for (let i = 1; i < sessions.length; i++) {
    const { day, date } = sessions[i];
    for (let d = (sessions[i - 1].day % cycleLen) + 1, guard = 0; d !== day && guard < cycleLen; d = (d % cycleLen) + 1, guard++) {
      out.push({ date, day: d });
    }
  }
  return out;
}

export function lastAssignedDay(history: Record<string, FitnessRow[]>): { day: number; date: string | null } {
  const all = assignedSessions(history);
  const l = all[all.length - 1];
  return { day: l?.day ?? 0, date: l?.date ?? null };
}

export function nextDayIndex(history: Record<string, FitnessRow[]>): number {
  const { day } = lastAssignedDay(history);
  return day === 0 ? 1 : (day % 5) + 1;
}

// --- Effort check (indicator only; does not change progression) ---
//
// Top sets are prescribed at ~1 rep in reserve. Tagging the top set F (failure) means "that was my last rep".
// Going there is fine on its own (the max goes up by what you did); what it can cost is back-off volume.
// So a tagged top set is paired with how the back-offs held: green when they all hit, amber when any fell short.
// Untagged top sets show nothing.
export interface EffortCheck {
  backoffsHeld: number;        // back-off sets at >= the back-off weight with the target reps
  backoffsDone: number;        // back-off sets logged
  backoffsPlanned: number;
  verdict: 'pending' | 'held' | 'cost';   // pending: no back-offs logged yet
  text: string;
}

// sets: working sets (no warm-ups), same units as the back-off target (pull-ups: total load). null unless the top
// set (heaviest, then most reps) is tagged failure.
export function effortCheck(backoff: { sets: number; reps: number; lb: number }, sets: { lb: number; reps: number; type?: string }[]): EffortCheck | null {
  if (!sets.length) return null;
  const ti = sets.reduce((b, s, i) => (s.lb > sets[b].lb || (s.lb === sets[b].lb && s.reps > sets[b].reps) ? i : b), 0);
  if (sets[ti].type !== 'failure') return null;
  const rest = sets.filter((_, i) => i !== ti);
  const held = rest.filter(s => s.lb >= backoff.lb * 0.99 && s.reps >= backoff.reps).length;
  const bo = { backoffsHeld: held, backoffsDone: rest.length, backoffsPlanned: backoff.sets };
  if (!rest.length) return { ...bo, verdict: 'pending', text: 'Last rep on top set · watch the back-offs' };
  const missed = rest.length - held;
  if (missed === 0) return { ...bo, verdict: 'held', text: `Last rep on top set · back-offs ${held}/${backoff.sets} held` };
  return { ...bo, verdict: 'cost', text: `Last rep on top set · ${missed} back-off${missed === 1 ? '' : 's'} short: cost volume` };
}

// Over recent sessions that went to the last rep: did it cost back-off volume? null when none did.
export function effortTrend(checks: (EffortCheck | null)[]): { lastReps: number; n: number; costly: number; text: string } | null {
  const n = checks.length;
  const tagged = checks.filter((c): c is EffortCheck => !!c && c.verdict !== 'pending');
  if (!tagged.length) return null;
  const costly = tagged.filter(c => c.verdict === 'cost').length;
  const lead = `Last ${n} sessions: ${tagged.length} went to your last rep`;
  const text = costly === 0
    ? `${lead}, back-offs held every time. It isn't costing volume.`
    : costly * 2 >= tagged.length
      ? `${lead}, back-offs fell short ${costly} of those times. Leave a rep in the tank to keep back-off volume.`
      : `${lead}, back-offs fell short ${costly} time${costly === 1 ? '' : 's'}. Mostly fine.`;
  return { lastReps: tagged.length, n, costly, text };
}
