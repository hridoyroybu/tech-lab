import { expect, test } from '../support/test';

test.describe('Browser labs: they work without any backend', () => {
  test('Hashing: the hash follows the text, and one letter changes everything', async ({ app, page }) => {
    await app.open('/hashing');

    await page.getByRole('textbox', { name: 'Text to hash' }).fill('abc');
    await expect(page.getByText('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')).toBeVisible();

    await page.getByRole('textbox', { name: 'Text to hash' }).fill('abd');
    await expect(page.getByText('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')).toHaveCount(0);
  });

  test('Browser Storage: a saved value is still there after a refresh, until it is deleted', async ({ app, page }) => {
    const entry = page.locator('.entry-row', { hasText: 'colour' });
    await app.open('/storage');
    await page.getByRole('button', { name: /sessionStorage/ }).click();
    await page.getByPlaceholder('key').fill('colour');
    await page.getByPlaceholder('value').fill('blue');
    await page.getByRole('button', { name: 'Set', exact: true }).click();
    await expect(entry).toContainText('blue');

    await page.reload();
    await page.getByRole('button', { name: /sessionStorage/ }).click();
    await expect(entry).toContainText('blue');

    await entry.getByTitle('Delete').click();
    await expect(entry).toHaveCount(0);
  });

  test('Web Workers: the worker finishes its calculation', async ({ app, page }) => {
    await app.open('/web-workers');

    await page.getByRole('button', { name: '1,000,000', exact: true }).click();
    await page.getByRole('button', { name: /Run in Web Worker/ }).click();

    await expect(page.locator('.duration-worker')).toHaveText(/\d+ ms/, { timeout: 20_000 });
  });

  test('Event Loop: stepping to the end shows the output in the right order', async ({ app, page }) => {
    await app.open('/event-loop');
    const next = page.getByRole('button', { name: 'Next ▶' });

    while (await next.isEnabled()) await next.click();

    const lines = await page.locator('.console-body').innerText();
    expect(lines).toMatch(/start[\s\S]*end[\s\S]*timeout/i);
  });

  test('Debounce: many letters, one debounced call', async ({ app, page }) => {
    await app.open('/debounce');

    await page.getByRole('textbox', { name: /Demo input/ }).pressSequentially('hello', { delay: 60 });

    await expect(app.main).toContainText(/Debounced[\s\S]*hello/);
  });

  test('JWT Inspector: shows what is inside a token', async ({ app, page }) => {
    await app.open('/jwt');

    await page.getByRole('button', { name: 'Load my session token' }).click();
    await expect(app.main).toContainText('ui-test@example.invalid');

    await app.main.getByRole('textbox').fill('hello');
    await expect(app.main).toContainText('exactly 3 parts');
  });

  test('Normalization: from one big table to 3NF', async ({ app, page }) => {
    await app.open('/normalization');

    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next →' }).click();

    await expect(page.getByRole('heading', { name: /^3NF/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next →' })).toBeDisabled();
  });
});
