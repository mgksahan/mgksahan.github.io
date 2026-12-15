import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { Timer, Utensils, Dumbbell, Scale, LayoutGrid } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTrack, startSync, type TrackState } from '../lib/trackStore';

// Personal "super app" hub at /app (owner only). One tile per sub-app; Time shows today's tracked time live.

const fmtDur = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

// Time tracked today: saved entries clipped to today, plus the running (or paused) timer stretch.
function todayMs(s: TrackState, at: number) {
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  const from = d.getTime(), to = from + 86400000;
  let ms = 0;
  for (const e of Object.values(s.entries)) ms += Math.max(0, Math.min(e.end, to) - Math.max(e.start, from));
  const t = s.timer.timer;
  if (t) ms += t.acc + (t.since ? at - t.since : 0);
  return ms;
}

interface Tile { to: string; title: string; icon: ReactNode; accent: string; glance: string; live?: boolean }

export function Hub() {
  const s = useTrack();
  const [now, setNow] = useState(Date.now());
  const running = !!s.timer.timer?.since;
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), running ? 1000 : 30000); return () => clearInterval(id); }, [running]);

  const tracked = todayMs(s, now);
  const tiles: Tile[] = [
    { to: '/app/time', title: 'Time', icon: <Timer size={22} />, accent: 'text-cyan-300', glance: `${tracked ? fmtDur(tracked) : 'Nothing'} today${!running && s.timer.timer ? ' · paused' : ''}`, live: running },
    { to: '/app/food', title: 'Food', icon: <Utensils size={22} />, accent: 'text-amber-300', glance: 'Meals & macros' },
    { to: '/gym', title: 'Gym', icon: <Dumbbell size={22} />, accent: 'text-emerald-300', glance: 'Workouts' },
    { to: '/fitness', title: 'Fitness', icon: <Scale size={22} />, accent: 'text-violet-300', glance: 'Weight & body' },
  ];

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-5" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <h1 className="font-semibold text-white flex items-center gap-2" style={{ margin: 0, fontSize: 22, lineHeight: 1.25, letterSpacing: 'normal', maxWidth: 'none' }}>
        <LayoutGrid size={20} className="text-cyan-300" aria-hidden />Apps
      </h1>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(t => (
          <Link key={t.to} to={t.to} className="rounded-xl border border-white/10 bg-[#141518] p-4 flex flex-col gap-3 no-underline hover:border-white/25 hover:bg-[#1a1c20] transition-colors min-h-[120px]">
            <span className={t.accent}>{t.icon}</span>
            <span className="mt-auto flex flex-col gap-0.5 min-w-0">
              <span className="text-white font-semibold text-[16px] flex items-center gap-2">{t.title}{t.live && <span className="h-2 w-2 rounded-full bg-cyan-300 animate-pulse" title="Timer running" />}</span>
              <span className="text-zinc-400 text-[12.5px] truncate" style={{ fontVariantNumeric: 'tabular-nums' }}>{t.glance}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function HubPage() {
  const { isAdmin, isLoading } = useAuth();
  useEffect(() => { if (isAdmin) return startSync(); }, [isAdmin]);

  if (isLoading) return <div className="flex-1 flex items-center justify-center text-zinc-400">Loading...</div>;
  if (!isAdmin) return <Navigate to="/login?next=/app" replace />;
  return <Hub />;
}
