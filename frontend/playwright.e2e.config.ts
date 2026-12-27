// END-TO-END tests: real browser → Angular → gateway → services → databases,
// with your REAL login. Only on your machine: somebody has to log in once.
//
//   docker compose up -d              the system must run (a service that is off: its tests are skipped)
//   npm run test:e2e                  checks the login (opens Chrome if needed), then runs the journeys
//   npm run test:e2e:login            only (re)do the login
//   npm run test:e2e:watch            in a browser window you can follow
//
// Your session is saved in e2e/.auth/user.json. That file, the reports and the
// traces can contain your token: all of them are git-ignored and stay here.
import { defineConfig } from '@playwright/test';
import { sharedConfig } from './playwright.shared';

export const AUTH_FILE = 'e2e/.auth/user.json';

export default defineConfig(sharedConfig('real'), {
  // All journeys share the running system: one after another, and no second try.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  use: { baseURL: 'http://localhost:4200' },
  projects: [
    { name: 'login', testMatch: /auth\.setup\.ts/, timeout: 6 * 60_000 },
    { name: 'journeys', testMatch: /\.e2e\.spec\.ts/, dependencies: ['login'], use: { storageState: AUTH_FILE } },
  ],
  // Your own app with your own settings; an `npm start` that already runs is used.
  webServer: { command: 'npx ng serve --port 4200', url: 'http://localhost:4200', reuseExistingServer: true, timeout: 240_000 },
});
