import { expect, test } from '@playwright/test';
import { PASSWORD } from './global-setup';

test('a signed-out visitor is sent to the login page', async ({ page }) => {
  await page.goto('/teacher');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('a wrong password is refused with a message and no hint which part was wrong', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('teacher@demo.school');
  await page.getByLabel('Password').fill('not-the-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  const wrongUser = page.getByRole('alert');
  const text = await wrongUser.innerText();
  await page.getByLabel('Email').fill('nobody@demo.school');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText(text);        // an unknown email gets the same answer as a wrong password
});

test('each role signs in to its own home and signing out locks the door again', async ({ page }) => {
  const homes: [string, string][] = [['admin@demo.school', '/admin'], ['teacher@demo.school', '/teacher'], ['student.a@demo.school', '/student'], ['parent.a@demo.school', '/parent']];
  for (const [email, home] of homes) {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(new RegExp(home + '$'));
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto(home);
    await expect(page).toHaveURL(/\/login/);
  }
});

test('a teacher cannot open the admin area', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: 'e2e/.auth/teacher.json' });
  const page = await ctx.newPage();
  await page.goto('/admin');
  await expect(page).not.toHaveURL(/\/admin$/);               // sent back to their own home
  await expect(page.getByRole('heading', { name: /Getting started/ })).toHaveCount(0);
  await ctx.close();
});
