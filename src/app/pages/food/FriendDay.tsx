import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../../apiService';
import type { FoodEntry, Meal } from '../../lib/trackStore';
import type { Friend } from '../../lib/friends';
import { MEALS, MEAL_LABEL, sum } from '../../lib/food';
import { ACC, Empty, Label, num as tnum } from '../../components/appkit';
import { Card } from './Card';
import { Modal } from './Modal';
import { QuickAdd } from './FoodQuick';
import { DayStepper, EntryForm, EntryRow, blank } from './FoodToday';
import { FoodLogContext, type FoodLog } from './foodLog';
import { btnGhost, fmtN, h2Style } from './ui';

// A friend's food for a day. Read straight from the server and never kept on this device. Only their food entries come
// back: goal, weight and exercise aren't shared, so there is no "left today" here.
export function FriendDay({ friend, day, setDay }: { friend: Friend; day: string; setDay: (d: string) => void }) {
  const [entries, setEntries] = useState<FoodEntry[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ meal: Meal; name: string } | null>(null);
  const canEdit = friend.theirs.food === 'edit';
  const live = useRef(true);
  const saving = useRef(0);

  const load = useCallback(async () => {
    if (saving.current) return;   // the list would come back without what is being saved
    try {
      const items = await apiService.fetchFriendFood(friend.id);
      if (!live.current || saving.current) return;
      setEntries(items.filter((i: any) => i.kind === 'food' && !i.deleted && i.data).map((i: any) => i.data));
      setError('');
    } catch (e: any) { if (live.current) setError(e.message); }
  }, [friend.id]);
  useEffect(() => {
    live.current = true;
    void load();
    const wake = () => { if (document.visibilityState === 'visible') void load(); };
    const poll = setInterval(wake, 30000);
    document.addEventListener('visibilitychange', wake);
    return () => { live.current = false; clearInterval(poll); document.removeEventListener('visibilitychange', wake); };
  }, [load]);

  // Shown at once; when the server says no, the list is read again so it shows what is really there
  const log = useMemo((): FoodLog => {
    const send = async (call: () => Promise<unknown>) => {
      saving.current++;
      let failed = '';
      try { await call(); } catch (e: any) { failed = e.message; }
      saving.current--;
      if (failed) { toast.dismiss(); /* the "Added" one */ toast.error(`Not saved: ${failed}`); void load(); } else if (!saving.current) void load();
    };
    return {
      friend: friend.name,
      save: e => {
        const item = { ...e, updatedAt: Date.now() } as FoodEntry;
        setEntries(list => [...(list ?? []).filter(x => x.id !== e.id), item]);
        void send(() => apiService.putFriendFood(friend.id, item.id, item, item.updatedAt));
      },
      remove: id => {
        setEntries(list => (list ?? []).filter(x => x.id !== id));
        void send(() => apiService.deleteFriendFood(friend.id, id, Date.now()));
      },
    };
  }, [friend.id, friend.name, load]);

  const mine = (entries ?? []).filter(e => e.date === day).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.updatedAt - b.updatedAt);
  const tot = sum(mine);
  const open = openId ? mine.find(e => e.id === openId) : undefined;

  return (
    <FoodLogContext.Provider value={log}>
      <div className="flex flex-col gap-3 lg:max-w-3xl">
        <DayStepper day={day} setDay={setDay} className="flex lg:hidden" />
        {error && <Card className="p-4"><div role="alert" className="flex items-center gap-3 text-[13.5px] text-rose-300">{error}<button onClick={() => void load()} className={`${btnGhost} ml-auto inline-flex items-center gap-1.5`}><RefreshCw size={13} />Try again</button></div></Card>}
        {!entries && !error && <div className="text-[13.5px] text-zinc-500">Loading...</div>}
        {entries && (
          <>
            <Card glow={ACC.food} className="p-4 flex flex-col gap-1.5">
              <Label>{friend.name}</Label>
              <div className="flex items-baseline gap-2 text-zinc-400" style={tnum}><span className="text-[26px] font-semibold text-white leading-none">{fmtN(tot.kcal)}</span>kcal eaten</div>
              <div className="text-[13px] text-zinc-400" style={tnum}>P {fmtN(tot.protein)} · C {fmtN(tot.carbs)} · F {fmtN(tot.fat)} g</div>
            </Card>
            {canEdit && <QuickAdd entries={entries} day={day} onDetails={(meal, name) => setDraft({ meal, name })} />}
            {mine.length === 0 && <Empty icon={<Utensils size={15} />}>Nothing logged.</Empty>}
            {MEALS.map(meal => {
              const list = mine.filter(e => e.meal === meal);
              if (!list.length) return null;
              return (
                <Card key={meal} className="overflow-hidden">
                  <div className="flex items-center justify-between px-4 lg:px-5 py-3 border-b border-white/[0.05]">
                    <h2 className="text-sm font-semibold text-white" style={h2Style}>{MEAL_LABEL[meal]}</h2>
                    <span className="text-[12px] text-zinc-400" style={tnum}>{fmtN(sum(list).kcal)} kcal</span>
                  </div>
                  {list.map(e => <EntryRow key={e.id} e={e} onOpen={canEdit ? () => setOpenId(e.id) : undefined} />)}
                </Card>
              );
            })}
          </>
        )}
        {open && <Modal title={`Edit ${friend.name}'s food`} onClose={() => setOpenId(null)}><EntryForm key={open.id} init={open} inModal onDone={() => setOpenId(null)} /></Modal>}
        {draft && <Modal title={`Add to ${friend.name}'s log`} onClose={() => setDraft(null)}><EntryForm init={{ ...blank(day, draft.meal), name: draft.name }} isNew inModal onDone={() => setDraft(null)} /></Modal>}
      </div>
    </FoodLogContext.Provider>
  );
}
