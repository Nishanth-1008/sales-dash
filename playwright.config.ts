import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:8787',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 20000,
    navigationTimeout: 30000,
  },
  // Vite dev server crashes on Node v26; `npm run build:start` (vite build + static serve on 8787) works.
  webServer: {
    command: 'npm run build:start',
    port: 8787,
    baseURL: 'http://localhost:8787',
    reuseExistingServer: !process.env.CI,
    timeout: 300000,
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
  ],
});
