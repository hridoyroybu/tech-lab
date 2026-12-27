import { readFile } from 'node:fs/promises';
import { expect, test } from '../support/real';

const CSV = ['customer_id,email,amount', 'C-1,ada@example.com,10', 'C-2,not-an-email,20', 'C-3,bob@example.com,30'].join('\n');

test.describe('DataFlow Hub: a file from upload to result', () => {
  test('upload, wait for the worker, download the good rows, delete', async ({ openService, page }) => {
    await openService('/dataflow-hub', '/prod/health');
    await expect(page.locator('.check-list')).toBeVisible();
    test.skip(await page.locator('.worker-hint').isVisible(), 'The worker is off. Start it with: docker compose start dataflow-hub-worker');
    const name = `e2e-${Date.now()}.csv`;

    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await page.getByRole('button', { name: 'Start async job' }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.locator('.status-badge')).toHaveText('completed', { timeout: 60_000 });
    await expect(page.getByText('2 valid / 1 invalid')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.locator('.file-row', { hasText: 'clean' }).getByRole('button', { name: 'Download' }).click();
    const rows = await readFile(await (await download).path(), 'utf8');
    expect(rows).toContain('ada@example.com');
    expect(rows).not.toContain('not-an-email');

    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Delete job' }).click();
    await expect(page).toHaveURL(/\/dataflow-hub\/jobs$/);
    await expect(page.getByRole('cell', { name })).toHaveCount(0);
  });
});
