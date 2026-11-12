import { expect, type Page } from '@playwright/test';
import path from 'node:path';
import { AUTH_DIR } from './global-setup';

export const as = (role: 'admin' | 'teacher' | 'student' | 'parent') => ({ storageState: path.join(AUTH_DIR, `${role}.json`) });

/** Collect anything the browser itself complains about: uncaught errors, console errors, failed API calls. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text().slice(0, 200)));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`));
  return { expectNone: () => expect(problems, problems.join('\n')).toEqual([]) };
}
