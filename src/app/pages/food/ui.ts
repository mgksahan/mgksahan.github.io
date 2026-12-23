import { useSyncExternalStore } from 'react';
import { ACC } from '../../components/appkit';

// Shared styling for the Food app: the /app hub look (components/appkit.tsx): glass cards, amber food accent,
// small uppercase labels, zinc text, tabular numbers. Cards that want the accent glow use <Card glow> from ./Card.
export const glass = 'rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[var(--card-hi,color-mix(in_oklab,var(--color-white)_6%,transparent))] to-[var(--card-lo,color-mix(in_oklab,var(--color-white)_1.5%,transparent))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.6))]';
export const card = `${glass} p-4`;
// 16px on phones: iPhones zoom the page into inputs with smaller text
export const field = 'w-full min-w-0 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-base lg:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-300/60 focus:bg-white/[0.06] transition-colors [&>option]:bg-[var(--raise,#141518)]';
export const btnPrimary = 'rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-[var(--on-accent,#000)]! hover:bg-amber-200 disabled:opacity-40 disabled:cursor-default transition-colors';
export const btnGhost = 'rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[13px] text-zinc-400! hover:text-white! hover:bg-white/[0.06] transition-colors';
export const label = 'text-[11px] uppercase tracking-[0.08em] text-zinc-500 font-medium';
// Small pill tags on entries (recipe link, estimate)
export const tag = 'shrink-0 rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide';
// In search results: a food from a friend's diary that I have never logged
export const friendTag = `${tag} max-w-[50%] truncate bg-sky-300/15 text-sky-200`;
export const MACRO = {
  protein: { label: 'Protein', hex: ACC.protein },
  carbs: { label: 'Carbs', hex: ACC.carbs },
  fat: { label: 'Fat', hex: ACC.fat },
} as const;
export const WEIGHT = ACC.body;   // body weight charts use the hub's Body accent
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
