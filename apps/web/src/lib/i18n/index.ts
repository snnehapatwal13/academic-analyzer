import { en, type MessageKey } from './en';

export type { MessageKey };

/** Locales with a catalogue. Add a file next to en.ts and list it here; missing keys fall back to English. */
/** `pseudo` is for tests: every message wrapped in brackets, so text that never went through t() stands out on screen. */
const pseudo = Object.fromEntries(Object.entries(en).map(([key, text]) => [key, `⟦${text}⟧`])) as Record<MessageKey, string>;
const CATALOGUES: Record<string, Partial<Record<MessageKey, string>>> = { en, pseudo };

let locale = 'en';

export function setLocale(next: string) {
  locale = next in CATALOGUES ? next : 'en';
}

/** The text for a key in the current locale, falling back to English. `{name}` placeholders are filled from `vars`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const text = CATALOGUES[locale]?.[key] ?? en[key];
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;
}
