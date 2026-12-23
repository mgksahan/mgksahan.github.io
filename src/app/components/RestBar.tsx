import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, SkipForward } from 'lucide-react';
import { playRestDone, setRest, useRest } from '../lib/restTimer';
import { fade, num } from './appkit';
import { GYM } from './gymkit';

const clock = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, Math.floor(sec) % 60)).padStart(2, '0')}`;

// The rest timer card. Shown on the logging screen and on the plan view (raised above the Resume bar there).
export function RestBar({ raised = false }: { raised?: boolean }) {
  const rest = useRest();
  const [now, setNow] = useState(Date.now());
  const buzzedFor = useRef<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const restLeft = rest ? Math.ceil((rest.end - now) / 1000) : 0;
  useEffect(() => {
    if (!rest) return;
    if (restLeft > 0) { buzzedFor.current = null; return; }
    if (buzzedFor.current === rest.end) return;
    // already over when this opened (e.g. coming back from the plan): don't buzz again
    const fresh = Date.now() - rest.end < 2000;
    buzzedFor.current = rest.end;
    if (fresh) {
      playRestDone();
      try { navigator.vibrate?.([250, 120, 250]); } catch { /* not supported */ }
    }
  }, [rest, restLeft]);
  if (!rest) return null;
  return (
    <div className={`fixed inset-x-0 z-40 px-4 pb-4 pt-2 pointer-events-none ${raised ? 'bottom-28' : 'bottom-0'}`}>
      <div className={`pointer-events-auto relative isolate overflow-hidden mx-auto max-w-md rounded-2xl border p-3 flex items-center gap-3 bg-[var(--raise,#0f1012)]/90 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_40px_-12px_var(--shade,rgba(0,0,0,0.8))] ${restLeft <= 0 ? 'border-emerald-300/50' : 'border-white/10'}`}>
        <div aria-hidden className="pointer-events-none absolute -z-10 -top-20 -left-16 h-44 w-44 rounded-full blur-3xl" style={{ background: GYM, opacity: restLeft <= 0 ? 0.22 : 0.1 }} />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] uppercase tracking-[0.08em] font-medium text-zinc-500" style={num}>{restLeft <= 0 ? 'Rest over · next set' : 'Rest'} · target {clock((rest.end - rest.start) / 1000)}</div>
          <div className={`text-[32px] font-semibold tracking-tight leading-none mt-1 ${restLeft <= 0 ? 'text-emerald-300' : 'text-white'}`} style={num}>{restLeft <= 0 ? `+${clock(-restLeft)}` : clock(restLeft)}</div>
          <div className="text-xs text-zinc-400 mt-1" style={num}>Rested {clock((now - rest.start) / 1000)} so far</div>
          <div className="h-1.5 rounded-full bg-white/[0.07] mt-2 overflow-hidden">
            <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, (restLeft / rest.total) * 100))}%`, background: `linear-gradient(90deg, ${fade(GYM, 60)}, ${GYM})` }} />
          </div>
        </div>
        <button onClick={() => setRest(r => (r ? { ...r, end: r.end - 15000 } : r))} aria-label="15 seconds less" className="p-2.5 rounded-xl border border-white/[0.08] bg-white/[0.06] text-zinc-200! cursor-pointer"><Minus size={16} /></button>
        <button onClick={() => setRest(r => (r ? { ...r, end: Math.max(r.end, Date.now()) + 15000, total: r.total + 15 } : r))} aria-label="15 seconds more" className="p-2.5 rounded-xl border border-white/[0.08] bg-white/[0.06] text-zinc-200! cursor-pointer"><Plus size={16} /></button>
        <button onClick={() => setRest(null)} aria-label="Skip rest" className="p-2.5 rounded-xl border border-white/[0.08] bg-white/[0.06] text-zinc-200! cursor-pointer"><SkipForward size={16} /></button>
      </div>
    </div>
  );
}
