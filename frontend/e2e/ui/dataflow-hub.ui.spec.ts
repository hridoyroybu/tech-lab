// UI tests of the DataFlow Hub pages with a fake backend (no Docker, no login).
// Run: npm run test:ui -- dataflow-hub
import { expect, test, type Page, type Route } from '@playwright/test';
import { fakeLogin } from './support/mock-inventory';

const API = 'http://localhost:3000/prod';

function job(n: number, status: string, extra: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    file_name: `file-${n}.csv`,
    processing_type: 'validation',
    status,
    progress: status === 'completed' ? 100 : 40,
    total_rows: status === 'completed' ? 10 : null,
    valid_rows: status === 'completed' ? 7 : null,
    invalid_rows: status === 'completed' ? 3 : null,
    error_message: null,
    created_at: new Date(Date.UTC(2026, 11, 18, 10, 0, n)).toISOString(),
    ...extra,
  };
}

/** 23 jobs: the newest is still processing, one failed, the rest completed. */
const ALL_JOBS = Array.from({ length: 23 }, (_, i) => {
  const n = 23 - i;
  if (n === 23) return job(n, 'processing');
  if (n === 22) return job(n, 'failed', { error_message: 'Column "email" appears twice in the header' });
  return job(n, 'completed');
});

interface Fake {
  workerUp: boolean;
  jobRequests: URL[];
}

async function fakeBackend(page: Page, workerUp = true): Promise<Fake> {
  const fake: Fake = { workerUp, jobRequests: [] };
  await fakeLogin(page);
  await page.route(/^http:\/\/localhost:3000\//, r => r.fulfill({ status: 200, json: {} }));
  await page.route(`${API}/health`, r => r.fulfill({
    json: {
      status: fake.workerUp ? 'ok' : 'degraded',
      service: 'dataflow-hub',
      uptime: 1,
      timestamp: new Date().toISOString(),
      checks: {
        postgres: { ok: true, message: 'connected' },
        schema: { ok: true, message: 'migrated' },
        redis: { ok: true, message: 'connected' },
        worker: fake.workerUp
          ? { ok: true, message: '1 listening · 1 running, 0 waiting' }
          : { ok: false, message: 'not running, so uploads wait in the queue · 0 running, 1 waiting' },
      },
    },
  }));
  await page.route(new RegExp(`^${API}/jobs\\?`), (route: Route) => {
    const url = new URL(route.request().url());
    fake.jobRequests.push(url);
    const limit = Number(url.searchParams.get('limit'));
    const offset = Number(url.searchParams.get('offset'));
    return route.fulfill({
      json: {
        data: ALL_JOBS.slice(offset, offset + limit),
        pagination: { page: offset / limit + 1, limit, total: ALL_JOBS.length, totalPages: Math.ceil(ALL_JOBS.length / limit) },
      },
    });
  });
  return fake;
}

test('the page explains itself and has one upload form', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/dataflow-hub');
  await expect(page.getByText('Think of a dry cleaner', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Workbench' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Upload', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start async job' })).toBeVisible();
});

test('workbench shows real row counts, the total, and why a job failed', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/dataflow-hub');
  const stats = page.locator('.stat-grid');
  await expect(stats.getByText('23')).toBeVisible(); // all jobs, not just the 8 shown
  await expect(page.getByText('7 valid / 3 invalid').first()).toBeVisible();
  await expect(page.getByText('Column "email" appears twice in the header')).toBeVisible();
  await expect(page.getByText('Active, done and failed count the 8 newest jobs.')).toBeVisible();
});

test('workbench says when the worker is off', async ({ page }) => {
  await fakeBackend(page, false);
  await page.goto('/dataflow-hub');
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
  await expect(page.getByText('docker compose start dataflow-hub-worker')).toBeVisible();
});

test('workbench refreshes by itself while a job is running', async ({ page }) => {
  const fake = await fakeBackend(page);
  await page.goto('/dataflow-hub');
  await expect.poll(() => fake.jobRequests.length, { timeout: 8000 }).toBeGreaterThan(1);
});

test('jobs page pages through every job', async ({ page }) => {
  const fake = await fakeBackend(page);
  await page.goto('/dataflow-hub/jobs');
  await expect(page.getByText('Page 1 of 3 · 23 jobs')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'file-23.csv' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '7 valid / 3 invalid' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 3 · 23 jobs')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'file-13.csv' })).toBeVisible();
  expect(fake.jobRequests.at(-1)!.searchParams.get('offset')).toBe('10');

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('cell', { name: 'file-1.csv' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByText('Page 2 of 3 · 23 jobs')).toBeVisible();
});
