import { defineConfig } from '@playwright/test';

// Layout and screenshot tests for templates. Run in CI, and locally with:
//   npx playwright test
// Locally, point at an installed Chromium with PW_CHROMIUM=/path/to/chromium.
const chromium = process.env['PW_CHROMIUM'];

export default defineConfig({
  testDir: 'packages/templates/e2e',
  testMatch: '*.spec.ts',
  outputDir: 'test-results',
  // Approved images live next to the tests. Only the Approve screenshots workflow writes them.
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  reporter: [['list']],
  // Pinned so fonts and anti-aliasing match from run to run.
  use: {
    baseURL: 'http://127.0.0.1:5199',
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    launchOptions: chromium ? { executablePath: chromium, args: ['--no-sandbox'] } : {},
  },
  webServer: {
    command: 'npx vite --config packages/templates/vite.config.ts --port 5199 --strictPort',
    url: 'http://127.0.0.1:5199/packages/templates/preview/index.html',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
