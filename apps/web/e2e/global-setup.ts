import { chromium, type FullConfig } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const PASSWORD = 'Demo-Password-2026';
export const ROLES = {
  admin: 'admin@demo.school',
  teacher: 'teacher@demo.school',
  student: 'student.a@demo.school',
  parent: 'parent.a@demo.school',
} as const;
export const AUTH_DIR = path.join(__dirname, '.auth');

/** Sign in once per role through the real login page and keep the cookies, so tests start already signed in. */
export default async function globalSetup(config: FullConfig) {
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const baseURL = config.projects[0].use.baseURL!;
  const browser = await chromium.launch({ channel: 'chrome' });
  for (const [role, email] of Object.entries(ROLES)) {
    const page = await browser.newPage({ baseURL });
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 });
    await page.context().storageState({ path: path.join(AUTH_DIR, `${role}.json`) });
    await page.close();
  }
  await browser.close();
}
