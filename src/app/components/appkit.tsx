import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight, TrendingUp, TrendingDown, Minus } from 'lucide-react';

// Shared look for /app and every sub-app (Organizer, Food, Gym, Body): dark glass cards with an accent glow,
// small uppercase labels, rings, sparklines and micro bars. The hub (/app) is the reference design.

export const num = { fontVariantNumeric: 'tabular-nums' } as const;

// One accent per sub-app, used for icons, glows and charts
// (lib/theme.ts sets the variables when the person picked their own theme; the hex is the original look).
// `good` and `late` have a meaning, so they stay green and red whatever the section colours are.
export const ACC = {
  org: 'var(--acc-org,#67e8f9)', food: 'var(--acc-food,#fcd34d)', body: 'var(--acc-body,#c4b5fd)', gym: 'var(--acc-gym,#6ee7b7)',
  shop: 'var(--color-orange-300,#fdba74)',
  protein: 'var(--color-rose-300,#fda4af)', carbs: 'var(--color-sky-300,#7dd3fc)', fat: 'var(--color-orange-300,#fdba74)',
  good: 'var(--color-mint-300,#6ee7b7)', late: 'var(--color-rose-300,#fda4af)',
};
// A see-through version of any colour, also of the ACC variables
export const fade = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

// Glass card: soft vertical gradient, hairline border, and an accent glow in the top-right corner.
export function Glass({ glow, className = '', style, children }: { glow?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[var(--card-hi,color-mix(in_oklab,var(--color-white)_6%,transparent))] to-[var(--card-lo,color-mix(in_oklab,var(--color-white)_1.5%,transparent))] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-12px_var(--shade,rgba(0,0,0,0.6))] min-w-0 ${className}`} style={style}>
      {glow && <div aria-hidden className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full opacity-[0.16] blur-3xl" style={{ background: glow }} />}
      <div className="relative h-full">{children}</div>
    </div>
  );
}

export const Label = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`text-[11px] uppercase tracking-[0.08em] text-zinc-500 font-medium ${className}`}>{children}</div>;
export const Big = ({ children, color, className = '' }: { children: ReactNode; color?: string; className?: string }) => <span className={`text-[32px] font-semibold leading-none tracking-tight ${className}`} style={{ ...num, color }}>{children}</span>;

export function PanelHead({ to, title, icon, color, extra }: { to: string; title: string; icon: ReactNode; color: string; extra?: ReactNode }) {
  return (
    <Link to={to} className="group flex items-center gap-2.5 no-underline text-white! hover:text-white!">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: fade(color, 12), color }}>{icon}</span>
      <span className="font-semibold text-[15px]">{title}</span>
      {extra}
      <ChevronRight size={16} className="ml-auto text-zinc-600 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
    </Link>
  );
}

export function Ring({ value, max, color, size = 96, stroke = 9, children }: { value: number; max: number; color: string; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="color-mix(in srgb, var(--color-white,#fff) 8%, transparent)" strokeWidth={stroke} />
        {f > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * f} ${c}`} style={{ transition: 'stroke-dasharray .6s ease' }} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

// Line sparkline with a soft gradient fill and a dot on the latest value.
export function Spark({ values, color, height = 40, id }: { values: number[]; color: string; height?: number; id: string }) {
  if (values.length < 2) return <div style={{ height }} />;
  const W = 200, H = height, P = 3;
  const y0 = Math.min(...values), y1 = Math.max(...values), span = Math.max(0.1, y1 - y0);
  const px = (i: number) => P + i / (values.length - 1) * (W - 2 * P);
  const py = (v: number) => P + (1 - (v - y0) / span) * (H - 2 * P);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full block" style={{ height }} aria-hidden>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.28} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
      <path d={`${d} L${px(values.length - 1)},${H} L${px(0)},${H} Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={px(values.length - 1)} cy={py(values[values.length - 1])} r={3} fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Micro bar chart; the last bar (today) is full strength, the rest dimmed.
export function Bars({ values, color, height = 36, titles }: { values: number[]; color: string; height?: number; titles?: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex items-end gap-[3px]" style={{ height }} aria-hidden>
      {values.map((v, i) => (
        <div key={i} title={titles?.[i]} className="flex-1 rounded-[3px]" style={{ height: `${Math.max(v > 0 ? 12 : 6, v / max * 100)}%`, background: v > 0 ? color : 'color-mix(in srgb, var(--color-white,#fff) 7%, transparent)', opacity: v > 0 ? (i === values.length - 1 ? 1 : 0.45) : 1 }} />
      ))}
    </div>
  );
}

export function Meter({ label, value, max, color, unit = 'g' }: { label: string; value: number; max: number | null; color: string; unit?: string }) {
  const f = max ? Math.min(100, value / max * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline text-[12.5px] text-zinc-300">{label}<span className="ml-auto text-zinc-400" style={num}><span className="text-zinc-100">{Math.round(value)}</span>{max ? ` / ${max}` : ''} {unit}</span></div>
      <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${f}%`, background: `linear-gradient(90deg, ${fade(color, 60)}, ${color})`, transition: 'width .6s ease' }} /></div>
    </div>
  );
}

export function Delta({ v, unit, goodDown = false, digits = 1 }: { v: number | null; unit: string; goodDown?: boolean; digits?: number }) {
  if (v === null) return null;
  const flat = Math.abs(v) < Math.pow(10, -digits) / 2;
  const good = flat ? null : (v < 0) === goodDown;
  const Icon = flat ? Minus : v > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[11.5px] ${good === null ? 'bg-white/[0.06] text-zinc-400' : good ? 'bg-mint-400/10 text-mint-300' : 'bg-rose-400/10 text-rose-300'}`} style={num}>
      <Icon size={12} />{v > 0 ? '+' : ''}{v.toFixed(digits)}{unit}
    </span>
  );
}

export function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-white/10 px-3 py-3 text-[13px] text-zinc-500"><span className="text-zinc-600">{icon}</span>{children}</div>;
}

