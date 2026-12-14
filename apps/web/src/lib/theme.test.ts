import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { DARK_BY_DEFAULT, defaultTheme, setTheme, syncThemeToPath } from './theme';

const isDark = () => document.documentElement.classList.contains('dark');

describe('theme defaults', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    syncThemeToPath('/');
  });

  it('opens the landing and sign-in pages dark, and the app light', () => {
    expect(defaultTheme('/welcome')).toBe('dark');
    expect(defaultTheme('/login')).toBe('dark');
    expect(defaultTheme('/register')).toBe('dark');
    expect(defaultTheme('/')).toBe('light');
    expect(defaultTheme('/budget')).toBe('light');
  });

  it('follows the page while no theme has been chosen', () => {
    syncThemeToPath('/welcome');
    expect(isDark()).toBe(true);
    syncThemeToPath('/budget');
    expect(isDark()).toBe(false);
  });

  it('keeps a chosen theme on every page', () => {
    syncThemeToPath('/welcome');
    setTheme('light');
    expect(isDark()).toBe(false);
    syncThemeToPath('/login');
    expect(isDark()).toBe(false);

    setTheme('dark');
    syncThemeToPath('/budget');
    expect(isDark()).toBe(true);
  });

  it('lists the same dark-by-default pages as the before-paint script', () => {
    const script = readFileSync(resolve(__dirname, '../../public/theme-init.js'), 'utf8');
    for (const path of DARK_BY_DEFAULT) expect(script).toContain(`'${path}'`);
  });
});
