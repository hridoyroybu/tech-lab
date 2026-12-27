// Every end-to-end test starts here:  import { expect, test } from '../support/real';
import { expect, test as base } from '@playwright/test';
import { showWhatHappens } from './watch';

export { expect };

const SERVICES = {
  '/prod/health': 'docker compose up -d',
  '/scale/health/ready': 'docker compose --profile scale up -d --build scale-lb scale-reconciler scale-events',
  '/inventory/me': 'docker compose --profile inventory up -d --build --wait inventory-hub inventory-worker inventory-lb',
};

/** Pages and calls that write to your AWS account. Blocked, so a test run can never cost money. */
const AWS = /\.amazonaws\.com|localhost:3000\/(api\/(s3|dynamodb|lambda)|graphql)(\/|\?|$)/;

interface Real {
  noAws: void;
  watch: void;
  /** Opens a page of a service. When that service is off, the test is skipped and says how to start it. */
  openService: (path: string, health: keyof typeof SERVICES) => Promise<void>;
}

export const test = base.extend<Real>({
  noAws: [async ({ context }, use) => {
    await context.route(AWS, route => route.abort());
    await use();
  }, { auto: true }],
  watch: [async ({ page }, use, info) => {
    if (process.env['PW_WATCH']) await showWhatHappens(page, info.titlePath.slice(1).join(' › '));
    await use();
  }, { auto: true }],
  openService: async ({ page }, use) => {
    await use(async (path, health) => {
      const answer = page.waitForResponse(r => new URL(r.url()).pathname === health && r.request().method() === 'GET', { timeout: 30_000 }).catch(() => null);
      await page.goto(path);
      const status = (await answer)?.status() ?? 0;
      expect(status, 'the backend refuses the saved login: npm run test:e2e:login').not.toBe(401);
      test.skip(status === 0 || status >= 500, `Not running. Start it with: ${SERVICES[health]}`);
    });
  },
});
