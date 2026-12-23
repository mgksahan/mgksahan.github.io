import { useSyncExternalStore } from 'react';
import { apiService } from '../../apiService';
import { cognitoService } from '../../cognitoService';
import { isNativeShell } from './shell';
import { cleanTheme, fitBackground, isLight, themeCss, type Theme } from './theme';

// The signed-in person's theme: applied to the page, kept on this device (so it shows before the first paint and offline)
// and saved to their account (PUT /me/theme; GET /me brings it to their other devices).

const KEY = 'app_theme_v1';   // index.html reads it too, for the splash
interface Saved { sub: string; theme: Theme | null; unsaved?: boolean }   // unsaved: the account doesn't have it yet
export type SaveState = 'saved' | 'saving' | 'failed';

let mine: Saved | null = null;
let state: SaveState = 'saved';
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const changed = () => subs.forEach(fn => fn());

// Same rule as the routes: the personal apps have themes, the public site keeps its own look.
// The Android app draws its own dark screens around these pages, so they stay as they are in there.
const APPS = /^\/(app|gym|fitness)(\/|$)/;
export function showThemeOn(pathname: string) {
  const theme = mine?.theme && APPS.test(pathname) && !isNativeShell() ? mine.theme : null;
  let el = document.getElementById('my-theme');
  if (theme) {
    if (!el) { el = document.createElement('style'); el.id = 'my-theme'; document.head.appendChild(el); }
    const css = themeCss(theme);
    if (el.textContent !== css) el.textContent = css;
  }
  document.documentElement.classList.toggle('themed', !!theme);
  document.documentElement.classList.toggle('light-theme', !!theme && isLight(theme.bg));
  document.querySelector("meta[name='theme-color']")?.setAttribute('content', theme?.bg ?? '#060912');
}

function set(next: Saved | null) {
  mine = next;
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  showThemeOn(window.location.pathname);
  changed();
}

/** Before the first paint: the copy on this device, if someone is signed in (it is removed when they sign out) */
export function initTheme() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved?.sub && cognitoService.getCurrentUser()) mine = { sub: saved.sub, theme: cleanTheme(saved.theme), unsaved: !!saved.unsaved };
  } catch { /* storage blocked or unreadable: the original look */ }
  showThemeOn(window.location.pathname);
}

/** GET /me answered for `sub`. A change this device couldn't save yet goes to the account; otherwise the account's theme wins. */
export function themeFromAccount(sub: string, theme: unknown) {
  if (mine?.sub === sub && mine.unsaved) { void save(); return; }
  set({ sub, theme: cleanTheme(theme) });
}

export function themeSignedOut() {
  clearTimeout(timer);
  state = 'saved';
  set(null);
}

async function save() {
  clearTimeout(timer);
  const sent = mine;
  if (!sent) return;
  state = 'saving'; changed();
  try {
    await apiService.saveTheme(sent.theme);
    if (mine !== sent) return;   // changed again meanwhile: that change has its own save on the way
    state = 'saved';
    set({ sub: sent.sub, theme: sent.theme });
  } catch {
    if (mine === sent) { state = 'failed'; changed(); }
  }
}
export const retrySave = () => void save();

/** Shows at once. The save waits a moment, because dragging in a colour picker changes the theme many times a second. */
export function setTheme(sub: string, theme: Theme | null) {
  set({ sub, theme: theme && { ...theme, bg: fitBackground(theme.bg) }, unsaved: true });
  state = 'saving';
  clearTimeout(timer);
  timer = setTimeout(() => void save(), 600);
  changed();
}

const subscribe = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
export const useTheme = () => useSyncExternalStore(subscribe, () => mine?.theme ?? null);
export const useThemeSave = () => useSyncExternalStore(subscribe, () => state);
