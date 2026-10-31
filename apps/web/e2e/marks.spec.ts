import { expect, test } from '@playwright/test';
import { as } from './helpers';

// The PRD's core loop in a real browser: a teacher creates a test, types the marks into the grid, publishes it, and a student's
// numbers move. Runs after the read-only journeys because it changes the demo school's data.
test.describe.configure({ mode: 'serial' });
const TITLE = 'Browser test: Mensuration quiz';

test('a teacher creates a draft assessment tagged to topics', async ({ browser }) => {
  const ctx = await browser.newContext(as('teacher'));
  const page = await ctx.newPage();
  await page.goto('/teacher/assessments');
  await page.getByRole('button', { name: 'New assessment' }).click();
  const form = page.locator('form');
  const cls = form.getByLabel('Class', { exact: true });
  await cls.selectOption({ label: (await cls.locator('option').allInnerTexts()).find((t) => t.startsWith('Class 10'))! });
  await form.getByLabel('Subject', { exact: true }).selectOption({ label: 'Mathematics' });
  await page.getByLabel(/^Title/).fill(TITLE);
  await page.getByLabel('Maximum marks').fill('10');
  const create = page.getByRole('button', { name: 'Create draft' });
  await expect(create).toBeDisabled();                                            // the tagged marks must add up to the maximum
  await page.getByLabel('Marks for Surface Areas & Volumes').fill('6');
  await page.getByLabel('Marks for Probability').fill('4');
  await expect(page.getByLabel('Tagged total')).toContainText('10');
  await create.click();
  await expect(page.getByRole('link', { name: `Enter marks for ${TITLE}` })).toBeVisible();
  await ctx.close();
});

test('the teacher fills the grid and publishes', async ({ browser }) => {
  const ctx = await browser.newContext(as('teacher'));
  const page = await ctx.newPage();
  page.on('dialog', (d) => void d.accept());                                      // "Publish ...? This cannot be undone."
  await page.goto('/teacher/assessments');
  await page.getByLabel('Filter by status').selectOption('draft');
  await page.getByRole('link', { name: `Enter marks for ${TITLE}` }).click();
  await expect(page.getByRole('textbox', { name: /, Probability$/ }).first()).toBeVisible();
  const publish = page.getByRole('button', { name: 'Publish marks' });
  await expect(publish).toBeDisabled();                                           // nothing entered yet
  for (const topic of ['Surface Areas & Volumes', 'Probability']) {
    const cells = page.getByRole('textbox', { name: new RegExp(', ' + topic.replace(/[&]/g, '\\&') + '$') });
    const n = await cells.count();
    expect(n).toBeGreaterThan(5);
    for (let i = 0; i < n; i++) await cells.nth(i).fill(topic === 'Probability' ? '3' : '2');
  }
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText(/Saved|All changes saved/i, { timeout: 15_000 });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(page.getByRole('status', { name: 'Publish result' })).toBeVisible({ timeout: 15_000 });
  await ctx.close();
});

test("the student's report now includes the new test, within five minutes", async ({ browser }) => {
  const ctx = await browser.newContext(as('student'));
  const page = await ctx.newPage();
  const started = Date.now();
  await expect(async () => {
    await page.goto('/student');
    await page.getByRole('button', { name: 'Assessment sources' }).click();
    await expect(page.getByRole('dialog')).toContainText(TITLE, { timeout: 2_000 });
  }).toPass({ timeout: 60_000, intervals: [1_000, 2_000] });
  expect(Date.now() - started).toBeLessThan(5 * 60_000);                          // PRD: within 5 minutes of publishing
  await ctx.close();
});
