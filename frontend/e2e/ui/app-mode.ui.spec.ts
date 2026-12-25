// The one switch (hasBackend) seen from the browser.
//   Local mode (default, `ng serve`):           the Real/Simulated toggle works.
//   Online mode (`ng serve --configuration pages`, run with PW_APP_MODE=pages):
//     only browser-only labs, toggle locked, backend labs go to /local-only.
// Create the online config first: node scripts/write-pages-env.mjs
import { expect, test } from '@playwright/test';
import { fakeLogin } from './support/mock-inventory';

const ONLINE = process.env['PW_APP_MODE'] === 'pages';
const navLinks = (page: import('@playwright/test').Page) => page.locator('.nav-groups a.nav-link');

test.beforeEach(async ({ page }) => {
  await fakeLogin(page);
});

test.describe('local mode (with backend)', () => {
  test.skip(ONLINE, 'runs against the local build');

  test('the toggle switches between all, real and simulated labs', async ({ page }) => {
    await page.goto('/');
    await expect(navLinks(page)).toHaveCount(42);
    await page.getByRole('button', { name: /Real/ }).click();
    await expect(navLinks(page)).toHaveCount(23);
    await page.getByRole('button', { name: /Simulated/ }).click();
    await expect(navLinks(page)).toHaveCount(19);
    await expect(page.getByText('Online version: browser-only pages.')).toHaveCount(0);
  });
});

test.describe('online mode (no backend)', () => {
  test.skip(!ONLINE, 'runs against the pages build (PW_APP_MODE=pages)');

  test('the toggle is locked and only browser-only labs are listed', async ({ page }) => {
    await page.goto('/');
    await expect(navLinks(page)).toHaveCount(19);
    for (const name of ['All', /Real/, /Simulated/]) {
      await expect(page.getByRole('button', { name })).toBeDisabled();
    }
    await expect(page.getByText('Online version: browser-only pages.')).toBeVisible();
    await expect(page.locator('.nav-groups')).not.toContainText('DataFlowHub');
    await expect(page.locator('.nav-groups')).toContainText('JWT Inspector');
  });

  test('a lab that needs the backend opens the local-only page', async ({ page }) => {
    await page.goto('/dataflow-hub/jobs');
    await expect(page).toHaveURL(/\/local-only\?page=%2Fdataflow-hub$/);
    await expect(page.getByRole('heading', { name: 'This lab needs the backend' })).toBeVisible();
    await expect(page.getByText('DataFlowHub')).toBeVisible();
  });

  test('a browser-only lab opens normally', async ({ page }) => {
    await page.goto('/hashing');
    await expect(page).toHaveURL(/\/hashing$/);
  });

  test('search only finds browser-only labs', async ({ page }) => {
    await page.goto('/');
    const search = page.getByPlaceholder(/Search features/);
    await search.fill('dataflow');
    await expect(page.getByText('DataFlowHub')).toHaveCount(0);
    await search.fill('hashing');
    await expect(page.locator('body')).toContainText('Hashing');
  });
});
