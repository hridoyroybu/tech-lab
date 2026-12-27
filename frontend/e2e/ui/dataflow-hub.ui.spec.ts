import type { Request } from '@playwright/test';
import { expect, test, type App } from '../support/test';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function job(n: number, status: string, extra: object = {}) {
  const done = status === 'completed';
  return {
    id: id(n), file_name: `file-${n}.csv`, processing_type: 'validation', status, progress: done ? 100 : 40,
    total_rows: done ? 10 : null, valid_rows: done ? 7 : null, invalid_rows: done ? 3 : null, error_message: null,
    created_at: new Date(Date.UTC(2026, 11, 18, 10, 0, n)).toISOString(), ...extra,
  };
}

/** 23 jobs: the newest is still processing, one failed, the rest completed. */
const JOBS = Array.from({ length: 23 }, (_, i) => 23 - i).map(n => {
  if (n === 23) return job(n, 'processing');
  if (n === 22) return job(n, 'failed', { error_message: 'Column "email" appears twice in the header' });
  return job(n, 'completed');
});

const query = (request: Request) => new URL(request.url()).searchParams;

/** Returns the list requests the page sends. */
async function fakeHub(app: App, workerUp = true): Promise<Request[]> {
  await app.answer('/prod/health', {
    status: workerUp ? 'ok' : 'degraded', service: 'dataflow-hub', uptime: 1, timestamp: new Date().toISOString(),
    checks: {
      postgres: { ok: true, message: 'connected' },
      redis: { ok: true, message: 'connected' },
      worker: workerUp ? { ok: true, message: '1 listening' } : { ok: false, message: 'not running, so uploads wait in the queue' },
    },
  });
  return app.answer('/prod/jobs', request => {
    const [limit, offset] = ['limit', 'offset'].map(name => Number(query(request).get(name)));
    const pagination = { page: offset / limit + 1, limit, total: JOBS.length, totalPages: Math.ceil(JOBS.length / limit) };
    return { json: { data: JOBS.slice(offset, offset + limit), pagination } };
  });
}

test.describe('DataFlow Hub: workbench', () => {
  test('shows real row counts, the total, and why a job failed', async ({ app, page }) => {
    await fakeHub(app);
    await app.open('/dataflow-hub');

    await expect(page.locator('.stat-grid').getByText('23')).toBeVisible(); // all jobs, not just the 8 shown
    await expect(page.getByText('7 valid / 3 invalid').first()).toBeVisible();
    await expect(page.getByText('Column "email" appears twice in the header')).toBeVisible();
  });

  test('uploads the chosen file with the chosen check', async ({ app, page }) => {
    await fakeHub(app);
    const uploads = await app.answer('POST /prod/jobs/upload', { jobId: id(24), status: 'queued' });
    await app.open('/dataflow-hub');

    await expect(page.getByRole('button', { name: 'Start async job' })).toBeDisabled();
    await page.locator('input[type=file]').setInputFiles({ name: 'customers.csv', mimeType: 'text/csv', buffer: Buffer.from('id\n1') });
    await app.main.getByRole('combobox').selectOption('dedup');
    await page.getByRole('button', { name: 'Start async job' }).click();

    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].headers()['idempotency-key']).toBeTruthy();
    for (const sent of ['customers.csv', 'dedup']) expect(uploads[0].postData()).toContain(sent);
  });

  test('says so when the worker is off, and how to start it', async ({ app, page }) => {
    await fakeHub(app, false);
    await app.open('/dataflow-hub');

    await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
    await expect(page.getByText('docker compose start dataflow-hub-worker')).toBeVisible();
  });

  test('refreshes by itself while a job is running', async ({ app }) => {
    const lists = await fakeHub(app);
    await app.open('/dataflow-hub');

    await expect.poll(() => lists.length, { timeout: 8000 }).toBeGreaterThan(1);
  });
});

test.describe('DataFlow Hub: jobs', () => {
  test('pages through every job', async ({ app, page }) => {
    const lists = await fakeHub(app);
    await app.open('/dataflow-hub/jobs');
    await expect(page.getByText('Page 1 of 3 · 23 jobs')).toBeVisible();

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('cell', { name: 'file-13.csv' })).toBeVisible();
    expect(query(lists.at(-1)!).get('offset')).toBe('10');

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('cell', { name: 'file-1.csv' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();

    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByText('Page 2 of 3 · 23 jobs')).toBeVisible();
  });

  test('a finished job shows its history, and its result can be downloaded', async ({ app, page }) => {
    await app.answer(`/prod/jobs/${id(5)}`, job(5, 'completed', {
      events: [{ id: 'e-1', event_type: 'completed', message: 'All rows checked', created_at: '2026-12-18T10:00:00Z' }],
      processed_files: [{ id: 'f-1', file_type: 'clean', file_name: 'clean.csv', file_size: 2048, created_at: '2026-12-18T10:00:00Z' }],
    }));
    await app.answer(`/prod/jobs/${id(5)}/download/clean`, () => ({ json: 'id\n1', headers: { 'content-disposition': 'attachment; filename="file-5-clean.csv"' } }));
    await app.open(`/dataflow-hub/jobs/${id(5)}`);

    await expect(page.getByText('All rows checked')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    expect((await download).suggestedFilename()).toBe('file-5-clean.csv');
  });
});
