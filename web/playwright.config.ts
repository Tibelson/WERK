import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run the built app against the prism mock, so they exercise
 * the real contract rather than hand-written stubs.
 *
 * Start both before running:  npm run mock   (root, port 4010)
 */
const PORT = 3101;
const API = process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:4010';

export default defineConfig({
  testDir: './e2e',
  // Serial: these tests share one mock server and assert on its state.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    {
      // Posters often have no laptop, so the phone browser is a first-class
      // target, not an afterthought (rules/web.md).
      name: 'mobile',
      use: { ...devices['Pixel 5'] },
    },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    env: { NEXT_PUBLIC_API_BASE_URL: API },
    url: `http://127.0.0.1:${PORT}/signin`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
