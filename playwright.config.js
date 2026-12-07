import { defineConfig } from '@playwright/test';

const dev = process.env.E2E_DEV === '1';
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    baseURL: 'http://127.0.0.1:4175/margin-pdf-reader/',
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: dev
      ? 'npm run dev -- --port 4175 --strictPort'
      : 'npm run preview -- --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175/margin-pdf-reader/',
    reuseExistingServer: false,
  },
});
