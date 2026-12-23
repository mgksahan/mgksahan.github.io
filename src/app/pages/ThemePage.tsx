import type { CSSProperties, ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronLeft, Palette, Plus } from 'lucide-react';
import { tokenSub, useAuth } from '../context/AuthContext';
import { Glass, Label, Meter, Ring, ACC, num } from '../components/appkit';
import { BACKGROUNDS, COLOURS, ORIGINAL, PRESETS, fitColour, isLight, sameTheme, type Theme, type ThemeKey } from '../lib/theme';
import { retrySave, setTheme, useTheme, useThemeSave } from '../lib/themeStore';

// /app/theme: each person picks their own colours. A tap applies to the whole page at once, so the page is its own preview,
// and saves to their account by itself. The rules that keep every choice readable are in lib/theme.ts.

function PresetTile({ name, theme, on, onPick }: { name: string; theme: Theme | null; on: boolean; onPick: () => void }) {
  const t = theme ?? ORIGINAL, light = isLight(t.bg), ink = light ? '#000000' : '#ffffff';
  const card: CSSProperties = { background: light ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.07)', boxShadow: light ? '0 2px 8px -4px rgba(0,0,0,0.3)' : undefined };
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className="flex flex-col gap-1.5 text-left min-w-0">
      <span className={`relative flex w-full flex-col gap-2 rounded-xl border p-2.5 ${on ? 'border-white/60 ring-2 ring-white/60' : 'border-white/15'}`} style={{ background: t.bg }}>
        <span className="flex items-center gap-2 rounded-lg p-2" style={card}>
          <span className="h-5 w-5 shrink-0 rounded-full border-[3px]" style={{ borderColor: fitColour(t.food, t.bg) }} />
          <span className="flex flex-1 flex-col gap-1">
            <span className="h-1 w-full rounded-full opacity-70" style={{ background: ink }} />
            <span className="h-1 w-2/3 rounded-full opacity-30" style={{ background: ink }} />
          </span>
        </span>
        <span className="flex gap-1.5">{(['food', 'organizer', 'gym', 'body'] as const).map(k => <span key={k} className="h-2 flex-1 rounded-full" style={{ background: fitColour(t[k], t.bg) }} />)}</span>
        {on && <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white" style={{ color: 'var(--background)' }}><Check size={12} strokeWidth={3} aria-hidden /></span>}
      </span>
      <span className={`text-[13px] ${on ? 'font-semibold text-white' : 'text-zinc-400'}`}>{name}</span>
    </button>
  );
}

// A row of colours plus "+", which opens the device's own colour picker
function Swatches({ label, value, options, show, onPick }: { label: string; value: string; options: string[]; show: (hex: string) => string; onPick: (hex: string) => void }) {
  const own = !options.includes(value);
  const dot = 'relative flex h-9 w-9 items-center justify-center rounded-full border border-white/20';
  const mark = (hex: string): ReactNode => <Check size={15} strokeWidth={3} aria-hidden style={{ color: isLight(hex) ? '#000000' : '#ffffff' }} />;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map(hex => (
        <button key={hex} type="button" aria-label={`${label} ${hex}`} aria-pressed={value === hex} onClick={() => onPick(hex)}
          className={`${dot} ${value === hex ? 'ring-2 ring-white/60' : ''}`} style={{ background: show(hex) }}>{value === hex && mark(show(hex))}</button>
      ))}
      <label className={`${dot} cursor-pointer focus-within:ring-2 focus-within:ring-white/60 ${own ? 'ring-2 ring-white/60' : 'border-dashed'}`} style={own ? { background: show(value) } : undefined} title="Any colour">
        {own ? mark(show(value)) : <Plus size={15} className="text-zinc-300" aria-hidden />}
        <input type="color" value={value} onChange={e => onPick(e.target.value)} aria-label={`${label}: any colour`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

export function ThemePage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const theme = useTheme(), saving = useThemeSave();
  const sub = tokenSub(user?.token);
  const now = theme ?? ORIGINAL;
  const pick = (next: Theme | null) => { if (sub) setTheme(sub, next && sameTheme(next, null) ? null : next); };
  const put = (key: ThemeKey, hex: string) => pick({ ...now, [key]: hex });
  // Back to the app they came from; opened directly, there is nothing to go back to
  const back = () => { if (window.history.state?.idx > 0) navigate(-1); else navigate('/app'); };

  const parts: { key: ThemeKey; name: string; show: boolean }[] = [
    { key: 'food', name: 'Food', show: can('food') },
    { key: 'organizer', name: 'Organizer', show: can('organizer') },
    { key: 'gym', name: 'Gym', show: can('gym') },
    { key: 'body', name: 'Body weight', show: can('food') || can('gym') },
  ];

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-4 text-zinc-200" style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}>
      <header className="flex flex-col gap-1.5">
        <button type="button" onClick={back} className="self-start inline-flex items-center gap-0.5 -ml-1 text-[12px]! uppercase tracking-[0.12em] font-medium text-zinc-500! hover:text-white!"><ChevronLeft size={16} aria-hidden />Back</button>
        <h1 className="font-semibold text-white flex items-center gap-2.5" style={{ margin: 0, fontSize: 26, lineHeight: 1.15, letterSpacing: '-0.01em', maxWidth: 'none' }}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200"><Palette size={18} aria-hidden /></span>Theme
        </h1>
        <p className="text-[13.5px] text-zinc-400" style={{ margin: 0 }} role="status">
          Only you see this.{' '}
          {saving === 'saving' ? 'Saving...' : saving === 'saved' ? 'It follows your account to all your devices.'
            : <>Not saved to your account yet. <button type="button" onClick={retrySave} className="text-[13.5px]! font-semibold text-zinc-100! underline">Try again</button></>}
        </p>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {PRESETS.map(p => <PresetTile key={p.name} name={p.name} theme={p.theme} on={sameTheme(p.theme, theme)} onPick={() => pick(p.theme)} />)}
      </div>

      <Glass className="p-4">
        <div className="flex flex-col gap-5">
          <div>
            <div className="text-[15px] font-semibold text-white">Make it yours</div>
            <div className="text-[12.5px] text-zinc-500">Colours adjust a little when needed, so text stays easy to read.</div>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Background</Label>
            <Swatches label="Background" value={now.bg} options={BACKGROUNDS} show={hex => hex} onPick={hex => put('bg', hex)} />
          </div>
          {parts.filter(p => p.show).map(p => (
            <div key={p.key} className="flex flex-col gap-2">
              <Label>{p.name}</Label>
              <Swatches label={p.name} value={now[p.key]} options={COLOURS} show={hex => fitColour(hex, now.bg)} onPick={hex => put(p.key, hex)} />
            </div>
          ))}
        </div>
      </Glass>

      {can('food') && (
        <Glass glow={ACC.food} className="p-4">
          <div className="flex flex-col gap-3">
            <Label>How it looks</Label>
            <div className="flex items-center gap-4">
              <Ring value={1240} max={1900} color={ACC.food} size={84} stroke={8}>
                <span className="text-[17px] font-semibold leading-none text-white" style={num}>660</span>
                <span className="mt-1 text-[10px] uppercase tracking-wider text-zinc-500">left</span>
              </Ring>
              <div className="flex flex-1 flex-col gap-2.5 min-w-0">
                <Meter label="Protein" value={72} max={110} color={ACC.protein} />
                <Meter label="Carbs" value={138} max={210} color={ACC.carbs} />
              </div>
            </div>
          </div>
        </Glass>
      )}
    </div>
  );
}
