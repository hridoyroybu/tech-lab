// UI tests of the Inventory Hub in a real browser with a fake backend.
// They check what the user sees and what the page sends.
import { expect, test, type Page } from '@playwright/test';
import { openInventory } from './support/mock-inventory';

const notice = (page: Page) => page.getByTestId('notice');

test.describe('dashboard', () => {
  test('shows key numbers and warnings', async ({ page }) => {
    await openInventory(page);
    await expect(page.getByTestId('kpis')).toContainText('1,988');
    await expect(page.getByText('ELC-001 blocks 224 orders')).toBeVisible();
  });

  test('every column of the stock table has an explanation; Net is explained with an example', async ({ page }) => {
    await openInventory(page);
    const table = page.locator('table', { hasText: 'Open demand' });
    const withoutHelp = table.locator('thead th').filter({ hasNot: page.locator('app-ih-help') });
    await expect(withoutHelp).toHaveText(['Product']);
    const net = table.getByRole('columnheader', { name: /^Net/ }).getByRole('button');
    await net.hover();
    await expect(page.getByRole('tooltip')).toContainText('available − open demand');
    await page.mouse.move(0, 0);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await net.focus(); // also works with the keyboard
    await expect(page.getByRole('tooltip')).toBeVisible();
  });

  test('old numbers are marked as old', async ({ page }) => {
    await openInventory(page, '', { prepare: m => { m.data.dashboard.stale = true; } });
    await expect(page.getByTestId('stale')).toContainText('last known numbers');
  });

  test('an order in the list opens in the orders tab', async ({ page }) => {
    const m = await openInventory(page);
    const id = m.data.dashboard.atRiskOrders[0].orderId;
    await page.getByRole('link', { name: id }).click();
    await expect(page.getByRole('textbox', { name: 'Search' })).toHaveValue(id);
    expect(m.last('GET', '/orders')!.query.get('q')).toBe(id);
  });

  test('an error of the service is shown', async ({ page }) => {
    await openInventory(page, '', { prepare: m => m.failNext('GET /dashboard', 503, 'Shard 1 is not reachable') });
    await expect(page.getByTestId('dashboard-error')).toHaveText('Shard 1 is not reachable');
  });

  test('the old address leads to the new page', async ({ page }) => {
    await openInventory(page);
    await page.goto('/postgres-lab');
    await expect(page).toHaveURL(/\/inventory-hub$/);
  });
});

test.describe('orders', () => {
  test('filters and pages are sent to the service', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    await page.getByRole('search').locator('[name=status]').selectOption('backordered');
    await page.locator('[name=regionId]').selectOption('CTG');
    await page.getByRole('textbox', { name: 'Search' }).fill('roy');
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect.poll(() => m.last('GET', '/orders')!.query.toString()).toBe('q=roy&status=backordered&regionId=CTG');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Page 2')).toBeVisible();
    expect(m.last('GET', '/orders')!.query.get('cursor')).toBe(m.data.orders.nextCursor);
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByText('Page 1')).toBeVisible();
    expect(m.last('GET', '/orders')!.query.get('cursor')).toBeNull();
  });

  test('a slow old answer never replaces a newer list or a newer open order', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    const status = page.getByRole('search').locator('[name=status]');
    await expect(page.getByTestId('order-total')).toBeVisible();

    const all = m.data.orders;
    const releaseList = m.holdNext('GET /orders');
    await status.selectOption('shipped');
    await expect.poll(() => m.last('GET', '/orders')!.query.get('status')).toBe('shipped');
    m.data.orders = { ...all, total: 7 };
    await status.selectOption('pending');
    await expect(page.getByTestId('order-total')).toHaveText('7 found');
    m.data.orders = { ...all, total: 999 }; // what the slow first request would bring
    releaseList();
    await page.waitForTimeout(300);
    await expect(page.getByTestId('order-total')).toHaveText('7 found');

    const [first, second] = all.items.map((o: { orderId: string }) => o.orderId);
    const releaseOrder = m.holdNext(`GET /orders/${first}`);
    await page.getByRole('button', { name: first }).click();
    await page.getByRole('button', { name: second }).click();
    await expect(page.getByRole('button', { name: second })).toHaveAttribute('aria-expanded', 'true');
    releaseOrder();
    await page.waitForTimeout(300);
    await expect(page.getByRole('button', { name: second })).toHaveAttribute('aria-expanded', 'true');
  });

  test('text that was typed but not searched does not change the next page', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    await page.getByRole('search').locator('[name=status]').selectOption('pending');
    await page.getByRole('textbox', { name: 'Search' }).fill('not searched yet');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Page 2')).toBeVisible();
    const { query } = m.last('GET', '/orders')!;
    expect([query.get('q'), query.get('status'), query.get('cursor')]).toEqual([null, 'pending', m.data.orders.nextCursor]);
  });

  test('a missing shard is mentioned, the rest is still shown', async ({ page }) => {
    await openInventory(page, 'orders', { prepare: m => { m.data.orders.unavailableShards = [1]; } });
    await expect(page.getByTestId('partial')).toContainText('Shard 1 is not reachable');
    await expect(page.getByTestId('orders').locator('tbody tr')).toHaveCount(12);
  });

  test('creating an order sends the lines and a key that makes repeating safe', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    await page.getByRole('button', { name: 'New order' }).click();
    const { sku } = m.data.products.items[0];
    const customer = m.data.customers.items[0];
    await page.getByLabel('Customer').fill(customer.customerId);
    await expect(page.getByTestId('customer-name')).toHaveText(customer.name);
    await page.getByRole('combobox', { name: 'Product 1' }).fill(sku.toLowerCase());
    await page.getByLabel('Quantity').fill('3');
    m.failNext('POST /orders', 503, 'Try again');
    await page.getByRole('button', { name: 'Create order' }).click();
    await expect(notice(page)).toHaveText(/Try again/);
    await page.getByRole('button', { name: 'Create order' }).click();
    await expect(notice(page)).toHaveText(/DHK-ORD-9001 was created/);
    const [first, second] = m.calls('POST', '/orders');
    expect(second.body).toMatchObject({ regionId: 'DHK', customerId: customer.customerId, lines: [{ sku: sku.toLowerCase(), quantity: 3 }] });
    expect(first.headers['idempotency-key']).toBeTruthy();
    expect(second.headers['idempotency-key']).toBe(first.headers['idempotency-key']);
  });

  test('allocate shows each step, and reads right after a change ask for fresh data', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    const id = m.data.pendingOrder.orderId;
    await expect(page.getByTestId('order-total')).toBeVisible();
    expect(m.last('GET', '/orders')!.headers['x-read-after-write']).toBeUndefined();
    await page.getByRole('button', { name: id }).click();
    await page.getByRole('button', { name: 'allocate' }).click();
    await expect(page.getByTestId('steps')).toContainText('allocate done in the home shard');
    await expect(page.getByTestId(`order-${id}`)).toContainText('allocated');
    await expect(page.getByRole('button', { name: 'ship', exact: true })).toBeVisible();
    await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
    await expect.poll(() => m.last('GET', '/orders')!.headers['x-read-after-write']).toBe('1');
  });

  test('an order served by two shards shows both', async ({ page }) => {
    const m = await openInventory(page, 'orders');
    await page.getByRole('button', { name: m.data.crossShardOrder.orderId }).click();
    const detail = page.getByTestId('order-detail');
    for (const s of m.data.crossShardOrder.shipments) await expect(detail).toContainText(s.storageId);
  });
});

test.describe('admin', () => {
  test('a new storage shows its future id and shard', async ({ page }) => {
    const m = await openInventory(page, 'admin');
    await page.locator('[name=regionId]').selectOption('CTG');
    await page.getByLabel('Code').fill('port');
    await expect(page.getByText('Its id becomes CTG-PORT, stored in shard 1.')).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Port Depot');
    await page.getByRole('button', { name: 'Add storage' }).click();
    await expect(notice(page)).toHaveText(/CTG-PORT was added/);
    expect(m.last('POST', '/storages')!.body).toEqual({ regionId: 'CTG', code: 'port', name: 'Port Depot', capacityUnits: 1000, pickPriority: 1 });
  });

  test('receiving stock shows before and after', async ({ page }) => {
    const m = await openInventory(page, 'admin');
    await page.getByRole('tab', { name: 'Stock' }).click();
    await page.getByLabel('Product (SKU)').fill('ELC-001');
    await page.getByLabel('Units', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(notice(page)).toHaveText(/ELC-001 at .+: 5 → 25 units/);
    expect(m.last('POST', '/stock/moves')!.body).toMatchObject({ sku: 'ELC-001', mode: 'receive', quantity: 20 });
  });

  test('editing sends the version, so two admins cannot overwrite each other', async ({ page }) => {
    const m = await openInventory(page, 'admin');
    await page.getByRole('tab', { name: 'Products' }).click();
    const p = m.data.products.items[0];
    await page.getByTestId('products').getByRole('row').nth(1).getByRole('button', { name: 'Edit' }).click();
    m.failNext(`PUT /products/${p.sku}`, 409, 'Someone else changed it');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(notice(page)).toHaveText(/Someone else changed it/);
    expect(m.last('PUT', `/products/${p.sku}`)!.body.version).toBe(p.version);
  });

  test('an archived product can be restored', async ({ page }) => {
    const m = await openInventory(page, 'admin');
    await page.getByRole('tab', { name: 'Products' }).click();
    await expect(page.getByRole('button', { name: 'Restore' })).toHaveCount(0);
    const p = { ...m.data.products.items[0], archived: true };
    m.data.products = { ...m.data.products, items: [p] };
    await page.getByRole('button', { name: 'Show archived' }).click();
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(notice(page)).toHaveText(new RegExp(`${p.sku} can be ordered again`));
    expect(m.calls('POST', `/products/${p.sku}/restore`)).toHaveLength(1);
  });

  test('loading a sample asks first, then shows progress and blocks other changes', async ({ page }) => {
    const m = await openInventory(page, 'admin');
    await page.getByRole('tab', { name: 'Sample data' }).click();
    page.once('dialog', d => d.dismiss());
    await page.getByRole('button', { name: /20,000/ }).click();
    expect(m.calls('POST', '/samples')).toHaveLength(0);
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: /20,000/ }).click();
    await expect(page.getByTestId('import-progress')).toContainText('Writing orders');
    await expect(page.getByRole('button', { name: /20,000/ })).toBeDisabled();
    m.data.latestImport.job.status = 'done';
    m.data.latestImport.job.message = 'Loaded 20,000 orders';
    await expect(notice(page)).toHaveText(/Loaded 20,000 orders/);
    await expect(page.getByTestId('import-progress')).toHaveCount(0);
  });

  test('people who are not admin can look but not change', async ({ page }) => {
    const m = await openInventory(page, 'admin', { admin: false });
    await expect(page.getByTestId('who')).toHaveText('View only');
    await expect(page.getByTestId('view-only')).toBeVisible();
    await expect(page.getByTestId('storages').locator('tbody tr')).toHaveCount(m.data.storages.items.length);
    await expect(page.getByRole('button', { name: /Add|Edit|Delete/ })).toHaveCount(0);
    await page.getByRole('link', { name: 'Orders' }).click();
    await page.getByRole('button', { name: m.data.pendingOrder.orderId }).click();
    await expect(page.getByTestId('order-detail')).toBeVisible();
    await expect(page.getByRole('button', { name: /New order|allocate|cancel/ })).toHaveCount(0);
  });
});

test.describe('shipments and monitoring', () => {
  test('a planned parcel can be marked as packed', async ({ page }) => {
    const m = await openInventory(page, 'shipments');
    const s = m.data.shipments.items.find((x: { status: string }) => x.status === 'created');
    await page.getByRole('row', { name: new RegExp(s.shipmentId) }).getByRole('button', { name: 'Mark packed' }).click();
    await expect(notice(page)).toHaveText(new RegExp(`${s.shipmentId} is packed`));
  });

  test('shows how the orders are divided and which databases answered', async ({ page }) => {
    await openInventory(page, 'monitoring');
    await expect(page.getByTestId('shard-0')).toContainText('62%');
    await expect(page.getByTestId('shard-1')).toContainText('38%');
    await expect(page.getByTestId('trail').getByText('shard 1 copy').first()).toBeVisible();
  });

  test('a shard that is down is shown as down', async ({ page }) => {
    await openInventory(page, 'monitoring', { prepare: m => { m.data.monitoring.shards[1].primary.up = false; } });
    await expect(page.getByTestId('shard-1').getByRole('row', { name: /Primary/ })).toContainText('down');
  });

  test('the sample button sends real requests for one region and for all', async ({ page }) => {
    const m = await openInventory(page, 'monitoring');
    await page.getByRole('button', { name: 'Send 6 sample requests' }).click();
    await expect.poll(() => m.calls('GET', '/dashboard').length).toBe(2);
    expect(m.calls('GET', '/orders').map(c => c.query.toString())).toEqual(['regionId=DHK', 'regionId=CTG', '', 'status=backordered']);
  });
});
