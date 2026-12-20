import { useEffect, useState } from 'react';
import { FoodGoal, saveFoodGoal } from '../../lib/trackStore';
import { METHOD_LABEL, Targets, Weigh, DEFAULT_ACTIVITY, DEFAULT_PROTEIN_PER_KG, EXERCISE_FACTOR, todayKey } from '../../lib/food';
import { field, btnPrimary, label, fmtN, fmtDay, h2Style } from './ui';
import { Card } from './Card';
import { ACC, num as tnum } from '../../components/appkit';

type Form = Record<'targetWeight' | 'ratePerWeek' | 'startDate' | 'startWeight' | 'heightCm' | 'age' | 'sex' | 'activity' | 'proteinPerKg' | 'kcalOverride', string>;

const toForm = (g: FoodGoal | null, w: number | null): Form => ({
  targetWeight: g?.targetWeight?.toString() ?? '', ratePerWeek: g?.ratePerWeek?.toString() ?? '-0.5', startDate: g?.startDate ?? todayKey(),
  startWeight: g?.startWeight?.toString() ?? (w?.toString() ?? ''), heightCm: g?.heightCm?.toString() ?? '', age: g?.age?.toString() ?? '',
  sex: g?.sex ?? '', activity: g?.activity?.toString() ?? '', proteinPerKg: g?.proteinPerKg?.toString() ?? '', kcalOverride: g?.kcalOverride?.toString() ?? '',
});
const n = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s));

export function GoalView({ goal, targets, weights }: { goal: FoodGoal | null; targets: Targets; weights: Weigh[] }) {
  const [f, setF] = useState<Form>(() => toForm(goal, targets.weight));
  const [saved, setSaved] = useState(false);
  useEffect(() => { setF(toForm(goal, targets.weight)); }, [goal?.updatedAt]);   // a change synced from elsewhere
  const set = (k: keyof Form) => (e: { target: { value: string } }) => { setSaved(false); setF(x => ({ ...x, [k]: e.target.value })); };
  const ok = n(f.targetWeight) !== undefined && n(f.ratePerWeek) !== undefined && !!f.startDate;

  const save = () => {
    if (!ok) return;
    const g: Omit<FoodGoal, 'updatedAt'> = { targetWeight: n(f.targetWeight)!, ratePerWeek: n(f.ratePerWeek)!, startDate: f.startDate };
    const opt = { startWeight: n(f.startWeight), heightCm: n(f.heightCm), age: n(f.age), activity: n(f.activity), proteinPerKg: n(f.proteinPerKg), kcalOverride: n(f.kcalOverride) };
    for (const [k, v] of Object.entries(opt)) if (v !== undefined) (g as any)[k] = v;
    if (f.sex === 'm' || f.sex === 'f') g.sex = f.sex;
    saveFoodGoal(g);
    setSaved(true);
  };
  const inp = (k: keyof Form, l: string, ph = '', step = 'any') => (
    <label className="flex flex-col gap-1 min-w-0"><span className={label}>{l}</span>
      <input className={field} type="number" inputMode="decimal" step={step} placeholder={ph} value={f[k]} onChange={set(k)} /></label>
  );
  const last = weights[weights.length - 1];

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-5 lg:items-start">
      <div className="flex flex-col gap-3 lg:col-start-2 lg:row-start-1 lg:gap-5">
      <Card glow={ACC.food} className="p-4 lg:p-5 flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-white" style={h2Style}>Your targets</h2>
        {targets.kcal === null
          ? <p className="text-[13px] text-zinc-400" style={h2Style}>No body weight yet. Add a start weight below (or weigh in on the Renpho scale).</p>
          : <>
            <div className="grid grid-cols-2 gap-2 lg:gap-3">
              <Stat k={targets.exercise ? 'Today (base + exercise)' : 'Daily calories'} v={targets.exercise ? `${fmtN(targets.baseKcal!)} + ${fmtN(targets.exercise)}` : `${fmtN(targets.kcal)} kcal`} />
              <Stat k="Protein" v={targets.protein !== null ? `${targets.protein} g` : '–'} />
              <Stat k="Maintenance" v={targets.maintenance !== null ? `${fmtN(targets.maintenance)} kcal` : '–'} />
              <Stat k="Reach target" v={targets.projected ? fmtDay(targets.projected) : goal && targets.weight && goal.ratePerWeek ? 'Wrong way' : '–'} />
            </div>
            <div className="text-[12px] text-zinc-400 leading-relaxed">
              Method: <span className="text-zinc-200">{targets.method ? METHOD_LABEL[targets.method] : '–'}</span>
              {goal?.kcalOverride !== undefined && <> · base calories set by hand</>}
              <br />
              {targets.hasBurn && <>Base excludes exercise: Fitbit active calories (via Health Connect) are added each day at {Math.round(EXERCISE_FACTOR * 100)}%{targets.method === 'mifflin12' || targets.method === 'weight27' ? ', so your activity setting is ignored' : ''}.<br /></>}
              {targets.method === 'adaptive'
                ? <>From {targets.loggedDays} logged days and {targets.weighIns} weigh-ins (trend {targets.slopeKgPerWeek! >= 0 ? '+' : ''}{targets.slopeKgPerWeek!.toFixed(2)} kg/week).</>
                : <>Adaptive kicks in after 10 logged days and 2 weigh-ins in 28 days (now {targets.loggedDays} and {targets.weighIns}).</>}
              {last && <><br />Latest weigh-in: <span style={tnum}>{last.kg}</span> kg on {fmtDay(last.date)}</>}
            </div>
          </>}
      </Card>
      <HowItWorks />
      </div>

      <Card className="p-4 lg:p-5 lg:col-start-1 lg:row-start-1">
      <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); save(); }}>
        <h2 className="text-sm font-semibold text-white" style={h2Style}>Goal</h2>
        <div className="grid grid-cols-2 gap-2">
          {inp('targetWeight', 'Target weight kg', 'e.g. 75')}
          {inp('ratePerWeek', 'kg per week', '-0.5 = lose', '0.05')}
          <label className="flex flex-col gap-1 min-w-0"><span className={label}>Start date</span><input className={field} type="date" value={f.startDate} onChange={set('startDate')} /></label>
          {inp('startWeight', 'Start weight kg', 'optional')}
        </div>
        <div className={label}>For the first estimate (optional)</div>
        <div className="grid grid-cols-3 gap-2">
          {inp('heightCm', 'Height cm')}
          {inp('age', 'Age', '', '1')}
          <label className="flex flex-col gap-1 min-w-0"><span className={label}>Sex</span>
            <select className={field} value={f.sex} onChange={set('sex')}><option value="">–</option><option value="m">Male</option><option value="f">Female</option></select></label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {inp('activity', 'Activity', String(DEFAULT_ACTIVITY), '0.05')}
          {inp('proteinPerKg', 'Protein g/kg', String(DEFAULT_PROTEIN_PER_KG), '0.1')}
          {inp('kcalOverride', 'kcal override', 'auto', '10')}
        </div>
        <div className="flex items-center gap-3 justify-end">
          {saved && <span className="text-[12px] text-emerald-300">Saved</span>}
          <button disabled={!ok} className={btnPrimary}>Save goal</button>
        </div>
      </form>
      </Card>
    </div>
  );
}

const Stat = ({ k, v }: { k: string; v: string }) => (
  <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 flex flex-col gap-1"><div className={label}>{k}</div><div className="text-[17px] font-semibold text-white leading-tight" style={tnum}>{v}</div></div>
);

// Desktop only (there is room beside the form): how the numbers above are worked out. Mirrors docs/food-app.md "Targets math".
function HowItWorks() {
  const li = 'pl-3 border-l-2 border-amber-300/25';
  return (
    <Card className="p-5 hidden lg:flex flex-col gap-2.5 text-[12.5px] leading-relaxed text-zinc-400">
      <h2 className="text-sm font-semibold text-white" style={h2Style}>How it's worked out</h2>
      <p className={li} style={{ margin: 0 }}><span className="text-zinc-200">Maintenance</span>: adaptive once there are 10 logged days and 2 weigh-ins in the last 28 days
        (average intake minus the weight trend × 7,700 kcal/kg). Before that, Mifflin-St Jeor × activity if height, age and sex are set, else weight × 33.</p>
      <p className={li} style={{ margin: 0 }}><span className="text-zinc-200">Daily calories</span> (the base) = maintenance + kg per week × 7,700 ÷ 7, unless you set a kcal override.
        Each day, {Math.round(EXERCISE_FACTOR * 100)}% of Fitbit active calories is added on top.</p>
      <p className={li} style={{ margin: 0 }}><span className="text-zinc-200">Protein</span> = g/kg × latest weight (default {DEFAULT_PROTEIN_PER_KG}). Fat is 25% of calories, carbs the rest.</p>
      <p className={li} style={{ margin: 0 }}><span className="text-zinc-200">Reach target</span> = today + (target − current weight) ÷ kg per week.</p>
    </Card>
  );
}
