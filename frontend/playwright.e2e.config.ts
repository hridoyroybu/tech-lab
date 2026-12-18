// Playwright: END-TO-END tests of the Inventory Hub: real browser → Angular →
// gateway → load balancer → inventory-hub → databases, with your REAL login.
// Local only: it needs a person to log in once.
//
//   docker compose --profile inventory up -d     start the system first
//   npm run e2e                 login check (opens Chrome if needed) + journeys
//   npm run e2e:login           only (re)do the login
//
// The tests use the running system. They remove the order they create; its
// stock changes stay in the history, like for any real order.
//
// Your session is saved in e2e/.auth/user.json (git-ignored, contains tokens).
import { defineConfig } from '@playwright/test';

// Watch mode: with --headed, slow every action down so you can follow the clicks
// (set PW_SLOWMO=0 to turn that off, or another number of milliseconds).
if (process.argv.includes('--headed') && process.env['PW_SLOWMO'] === undefined) process.env['PW_SLOWMO'] = '600';
const slowMo = Number(process.env['PW_SLOWMO'] ?? 0);

export const AUTH_FILE = 'e2e/.auth/user.json';

export default defineConfig({
  testDir: './e2e/real',
  outputDir: './test-results/e2e',
  // All journeys share the running system: one after another.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report/e2e', open: 'never' }],
    ['json', { outputFile: 'test-results/e2e/results.json' }],
  ],
  use: {
    baseURL: 'http://localhost:4200',
    launchOptions: { slowMo },
    // Traces record network headers (your token). Keep them only for failures,
    // and only on this machine: test-results/ and playwright-report/ are git-ignored.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'login',
      testMatch: /auth\.setup\.ts/,
      timeout: 6 * 60_000,
      // Sign-in itself happens in a normal Chrome window that Playwright does not
      // control (Google blocks automated browsers) — see e2e/real/auth.setup.ts.
    },
    {
      name: 'journeys',
      testMatch: /\.e2e\.spec\.ts/,
      dependencies: ['login'],
      use: { storageState: AUTH_FILE },
    },
  ],
  webServer: [
    {
      command: 'npx ng serve --port 4200',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      timeout: 240_000,
    },
  ],
});
