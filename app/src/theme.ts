// Applies the theme (auto/dark/light) and accent color from Settings, and keeps the iOS status bar readable.
import { StatusBar, Style } from '@capacitor/status-bar';
import { getSettings } from './settings';
import { isNative } from './native-http';

const dark = matchMedia('(prefers-color-scheme: dark)');
let playerOpen = false;

export function resolvedTheme(): 'dark' | 'light' {
  const t = getSettings().theme;
  return t === 'auto' ? (dark.matches ? 'dark' : 'light') : t;
}

export function applyTheme(): void {
  const root = document.documentElement;
  const theme = resolvedTheme();
  root.dataset.theme = theme;
  const accent = getSettings().accent;
  if (accent === 'pink') delete root.dataset.accent; else root.dataset.accent = accent;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f2f2f7' : '#0b0b0f');
  updateStatusBar();
}

/** The full player is always dark; call when it opens/closes so the status bar text stays visible. */
export function setPlayerOpen(open: boolean): void {
  playerOpen = open;
  updateStatusBar();
}

function updateStatusBar(): void {
  if (!isNative) return;
  // Style.Dark = light text (for dark backgrounds), Style.Light = dark text.
  const style = playerOpen || resolvedTheme() === 'dark' ? Style.Dark : Style.Light;
  StatusBar.setStyle({ style }).catch(() => {});
}

dark.addEventListener('change', () => { if (getSettings().theme === 'auto') applyTheme(); });
