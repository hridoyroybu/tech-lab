// Playwright — END-TO-END tests for the PostgreSQL Lab: real browser → Angular
// → backend → PostgreSQL, with your REAL login (Cognito / "Login with Google").
// Local only: it needs a person to log in once.
//
//   npm run e2e                 login check (opens Chrome if needed) + journeys
//   npm run e2e:login           only (re)do the login
//
// What it starts:
//   - backend on :3000 via `npm run e2e:server` → lab data in the TEST database
//     (techlab_test). If something already listens on :3000 (e.g. the dev Docker
//     backend, which uses your dev data) the run stops instead of reusing it:
//     docker compose stop backend
//   - Angular dev server on :4200 (an already running `ng serve` is reused; it
//     talks to :3000, which is then the test backend).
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
  // One shared test database: run journeys one after another.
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
      command: 'npm --prefix ../backend run e2e:server',
      url: 'http://localhost:3000/health',
      // Never reuse: a backend already on :3000 may be using your dev database.
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: 'npx ng serve --port 4200',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      timeout: 240_000,
    },
  ],
});
