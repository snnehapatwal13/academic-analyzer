import { expect, test } from '@playwright/test';
import { PASSWORD } from './global-setup';
import { watch } from './helpers';

test('the platform owner opens a school as its admin, then goes back to all schools', async ({ page }) => {
  const w = watch(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill('owner@demo.platform');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/platform/);

  await page.getByRole('button', { name: /^Open / }).first().click();
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByRole('button', { name: 'Back to all schools' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Back to all schools' }).click();
  await expect(page).toHaveURL(/\/platform/);
  await expect(page.getByRole('button', { name: /^Open / }).first()).toBeVisible();
  w.expectNone();
});
