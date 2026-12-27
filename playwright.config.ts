import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'line',
  // A UTF-8 locale: without one Chromium saves a file whose name has an umlaut as "download".
  use: { baseURL: 'http://127.0.0.1:4173/', trace: 'off', launchOptions: { env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string> } },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npx vite preview --outDir dist-e2e --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: false,
  },
});
