import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, UserPlus, HeartHandshake } from 'lucide-react';
import { toast } from 'sonner';
import { apiService } from '../../apiService';
import { useAuth } from '../context/AuthContext';
import { useFriends, type Friend, type Level } from '../lib/friends';
import { Glass, Label } from '../components/appkit';
import { btnGhost, btnPrimary, field } from './food/ui';

// /app/friends: add people by email, and choose what each may do with your food log. Being friends shares nothing by itself.

const LEVELS: [Level | null, string][] = [[null, 'Nothing'], ['view', 'See it'], ['edit', 'Add and edit']];
const theirsText = (f: Friend) => (f.theirs.food === 'edit' ? 'You can see their food log and add to it.' : f.theirs.food === 'view' ? 'You can see their food log.' : "They haven't shared their food log with you.");

function Pick({ name, value, onPick, busy }: { name: string; value: Level | null; onPick: (l: Level | null) => void; busy?: boolean }) {
  return (
    <div className="flex gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] p-1" role="radiogroup" aria-label={`What ${name} can do with your food log`}>
      {LEVELS.map(([l, text]) => (
        <button key={text} type="button" role="radio" aria-checked={value === l} disabled={busy} onClick={() => value !== l && onPick(l)}
          className={`flex-1 rounded-md px-1 py-2 text-[13px]! transition-colors ${value === l ? 'bg-amber-300/15 text-amber-200! font-semibold shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--acc-food,#fcd34d)_25%,transparent)]' : 'text-zinc-400! hover:text-white!'}`}>{text}</button>
      ))}
    </div>
  );
}

export function FriendsPage() {
  const { can } = useAuth();
  const { list, error, load } = useFriends(true);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<Record<string, Level | null>>({});     // picked on a request, before accepting
  const [removing, setRemoving] = useState<string | null>(null);

  const act = async (call: () => Promise<any>, done?: (r: any) => string) => {
    setBusy(true);
    try {
      const r = await call();
      if (done) toast(done(r));
      await load();
      return true;
    } catch (e: any) {
      toast.error(e.message);
      await load();
      return false;
    } finally { setBusy(false); }
  };
  const food = (l: Level | null) => (l ? { food: l } : {});
  const ask = async () => {
    if (!email.trim()) return;
    if (await act(() => apiService.addFriend(email.trim()), r => (r.status === 'friends' ? "You're friends now." : 'Request sent. They see it on their Friends page.'))) setEmail('');
  };

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex flex-col gap-1.5">
        <Link to="/app" className="inline-flex items-center gap-0.5 -ml-1 text-[12px] uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white! no-underline"><ChevronLeft size={16} aria-hidden />Back</Link>
        <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200"><HeartHandshake size={18} aria-hidden /></span>Friends
        </h1>
        <p className="text-[13.5px] text-zinc-400" style={{ margin: 0 }}>Let people you trust see your food log or add to it for you. They never see your goal, weight or exercise, and you can stop sharing at any time.</p>
      </header>

      {error && <Glass className="p-4"><div role="alert" className="flex items-center gap-3 text-[13.5px] text-rose-300">{error}<button onClick={() => void load()} className="ml-auto font-semibold text-zinc-100!">Try again</button></div></Glass>}
      {!list && !error && <div className="text-[13.5px] text-zinc-500">Loading...</div>}

      {list?.requests.map(r => {
        const level = r.id in offer ? offer[r.id] : null;
        return (
          <Glass key={r.id} className="p-4">
            <div className="flex flex-col gap-3">
              <div className="min-w-0"><div className="text-[15px] font-semibold text-white truncate">{r.name} wants to be friends</div><div className="text-[12.5px] text-zinc-500 truncate">{r.email}</div></div>
              {can('food') && <><div className="text-[13px] text-zinc-300">What can they do with your food log?</div>
                <Pick name={r.name} value={level} onPick={l => setOffer(o => ({ ...o, [r.id]: l }))} busy={busy} /></>}
              <div className="flex gap-2">
                <button className={btnPrimary} disabled={busy} onClick={() => void act(() => apiService.acceptFriend(r.id, food(level)))}>Accept</button>
                <button className={btnGhost} disabled={busy} onClick={() => void act(() => apiService.removeFriend(r.id))}>Decline</button>
              </div>
            </div>
          </Glass>
        );
      })}

      {list?.friends.map(f => (
        <Glass key={f.id} className="p-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0"><div className="text-[15px] font-semibold text-white truncate">{f.name}</div><div className="text-[12.5px] text-zinc-500 truncate">{f.email}</div></div>
              {removing === f.id
                ? <div className="flex gap-2 shrink-0"><button className={btnGhost} onClick={() => setRemoving(null)}>Keep</button><button className={`${btnGhost} text-rose-300!`} disabled={busy} onClick={() => { setRemoving(null); void act(() => apiService.removeFriend(f.id)); }}>Unfriend</button></div>
                : <button className="shrink-0 text-[12.5px]! text-zinc-500! hover:text-white!" aria-label={`Remove ${f.name}`} onClick={() => setRemoving(f.id)}>Remove</button>}
            </div>
            {can('food') && <><div className="text-[13px] text-zinc-300">What {f.name} can do with your food log</div>
              <Pick name={f.name} value={f.shares.food ?? null} busy={busy} onPick={l => void act(() => apiService.shareWithFriend(f.id, food(l)))} /></>}
            <div className="text-[13px] text-zinc-400">{theirsText(f)}</div>
          </div>
        </Glass>
      ))}

      {list && (
        <Glass className="p-4">
          <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); void ask(); }}>
            <Label>Add a friend</Label>
            <div className="flex gap-2">
              <input className={field} type="email" autoComplete="off" placeholder="Their email" aria-label="Their email" value={email} onChange={e => setEmail(e.target.value)} />
              <button className={`${btnPrimary} inline-flex items-center gap-1.5 shrink-0`} disabled={busy || !email.trim()}><UserPlus size={14} />Ask</button>
            </div>
            <div className="text-[12.5px] text-zinc-500">Use the email they sign in with here. If they don't have an account yet, ask again once they do.</div>
            {list.sent.map(s => (
              <div key={s.id} className="flex items-center gap-3 text-[13px] text-zinc-400"><span className="flex-1 min-w-0 truncate">Asked {s.email}</span>
                <button type="button" className="shrink-0 text-[12.5px]! text-zinc-300! hover:text-white!" disabled={busy} onClick={() => void act(() => apiService.removeFriend(s.id))}>Take back</button></div>
            ))}
          </form>
        </Glass>
      )}
    </div>
  );
}
