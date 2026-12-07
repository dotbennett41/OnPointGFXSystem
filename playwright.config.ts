import { defineConfig } from '@playwright/test';

// Browser tests, run in CI and locally with:
//   npx playwright test
// Locally, point at an installed Chromium with PW_CHROMIUM=/path/to/chromium.
//
// Two projects:
//   templates  every template edge case drawn in a real browser (packages/templates/e2e)
//   smoke      every template drawn from the real snapshot in ./data (after a weekly pull)
//   site       the built control and output pages talking through the real bridge (apps/e2e)
const chromium = process.env['PW_CHROMIUM'];
const launchOptions = chromium ? { executablePath: chromium, args: ['--no-sandbox'] } : {};

export default defineConfig({
  outputDir: 'test-results',
  // Approved images live next to the tests. Only the Approve screenshots workflow writes them.
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  reporter: [['list']],
  globalSetup: './playwright.setup.ts',
  projects: [
    {
      name: 'templates',
      testDir: 'packages/templates/e2e',
      testMatch: 'templates.spec.ts',
      // Pinned so fonts and anti-aliasing match from run to run.
      use: {
        baseURL: 'http://127.0.0.1:5199',
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
        launchOptions,
      },
    },
    {
      // Every template drawn from the real snapshot in ./data. Run after a weekly pull.
      name: 'smoke',
      testDir: 'packages/templates/e2e',
      testMatch: 'smoke.spec.ts',
      use: {
        baseURL: 'http://127.0.0.1:5199',
        viewport: { width: 1920, height: 1080 },
        deviceScaleFactor: 1,
        launchOptions,
      },
    },
    {
      name: 'site',
      testDir: 'apps/e2e',
      testMatch: '*.spec.ts',
      // Full Chromium (new headless mode) rather than the headless shell: with a stored folder handle
      // the shell's process died on the GitHub runner (the publish test). The sandbox is off because
      // the browser only opens our own pages on localhost.
      use: {
        viewport: { width: 1280, height: 900 },
        channel: chromium ? undefined : 'chromium',
        launchOptions: { ...launchOptions, chromiumSandbox: false },
      },
    },
  ],
  webServer: {
    command: 'npx vite --config packages/templates/vite.config.ts --port 5199 --strictPort',
    url: 'http://127.0.0.1:5199/packages/templates/preview/index.html',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
