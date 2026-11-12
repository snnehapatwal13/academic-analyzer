import { defineConfig } from '@playwright/test';

// Browser tests run against a stack started by scripts/e2e.sh (it sets E2E_URL). They drive the Google Chrome installed on the machine,
// so no separate browser download is needed.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,                 // the tests share one database and some change it, in a fixed order
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.E2E_URL ?? 'http://127.0.0.1:3188',
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 900 },
  },
});
