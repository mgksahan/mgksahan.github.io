// A person's own colours for the apps (/app, /gym, /fitness). They pick a background and one colour per section;
// everything else (text, cards, lines, lighter and darker shades) is worked out here so that it stays readable.
//
// How it reaches the page: the apps are written with Tailwind's white/zinc for text and surfaces and one colour family per
// section (cyan = organizer, amber = food, emerald = gym, violet = body). themeVars() gives those variables new values, so
// "white" means "the text colour", which is dark on a light theme. No theme = no variables = the original look.
// Colours with a fixed meaning (mint = good, gold = warning, rose/red = late or over) are never a section's colour.
// Pure: no DOM. themeStore.ts applies and saves it.

export interface Theme { bg: string; food: string; organizer: string; gym: string; body: string }
export type ThemeKey = keyof Theme;
const KEYS: ThemeKey[] = ['bg', 'food', 'organizer', 'gym', 'body'];

export const ORIGINAL: Theme = { bg: '#0a0a0a', food: '#fcd34d', organizer: '#67e8f9', gym: '#6ee7b7', body: '#c4b5fd' };

export const PRESETS: { name: string; theme: Theme | null }[] = [
  { name: 'Original', theme: null },
  { name: 'Blush', theme: { bg: '#fdf1f4', food: '#d6457a', organizer: '#9a5bc4', gym: '#c2573f', body: '#7a62c9' } },
  { name: 'Lavender', theme: { bg: '#f5f1fd', food: '#7c4fd0', organizer: '#3f6fd1', gym: '#23836f', body: '#c04a92' } },
  { name: 'Cream', theme: { bg: '#fbf5ea', food: '#b3591c', organizer: '#2f7480', gym: '#5c7a2b', body: '#9b5674' } },
  { name: 'Sage', theme: { bg: '#f0f6ef', food: '#3d7d4c', organizer: '#24788a', gym: '#8a6a1c', body: '#7a63a8' } },
  { name: 'Sky', theme: { bg: '#eff6fc', food: '#1f74bd', organizer: '#5a5fcf', gym: '#1b7f78', body: '#b34f85' } },
  { name: 'Rosewood', theme: { bg: '#1d1116', food: '#f79ab8', organizer: '#d3a5f0', gym: '#f3b08e', body: '#b9b0f5' } },
  { name: 'Ocean', theme: { bg: '#0b1622', food: '#6cc7f5', organizer: '#8fb0ff', gym: '#5fdcc4', body: '#c9a9f7' } },
  { name: 'Forest', theme: { bg: '#101a14', food: '#a8d672', organizer: '#7fd1c0', gym: '#e8c46a', body: '#c0b3ea' } },
];

export const BACKGROUNDS = ['#ffffff', '#fdf1f4', '#f5f1fd', '#eff6fc', '#f0f6ef', '#fbf5ea', '#0a0a0a', '#1d1116', '#17122a', '#0b1622', '#101a14', '#1c1510'];
export const COLOURS = ['#ef6a6a', '#f08a4b', '#e8b931', '#7dbb4a', '#2fb58a', '#2fb3c9', '#4c93ee', '#8377ee', '#b56be0', '#ec6aa5'];

/** The theme when every part is a #rrggbb colour, otherwise null (the original look) */
export function cleanTheme(v: unknown): Theme | null {
  if (!v || typeof v !== 'object') return null;
  const t = v as Record<string, unknown>;
  if (!KEYS.every(k => typeof t[k] === 'string' && /^#[0-9a-f]{6}$/i.test(t[k] as string))) return null;
  return Object.fromEntries(KEYS.map(k => [k, (t[k] as string).toLowerCase()])) as unknown as Theme;
}
export const sameTheme = (a: Theme | null, b: Theme | null) => KEYS.every(k => (a ?? ORIGINAL)[k] === (b ?? ORIGINAL)[k]);

// ---- colour math: sRGB hex <-> OKLab / OKLCH (https://bottosson.github.io/posts/oklab/) ----
type Lab = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const rgbOf = (hex: string) => [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255));

function toLab(hex: string): Lab {
  const [r, g, b] = rgbOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toRgb([L, a, b]: Lab) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inGamut = (rgb: number[]) => rgb.every(c => c >= -0.0005 && c <= 1.0005);
/** Lightness, chroma and hue (radians) to hex; colours a screen can't show lose chroma, not hue */
function lch(L: number, C: number, h: number): string {
  const at = (c: number) => toRgb([L, c * Math.cos(h), c * Math.sin(h)]);
  let rgb = at(C);
  if (!inGamut(rgb)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (inGamut(at(mid))) lo = mid; else hi = mid; }
    rgb = at(lo);
  }
  return `#${rgb.map(c => Math.round(gam(Math.min(1, Math.max(0, c))) * 255).toString(16).padStart(2, '0')).join('')}`;
}
const partsOf = (hex: string) => { const [L, a, b] = toLab(hex); return { L, C: Math.hypot(a, b), h: Math.atan2(b, a) }; };
const mix = (a: string, b: string, t: number) => { const x = toLab(a), y = toLab(b), m = x.map((v, i) => v + (y[i] - v) * t); return lch(m[0], Math.hypot(m[1], m[2]), Math.atan2(m[2], m[1])); };
const lum = (hex: string) => { const [r, g, b] = rgbOf(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio, 1 to 21 */
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export const isLight = (hex: string) => partsOf(hex).L > 0.6;

/** Any picked colour as a usable background: very light or very dark, keeping its tint. Fitting twice changes nothing. */
export function fitBackground(hex: string): string {
  const { L, C, h } = partsOf(hex);
  const [min, max, chroma] = L > 0.6 ? [0.94, 1, 0.03] : [0.12, 0.27, 0.05];
  return L >= min - 0.005 && L <= max + 0.005 && C <= chroma + 0.005 ? hex : lch(Math.min(max, Math.max(min, L)), Math.min(chroma, C), h);
}

/** The same colour, lighter (on dark) or darker (on light) until it reads on `on` with at least this contrast */
function readable(hex: string, on: string, ratio: number): string {
  const { L, C, h } = partsOf(hex), step = isLight(on) ? -0.01 : 0.01;
  let out = hex;
  for (let l = L; contrast(out, on) < ratio && l > 0 && l < 1; l += step) out = lch(l, C, h);
  return out;
}

// The hardest surface text sits on: the page on light themes (cards are whiter), a raised card on dark ones
const hardest = (bg: string, ink: string, light: boolean) => mix(bg, ink, light ? 0.05 : 0.1);
const inkFor = (bg: string) => { const { C, h } = partsOf(bg); return isLight(bg) ? lch(0.24, Math.min(0.03, C * 2), h) : lch(0.985, Math.min(0.008, C), h); };
/** What a section colour looks like on this background */
export const fitColour = (hex: string, bg: string) => readable(hex, hardest(bg, inkFor(bg), isLight(bg)), 4.5);

export function themeVars(theme: Theme): Record<string, string> {
  const bg = fitBackground(theme.bg), light = isLight(bg), ink = inkFor(bg), base = hardest(bg, ink, light);
  const raise = light ? mix(bg, '#ffffff', 0.75) : mix(bg, ink, 0.07);
  const v: Record<string, string> = {};

  // Text and lines: white is the strongest text, zinc-100 to 900 step towards the background
  v['--color-white'] = ink;
  const steps: [number, number, number][] = light
    ? [[100, 0.98, 7], [200, 0.93, 7], [300, 0.84, 7], [400, 0.7, 5.5], [500, 0.62, 4.5], [600, 0.5, 3], [700, 0.3, 1], [800, 0.16, 1], [900, 0.08, 1]]
    : [[100, 0.98, 7], [200, 0.93, 7], [300, 0.86, 7], [400, 0.68, 5.5], [500, 0.55, 4.5], [600, 0.42, 3], [700, 0.3, 1], [800, 0.17, 1], [900, 0.09, 1]];
  for (const [n, t, ratio] of steps) v[`--color-zinc-${n}`] = readable(mix(bg, ink, t), base, ratio);

  // One family of shades: 300 is the colour itself, 200 and 100 are stronger text, 400 and 500 are fills
  const family = (names: string[], hex: string) => {
    const main = readable(hex, base, 4.5), { L, C, h } = partsOf(main);
    const shades: Record<number, string> = {
      100: readable(mix(main, ink, 0.6), base, 7), 200: readable(mix(main, ink, 0.3), base, 5.5), 300: main,
      400: light ? main : lch(L - 0.05, C, h), 500: light ? main : lch(L - 0.1, C, h),
    };
    for (const name of names) for (const [n, c] of Object.entries(shades)) v[`--color-${name}-${n}`] = c;
    return main;
  };
  v['--acc-food'] = family(['amber'], theme.food);
  v['--acc-org'] = family(['cyan'], theme.organizer);
  v['--acc-gym'] = family(['emerald'], theme.gym);
  v['--acc-body'] = family(['violet'], theme.body);
  if (light) {   // the fixed colours are pastels made for dark backgrounds
    family(['mint'], '#0f8a5f'); family(['gold', 'yellow'], '#a86a00'); family(['rose', 'red'], '#d0314f');
    family(['sky', 'blue'], '#1c78c0'); family(['orange'], '#c2570c');
  }
  v['--on-accent'] = light ? '#ffffff' : '#09090b';   // text on a filled button

  // Surfaces
  v['--raise'] = raise;   // menus, sheets, sticky bars
  v['--app-bg'] = bg;
  if (light) {
    v['--card-hi'] = 'rgba(255,255,255,0.92)'; v['--card-lo'] = 'rgba(255,255,255,0.7)';
    v['--inset'] = `color-mix(in srgb, ${ink} 4%, transparent)`;
    v['--shade'] = `color-mix(in srgb, ${ink} 18%, transparent)`;
    v['--status-bar'] = mix(ink, v['--acc-food'], 0.35);
  }

  // The shared UI kit (theme.css) and the site's global styles for plain links, lines and text (portfolio.css)
  const line = mix(bg, ink, light ? 0.14 : 0.16), quiet = v['--color-zinc-400'];
  Object.assign(v, {
    '--background': bg, '--foreground': ink, '--card': raise, '--card-foreground': ink, '--popover': raise, '--popover-foreground': ink,
    '--primary': ink, '--primary-foreground': bg, '--secondary': mix(bg, ink, 0.1), '--secondary-foreground': ink, '--muted-foreground': quiet,
    '--accent': mix(bg, ink, 0.1), '--accent-foreground': ink, '--border': line, '--input': line, '--input-background': raise,
    '--ring': v['--acc-org'], '--bg': bg, '--surface': raise, '--line': line, '--text': ink, '--muted': quiet, '--ice': v['--acc-org'], '--amber': v['--acc-food'],
  });
  return v;
}

export const themeCss = (theme: Theme) =>
  `:root.themed{color-scheme:${isLight(theme.bg) ? 'light' : 'dark'};${Object.entries(themeVars(theme)).map(([k, c]) => `${k}:${c}`).join(';')}}`;
