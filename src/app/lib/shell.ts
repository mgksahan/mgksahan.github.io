// Native shell: the Android app loads pages with ?shell=native. Remember it for the tab (sessionStorage) so internal
// navigation without the param keeps it, and mark <html> with "native-shell" so `.shell-hide` elements disappear.
const KEY = 'native_shell';

export function initShell() {
  try {
    if (new URLSearchParams(window.location.search).get('shell') === 'native') sessionStorage.setItem(KEY, '1');
    if (sessionStorage.getItem(KEY) === '1') document.documentElement.classList.add('native-shell');
  } catch { /* storage blocked: browser mode */ }
}

export const isNativeShell = () => typeof document !== 'undefined' && document.documentElement.classList.contains('native-shell');
