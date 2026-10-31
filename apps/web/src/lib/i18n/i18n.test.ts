import { afterEach, expect, it } from 'vitest';
import { setLocale, t } from '.';
import { en } from './en';

afterEach(() => setLocale('en'));

it('returns the English text for a key', () => {
  expect(t('nav.teacher.dashboard')).toBe('Dashboard');
});

it('falls back to English for an unknown locale', () => {
  setLocale('xx');
  expect(t('nav.student.help')).toBe('? Help');
});

it('has no empty strings', () => {
  for (const [key, text] of Object.entries(en)) expect(text.trim(), key).not.toBe('');
});
