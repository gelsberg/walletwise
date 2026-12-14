import * as React from 'react';

/**
 * Light / dark theme. A choice made with the toggle is kept in localStorage and applies on every
 * page. Until one is made, the public pages (the landing page and the sign-in pages) open dark and
 * the app opens light. public/theme-init.js applies the same rule before first paint so there is
 * no flash of the wrong theme; keep its list of paths in step with DARK_BY_DEFAULT.
 */
export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'sw-theme';
const listeners = new Set<() => void>();

/** The pages that open dark when the visitor has not chosen a theme. */
export const DARK_BY_DEFAULT = ['/welcome', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email'];

/** The page the theme is for: kept up to date by ThemeRouteSync as the router moves. */
let currentPath = typeof window === 'undefined' ? '/' : window.location.pathname;

export function defaultTheme(pathname: string): Theme {
  return DARK_BY_DEFAULT.includes(pathname) ? 'dark' : 'light';
}

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function readTheme(): Theme {
  return storedTheme() ?? defaultTheme(currentPath);
}

function apply(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#160a14' : '#faf3ef');
}

function notify() {
  listeners.forEach((l) => l());
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* storage unavailable (private mode) — still apply for this session */
  }
  apply(theme);
  notify();
}

/** Tells the theme which page is showing, so a visitor with no choice gets that page's default. */
export function syncThemeToPath(pathname: string) {
  if (pathname === currentPath) return;
  currentPath = pathname;
  apply(readTheme());
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const theme = React.useSyncExternalStore(subscribe, readTheme, (): Theme => 'light');
  const toggle = React.useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme]);
  return { theme, setTheme, toggle };
}
