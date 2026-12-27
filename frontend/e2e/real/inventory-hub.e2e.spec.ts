import type { Page } from '@playwright/test';
import { expect, test } from '../support/real';

const notice = (page: Page) => page.getByTestId('notice');
const orders = (page: Page) => page.getByTestId('orders').locator('tbody tr.clickable');

/** Is this login an inventory admin? */
const isAdmin = async (page: Page) => (await page.getByTestId('who').textContent()) === 'Admin';

test.describe('Inventory Hub: with the real databases', () => {
  test('the dashboard shows live numbers', async ({ openService, page }) => {
    await openService('/inventory-hub', '/inventory/me');
    await expect(page.getByTestId('kpis')).toContainText('Fill rate');
    await expect(page.getByTestId('dashboard-error')).toHaveCount(0);
  });

  test('searching by region gives only orders of that region, and paging moves on', async ({ openService, page }) => {
    await openService('/inventory-hub/orders', '/inventory/me');
    await page.getByRole('search').locator('[name=regionId]').selectOption('CTG');
    await expect.poll(async () => (await orders(page).allTextContents()).every(t => t.trim().startsWith('CTG-ORD-'))).toBe(true);
    test.skip(await page.getByRole('button', { name: 'Next' }).isDisabled(), 'Load sample data first to test paging.');
    const first = await orders(page).first().textContent();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(orders(page).first()).not.toHaveText(first!);
  });

  test('monitoring shows one shard for a region and both for all regions', async ({ openService, page }) => {
    await openService('/inventory-hub/monitoring', '/inventory/me');
    for (const id of [0, 1]) await expect(page.getByTestId(`shard-${id}`).getByRole('row', { name: /Primary/ })).toContainText('up');
    await page.getByRole('button', { name: 'Send 6 sample requests' }).click();
    const trail = page.getByTestId('trail');
    const chattogram = trail.getByRole('row', { name: /regionId=CTG/ }).first();
    await expect(chattogram).toContainText('shard 1');
    await expect(chattogram).not.toContainText('shard 0');
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page.getByText('correct', { exact: true })).toHaveCount(4);
  });

  test('an order lives its whole life: create, allocate, release, cancel, delete', async ({ openService, page }) => {
    await openService('/inventory-hub/admin', '/inventory/me');
    test.skip(!await isAdmin(page), 'This login is not in INVENTORY_ADMIN_EMAILS.');
    await page.getByRole('tab', { name: 'Stock' }).click();
    const rows = await page.getByTestId('stock').locator('tbody tr').all();
    test.skip(rows.length < 2, 'Load sample data first.');
    let sku = '';
    for (const row of rows) {
      if (Number((await row.locator('td').last().textContent())!.replace(/,/g, '')) > 0) { sku = (await row.locator('strong').textContent())!; break; }
    }

    await page.getByRole('link', { name: 'Orders' }).click();
    await page.getByRole('button', { name: 'New order' }).click();
    const customer = await page.locator('#ih-customers option').first().getAttribute('value');
    await page.getByLabel('Customer').fill(customer!);
    await page.getByRole('combobox', { name: 'Product 1' }).fill(sku);
    await page.getByRole('button', { name: 'Create order' }).click();
    await expect(notice(page)).toHaveText(/was created/);
    const id = /[A-Z]{3}-ORD-\d+/.exec((await notice(page).textContent())!)![0];

    for (const [button, status] of [['allocate', 'allocated'], ['release', 'pending'], ['cancel', 'cancelled']]) {
      await page.getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByTestId(`order-${id}`)).toContainText(status);
    }
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'delete', exact: true }).click();
    await expect(notice(page)).toHaveText(new RegExp(`${id} was deleted`));
    await expect(page.getByTestId(`order-${id}`)).toHaveCount(0);
  });
});
