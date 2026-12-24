import type { CSSProperties, ReactNode } from 'react';
import { ACC } from './appkit';

// Gym-only pieces on top of appkit (the hub's look): the emerald accent, glass class strings for elements that
// can't be a <Glass> (buttons, list items), pill badges and the frosted sticky bar. Visual only.

export const GYM = ACC.gym; // emerald-300

// Same surface as appkit's Glass, as a class string (for <button>/<li>/<summary> cards)
export const GLASS = 'relative isolate overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[var(--card-hi,color-mix(in_oklab,var(--color-white)_6%,transparent))] to-[var(--card-lo,color-mix(in_oklab,var(--color-white)_1.5%,transparent))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.6))]';
// A flatter inner tile inside a glass card (stat boxes, set rows)
export const INSET = 'rounded-xl border border-white/[0.06] bg-[var(--inset,rgba(0,0,0,0.25))]';
// Selected / active card outline in the gym accent
export const ACTIVE = 'border-emerald-300/50! bg-emerald-300/[0.06]';
// Frosted sticky bars (header, workout clock, Start bar)
export const FROST = 'bg-background/80 backdrop-blur-xl backdrop-saturate-150';
// Drawers and bottom sheets
export const SHEET = 'border-white/10 bg-[var(--raise,#0f1012)]/95 backdrop-blur-xl shadow-2xl shadow-black/60';

// The accent glow in a card's top-right corner (for cards built from GLASS)
export const Glow = ({ color = GYM, className = '' }: { color?: string; className?: string }) => (
  <div aria-hidden className={`pointer-events-none absolute -z-10 -top-24 -right-20 h-56 w-56 rounded-full opacity-[0.14] blur-3xl ${className}`} style={{ background: color }} />
);

type Tone = 'zinc' | 'gym' | 'amber' | 'rose' | 'violet' | 'sky';
const TONES: Record<Tone, string> = {
  zinc: 'border-white/10 bg-white/[0.05] text-zinc-300',
  gym: 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200',
  amber: 'border-gold-300/25 bg-gold-300/10 text-gold-200',
  rose: 'border-rose-300/25 bg-rose-300/10 text-rose-200',
  violet: 'border-violet-300/25 bg-violet-300/10 text-violet-200',
  sky: 'border-sky-300/25 bg-sky-300/10 text-sky-200',
};
export const pillCls = (tone: Tone = 'zinc') => `inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] font-medium leading-[18px] ${TONES[tone]}`;
export const Pill = ({ tone = 'zinc', className = '', style, children }: { tone?: Tone; className?: string; style?: CSSProperties; children: ReactNode }) => (
  <span className={`${pillCls(tone)} ${className}`} style={{ fontVariantNumeric: 'tabular-nums', ...style }}>{children}</span>
);

// How a logged set looks as a pill: warm-ups amber, drop sets violet (D), sets to failure rose (F)
export const setTone = (type: string): Tone => (type === 'warm-up' ? 'amber' : type === 'failure' ? 'rose' : type === 'drop' ? 'violet' : 'zinc');
export const SetMark = ({ type }: { type: string }) =>
  type === 'failure' ? <b title="To failure">F</b> : type === 'drop' ? <b title="Drop set">D</b> : null;

// Small round toggle chip (swap options, ranges). Text colours carry `!` because global CSS colours every <button>.
export const chipCls = (active: boolean) =>
  `rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${active ? 'border-emerald-300/50 bg-emerald-300/10 text-emerald-200!' : 'border-white/10 bg-white/[0.03] text-zinc-400! hover:text-zinc-100! hover:bg-white/[0.06]'}`;

// Header buttons: quiet glass pills
export const ghostCls = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300! no-underline hover:bg-white/[0.08] hover:text-white! transition-colors cursor-pointer';

// Primary call to action in the gym accent (dark text on emerald)
export const primaryCls = 'bg-emerald-300 hover:bg-emerald-200 text-[var(--on-accent,#09090b)]! shadow-[0_8px_24px_-8px_color-mix(in_srgb,var(--acc-gym,#6ee7b7)_55%,transparent)] transition-colors cursor-pointer';
