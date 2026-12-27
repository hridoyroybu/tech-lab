// What all three kinds of browser tests have in common.
import { devices, type PlaywrightTestConfig } from '@playwright/test';

export const CI = !!process.env['CI'];

// Watch mode (--headed): one test after another, slow enough to follow. The page
// shows which test is running and where it clicks (see e2e/support/watch.ts).
// Faster or slower: set PW_SLOWMO to a number of milliseconds.
const watching = process.argv.includes('--headed');
if (watching) {
  process.env['PW_WATCH'] = '1'; // the test processes read it too
  process.env['PW_SLOWMO'] ??= '500';
}

/** @param kind also the folder of the tests: e2e/<kind> */
export function sharedConfig(kind: 'ui' | 'online' | 'real'): PlaywrightTestConfig {
  return {
    testDir: `./e2e/${kind}`,
    outputDir: `./test-results/${kind}`,
    fullyParallel: true,
    forbidOnly: CI,
    retries: CI ? 1 : 0,
    timeout: process.env['PW_WATCH'] ? 180_000 : 30_000,
    ...(watching && { workers: 1 }),
    reporter: [['list'], ['html', { outputFolder: `playwright-report/${kind}`, open: 'never' }]],
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: { slowMo: Number(process.env['PW_SLOWMO'] ?? 0) },
      trace: 'retain-on-failure',
      screenshot: 'only-on-failure',
    },
  };
}

/** Starts the app for the tests on its own port, with template settings: never your own server or config. */
export function testServer(configuration: 'ui-test' | 'online-test', port: number, path = '/'): PlaywrightTestConfig {
  const url = `http://localhost:${port}${path}`;
  return {
    use: { baseURL: url },
    webServer: { command: `npx ng serve --configuration ${configuration} --port ${port}`, url, reuseExistingServer: !CI, timeout: 240_000 },
  };
}
