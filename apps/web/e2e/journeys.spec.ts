import { expect, test } from '@playwright/test';
import { as } from './helpers';

test.describe('what a student sees', () => {
  test.use(as('student'));
  test("Student A's prediction is the PRD's worked example, with three things to work on", async ({ page }) => {
    await page.goto('/student');
    await expect(page.getByText('67–78%').first()).toBeVisible();                       // PRD: overall 67-78%
    await expect(page.getByText('Medium risk').first()).toBeVisible();
    const next = page.locator('[aria-label="What to work on next"]');
    await expect(next.getByText(/^Current:/)).toHaveCount(3);                            // top three priority topics...
    for (const topic of ['Electricity', 'Probability', 'Circles']) await expect(next.getByText(topic, { exact: true })).toBeVisible();   // ...the ones the PRD worked example names
  });

  test('every label on the progress chart stays inside the chart', async ({ page }) => {
    await page.goto('/student');
    const labels = page.locator('[role="img"][aria-label$="progress"] .recharts-xAxis-tick-labels text');
    await expect(labels.first()).toBeVisible();
    const found = await labels.count();
    expect(found).toBeGreaterThanOrEqual(2);                                        // so this can never pass by matching nothing
    const clipped = await page.evaluate(() => {
      const box = document.querySelector('[role="img"][aria-label$="progress"]')!.getBoundingClientRect();   // the visible chart area
      return [...document.querySelectorAll('[role="img"][aria-label$="progress"] .recharts-xAxis-tick-labels text')]
        .map((t) => ({ text: t.textContent, r: t.getBoundingClientRect() }))
        .filter((t) => t.r.left < box.left - 0.5 || t.r.right > box.right + 0.5 || t.r.bottom > box.bottom + 0.5)   // a long label wraps and its second line falls out of the bottom
        .map((t) => t.text);
    });
    expect(clipped, 'labels cut off by the chart edge').toEqual([]);
  });

  test('the numbers can be traced to the assessments behind them', async ({ page }) => {
    await page.goto('/student');
    await page.getByRole('button', { name: 'Assessment sources' }).click();
    await expect(page.getByRole('dialog')).toContainText('Maths Class Test 1');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('what a teacher sees', () => {
  test.use(as('teacher'));
  test('the dashboard opens on Class 10, the class nearest its final exam', async ({ page }) => {
    await page.goto('/teacher');
    await expect(page.getByRole('heading', { name: /^Class 10/ })).toBeVisible();
  });

  test('from the risk queue a teacher opens a student and sees range, risk and sources', async ({ page }) => {
    await page.goto('/teacher/risk-queue');
    const first = page.getByRole('link', { name: /./ }).filter({ has: page.locator('xpath=self::*[contains(@href,"/teacher/students/")]') }).first();
    await first.click();
    await expect(page).toHaveURL(/\/teacher\/students\/\d+/);
    await expect(page.getByText('Overall prediction')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assessment sources' })).toBeVisible();
  });

  test('a report can be opened and downloaded as CSV', async ({ page }) => {
    await page.goto('/teacher/reports');
    await page.getByRole('button', { name: /Class performance summary/ }).click();
    await expect(page.getByRole('heading', { name: 'Class performance summary' })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.csv$/i);
    const text = (await import('node:fs')).readFileSync(await file.path(), 'utf8');
    expect(text.split('\n').length).toBeGreaterThan(2);                                   // a header and real rows
  });
});

test.describe('a request goes from a parent, to a teacher, and back', () => {
  test.describe.configure({ mode: 'serial' });

  test('the parent asks for help with a topic', async ({ browser }) => {
    const ctx = await browser.newContext(as('parent'));
    const page = await ctx.newPage();
    await page.goto('/parent/request');
    await expect(page.getByRole('button', { name: 'Send request' })).toBeDisabled();       // a topic is required
    await page.getByLabel('Topic').selectOption({ index: 1 });
    await page.getByLabel('Message').fill('Struggling with this one at home.');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Request sent')).toBeVisible();
    await expect(page.getByText('Struggling with this one at home.')).toBeVisible();      // appears under previous requests
    await ctx.close();
  });

  test('the teacher sees it and approves it', async ({ browser }) => {
    const ctx = await browser.newContext(as('teacher'));
    const page = await ctx.newPage();
    await page.goto('/teacher/requests');
    await expect(page.getByText('“Struggling with this one at home.”')).toBeVisible();
    await page.getByRole('button', { name: /Approve request from Student A/ }).click();
    await expect(page.getByText('Waiting for a decision (0)')).toBeVisible();
    await ctx.close();
  });

  test('the parent sees the answer', async ({ browser }) => {
    const ctx = await browser.newContext(as('parent'));
    const page = await ctx.newPage();
    await page.goto('/parent/request');
    await expect(page.getByText('approved')).toBeVisible();
    await ctx.close();
  });
});
