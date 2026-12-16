import { useSyncExternalStore } from 'react';

// Shared styling for the Food app (same conventions as the Track page)
export const card = 'rounded-xl border border-white/10 bg-[#141518] p-4';
export const field = 'w-full min-w-0 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-cyan-300/60 [&>option]:bg-[#141518]';
export const btnPrimary = 'rounded-lg bg-cyan-300 px-4 py-2 text-sm font-semibold text-black! hover:bg-cyan-200 disabled:opacity-40 disabled:cursor-default';
export const btnGhost = 'rounded-lg border border-white/10 px-3 py-1.5 text-[13px] text-zinc-400! hover:text-white!';
export const label = 'text-[11px] uppercase tracking-[0.08em] text-zinc-500';
export const MACRO = {
  protein: { label: 'Protein', bar: 'bg-cyan-300', hex: '#67e8f9' },
  carbs: { label: 'Carbs', bar: 'bg-amber-300', hex: '#fcd34d' },
  fat: { label: 'Fat', bar: 'bg-fuchsia-300', hex: '#f0abfc' },
} as const;
export const fmtN = (n: number) => Math.round(n).toLocaleString();
export const fmtDay = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};
// The site's global h2 is a big display heading; app cards want a small one
export const h2Style = { margin: 0, fontSize: 14, lineHeight: 1.3, letterSpacing: 'normal', maxWidth: 'none' } as const;

// Desktop layout (Tailwind's lg breakpoint). Prefer lg: classes; use this only where the structure differs (e.g. Recipes split pane).
const DESK = '(min-width: 1024px)';
const deskSub = (fn: () => void) => { const m = window.matchMedia(DESK); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn); };
export const useIsDesktop = () => useSyncExternalStore(deskSub, () => window.matchMedia(DESK).matches, () => false);
