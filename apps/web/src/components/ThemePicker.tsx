'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { t } from '@/lib/i18n';
import { THEMES, useTheme } from '@/lib/theme';

/** Header control: pick one of five theme colours and a light or dark sidebar. Remembered in this browser. */
export default function ThemePicker() {
  const th = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, []);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-label={t('theme.change')} title={t('theme.change')} onClick={() => setOpen(!open)}
        className="grid h-8 w-8 place-items-center rounded-full border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100">
        <Icon name="palette" className="h-4 w-4" />
      </button>
      {open && (
        <div role="group" aria-label={t('theme.group')} className="absolute right-0 z-50 mt-2 w-56 rounded-lg border border-neutral-200 bg-white p-3 text-xs shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
          <p className="font-semibold">{t('theme.colour')}</p>
          <div className="mt-2 flex gap-2">
            {THEMES.map((c) => (
              <button key={c.id} type="button" aria-label={t(`theme.color.${c.id}`)} aria-pressed={th.color === c.id} title={t(`theme.color.${c.id}`)} onClick={() => th.set({ color: c.id })}
                className={`h-6 w-6 rounded-full border-2 ${th.color === c.id ? 'border-neutral-900 ring-2 ring-white ring-offset-1 ring-offset-neutral-300' : 'border-white shadow'}`} style={{ background: c.swatch }} />
            ))}
          </div>
          <p className="mt-3 font-semibold">{t('theme.sidebar')}</p>
          <div className="mt-2 inline-flex overflow-hidden rounded-[5px] border border-neutral-200">
            {(['light', 'dark'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={th.mode === m} onClick={() => th.set({ mode: m })}
                className={`px-3 py-1 ${th.mode === m ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-700 hover:bg-neutral-100'}`}>{t(`theme.${m}`)}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
