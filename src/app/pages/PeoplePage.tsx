import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../apiService';
import { SECTIONS, type Section } from '../context/AuthContext';
import { Glass, Label, ACC } from '../components/appkit';
import { Switch } from '../components/ui/switch';

// /app/people (owner only): who has an account, and which parts of the app each person has. A switch works at once.

interface Person { sub: string; name: string; email: string; confirmed: boolean; owner: boolean; sections: Section[] }
const INFO: Record<Section, { name: string; what: string; color: string }> = {
  food: { name: 'Food', what: 'Calories, recipes and body weight', color: ACC.food },
  organizer: { name: 'Organizer', what: 'Tasks, board, calendar and timer', color: ACC.org },
  gym: { name: 'Gym', what: 'Workouts and progress', color: ACC.gym },
  shopping: { name: 'Shopping', what: 'Their own shopping list', color: ACC.shop },
};

export function PeoplePage() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);   // sub of the person being saved

  const load = () => {
    setError('');
    apiService.fetchPeople()
      .then((list: Person[]) => setPeople([...list].sort((a, b) => Number(b.owner) - Number(a.owner) || b.sections.length - a.sections.length || a.name.localeCompare(b.name))))
      .catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const flip = async (p: Person, section: Section, on: boolean) => {
    const sections = SECTIONS.filter(s => (s === section ? on : p.sections.includes(s)));
    const put = (next: Section[]) => setPeople(list => list && list.map(x => (x.sub === p.sub ? { ...x, sections: next } : x)));
    put(sections);
    setSaving(p.sub);
    try {
      await apiService.setPersonSections(p.sub, sections);
    } catch (e: any) {
      put(p.sections);
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex flex-col gap-1.5">
        <Link to="/app" className="inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline"><ChevronLeft size={16} aria-hidden />Apps</Link>
        <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200"><Users size={18} aria-hidden /></span>People
        </h1>
        <p className="text-[13.5px] text-zinc-400" style={{ margin: 0 }}>Switch on what each person gets. Everyone's data stays their own, and switching something off keeps it.</p>
      </header>

      {error && <Glass className="p-4"><div className="flex items-center gap-3 text-[13.5px] text-rose-300">{error}<button onClick={load} className="ml-auto font-semibold text-zinc-100!">Try again</button></div></Glass>}
      {!people && !error && <div className="text-[13.5px] text-zinc-500">Loading...</div>}

      {people?.map(p => (
        <Glass key={p.sub} className="p-4">
          <div className="flex flex-col gap-3">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-white truncate">{p.name || p.email}{p.owner && <span className="text-zinc-500 font-normal"> · you</span>}</div>
              <div className="text-[12.5px] text-zinc-500 truncate">{p.email}{!p.confirmed && ' · email not confirmed yet'}</div>
            </div>
            {p.owner ? <div className="text-[13px] text-zinc-400">You always have everything.</div> : SECTIONS.map(s => (
              <label key={s} className="flex items-center gap-3 cursor-pointer">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: INFO[s].color }} />
                <span className="flex-1 min-w-0"><span className="block text-[14px] text-zinc-100">{INFO[s].name}</span><span className="block text-[12px] text-zinc-500">{INFO[s].what}</span></span>
                <Switch checked={p.sections.includes(s)} disabled={saving === p.sub} onCheckedChange={on => void flip(p, s, on)} aria-label={`${INFO[s].name} for ${p.name || p.email}`}
                  className="h-6 w-10 data-[state=checked]:bg-mint-400 data-[state=unchecked]:bg-white/15 [&>span]:size-5 [&>span]:bg-[#fff]! [&>span]:data-[state=checked]:translate-x-[17px]" />
              </label>
            ))}
          </div>
        </Glass>
      ))}

      {people && people.length < 2 && <Glass className="p-4"><Label>Nobody else yet</Label></Glass>}
      <p className="text-[12.5px] text-zinc-500" style={{ margin: 0 }}>To add someone, ask them to sign up at sahangamage.click/login. They show up here, with nothing switched on.</p>
    </div>
  );
}
