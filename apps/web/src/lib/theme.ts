'use client';

import { useCallback, useEffect, useState } from 'react';

export type ThemeColor = 'blue' | 'green' | 'red' | 'orange' | 'lightblue';
export type ThemeMode = 'light' | 'dark';
export const THEMES: { id: ThemeColor; label: string; swatch: string }[] = [
  { id: 'blue', label: 'Charcoal', swatch: '#222222' },
  { id: 'green', label: 'Green', swatch: '#16a34a' },
  { id: 'red', label: 'Red', swatch: '#e02424' },
  { id: 'orange', label: 'Orange', swatch: '#f75820' },
  { id: 'lightblue', label: 'Violet', swatch: '#7859fc' },
];
const KEY = 'aa-theme';
const DEFAULT = { color: 'orange' as ThemeColor, mode: 'light' as ThemeMode };

function read(): { color: ThemeColor; mode: ThemeMode } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && THEMES.some((t) => t.id === v.color) && (v.mode === 'light' || v.mode === 'dark')) return v;
  } catch { /* private window or blocked storage: use the default */ }
  return DEFAULT;
}

/** Puts `theme-<colour> theme-<mode>` on <body>, keeping the other classes (the font variable) intact. */
export function applyTheme(color: ThemeColor, mode: ThemeMode) {
  const cl = document.body.classList;
  [...cl].filter((c) => c.startsWith('theme-')).forEach((c) => cl.remove(c));
  cl.add(`theme-${color}`, `theme-${mode}`);
}

export function useTheme() {
  const [state, setState] = useState(DEFAULT);
  useEffect(() => { const s = read(); setState(s); applyTheme(s.color, s.mode); }, []);
  const set = useCallback((next: Partial<typeof DEFAULT>) => {
    setState((cur) => {
      const s = { ...cur, ...next };
      applyTheme(s.color, s.mode);
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not saved; still applied for this visit */ }
      return s;
    });
  }, []);
  return { ...state, set };
}
