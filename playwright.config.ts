import { defineConfig, devices } from '@playwright/test';

const testPort = 47_159;
const baseURL = `http://127.0.0.1:${testPort}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'chromium-mobile', use: { ...devices['Pixel 7'], channel: 'chrome' } },
  ],
  webServer: {
    command: 'node --import tsx server.ts',
    url: `${baseURL}/api/health`,
    env: { PORT: String(testPort), DISABLE_HMR: 'true', GEMINI_API_KEY: '' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
