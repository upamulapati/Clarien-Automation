import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/Finacle/crmCIFRetail',
  testMatch: 'crmCIFEndToEnd.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 10 * 60 * 1000,
  globalTimeout: 20 * 60 * 1000,
  reporter: [['list'], ['html', { outputFolder: './reports/htmlReport', open: 'never' }]],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on',
    ...devices['Desktop Chrome'],
  },
});
