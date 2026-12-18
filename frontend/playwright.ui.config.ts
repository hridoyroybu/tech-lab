// Playwright: UI tests of the Inventory Hub and the Architecture pages with a FAKE backend.
// Only the Angular dev server runs; every backend call is answered by the
// test (e2e/ui/support/mock-inventory.ts), so these are fast, deterministic and need
// no login, database or backend. Safe for CI.
//
//   npm run test:ui          headless
//   npm run test:ui -- --ui  Playwright UI mode for debugging
import { defineConfig, devices } from '@playwright/test';

// Watch mode: with --headed, slow every action down so you can follow the clicks
// (set PW_SLOWMO=0 to turn that off, or another number of milliseconds).
if (process.argv.includes('--headed') && process.env['PW_SLOWMO'] === undefined) process.env['PW_SLOWMO'] = '600';
const slowMo = Number(process.env['PW_SLOWMO'] ?? 0);

const CI = !!process.env['CI'];

export default defineConfig({
  testDir: './e2e/ui',
  outputDir: './test-results/ui',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 30_000,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report/ui', open: 'never' }],
    ['json', { outputFile: 'test-results/ui/results.json' }],
  ],
  use: {
    // PW_BASE_URL: test another running copy of the app, for example on port 4300.
    baseURL: process.env['PW_BASE_URL'] ?? 'http://localhost:4200',
    launchOptions: { slowMo },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx ng serve --port 4200',
    url: 'http://localhost:4200',
    // Locally an already running `ng serve` is fine: all API calls are mocked anyway.
    reuseExistingServer: !CI,
    timeout: 240_000,
  },
});
