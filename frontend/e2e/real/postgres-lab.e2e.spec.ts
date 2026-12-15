// END-TO-END — real user journeys through browser → Angular → backend → PostgreSQL.
// Runs with your saved login (see auth.setup.ts) against the TEST database.
// Each journey starts from fresh sample data, loaded through the UI.
import { expect, test, type Page } from '@playwright/test';

const notice = (page: Page) => page.getByTestId('lab-notice');

/** Opens the lab and loads the sample data with the toolbar button. */
async function freshSampleData(page: Page): Promise<void> {
  await page.goto('/postgres-lab');
  await expect(page.getByRole('button', { name: 'Load sample data' })).toBeEnabled();
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(notice(page)).toHaveText(/Sample data loaded\./);
}

async function openTab(page: Page, name: 'Dashboard' | 'Admin' | 'Orders' | 'How it works'): Promise<void> {
  await page.getByRole('tab', { name: name === 'Orders' ? /^Orders/ : name }).click();
}

async function expectAllChecksOk(page: Page): Promise<void> {
  await openTab(page, 'Orders');
  const checks = page.getByTestId('consistency-check');
  await expect(checks).toHaveCount(3);
  for (const check of await checks.all()) await expect(check).not.toHaveClass(/check-bad/);
}

test.beforeEach(async ({ page }) => {
  await freshSampleData(page);
});

test('dashboard shows live numbers from PostgreSQL', async ({ page }) => {
  await openTab(page, 'Dashboard');
  const kpis = page.getByTestId('kpis');
  await expect(kpis).toContainText('Open orders');
  await expect(kpis).toContainText('$20.3K');        // 4 sample orders
  await expect(kpis).toContainText('$24.1K');        // stock value
  await expect(kpis).toContainText("1 order(s) can't be filled");
  await expectAllChecksOk(page);
});

test('admin: create, edit and delete a storage; duplicates and bad codes are refused', async ({ page }) => {
  await openTab(page, 'Admin');

  await page.getByLabel('Code').fill('wh-e2e');
  await page.getByLabel('Name', { exact: true }).fill('E2E Storage');
  await page.getByLabel('Region / city').fill('Test City');
  await page.getByLabel('Capacity (units)').fill('100');
  await page.getByLabel('Pick priority').fill('9');
  await page.getByRole('button', { name: 'Add storage' }).click();
  await expect(notice(page)).toHaveText(/Storage WH-E2E created\./);
  await expect(page.getByTestId('storage-WH-E2E')).toContainText('0 / 100');

  // Same code again → unique violation from PostgreSQL, shown to the user.
  await page.getByLabel('Code').fill('WH-E2E');
  await page.getByLabel('Name', { exact: true }).fill('Again');
  await page.getByLabel('Region / city').fill('Test City');
  await page.getByRole('button', { name: 'Add storage' }).click();
  await expect(notice(page)).toHaveText(/Already exists/);
  await expect(notice(page)).toHaveClass(/notice-error/);

  // Invalid code → the server's validation message.
  await page.getByLabel('Code').fill('x');
  await page.getByRole('button', { name: 'Add storage' }).click();
  await expect(notice(page)).toHaveText(/Storage code must be 2-24 characters/);

  // Edit, then delete.
  await page.getByTestId('storage-WH-E2E').getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Capacity (units)').fill('250');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(notice(page)).toHaveText(/Storage WH-E2E updated\./);
  await expect(page.getByTestId('storage-WH-E2E')).toContainText('0 / 250');

  page.once('dialog', d => d.accept());
  await page.getByTestId('storage-WH-E2E').getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toHaveText(/Storage WH-E2E deleted\./);
  await expect(page.getByTestId('storage-WH-E2E')).toHaveCount(0);
});

test('new product → receive stock → new customer → order → allocate → ship', async ({ page }) => {
  await openTab(page, 'Admin');

  // Product
  await page.getByRole('button', { name: /^Products/ }).click();
  await page.getByLabel('SKU').fill('SKU-E2E-CAM');
  await page.getByLabel('Name', { exact: true }).fill('E2E webcam');
  await page.getByLabel('Category').fill('accessories');
  await page.getByLabel('Unit price ($)').fill('50');
  await page.getByLabel('Reorder point').fill('1');
  await page.getByRole('button', { name: 'Add product' }).click();
  await expect(notice(page)).toHaveText(/Product SKU-E2E-CAM created\./);

  // Stock: receive 5 into WH-SYL
  await page.getByRole('button', { name: /^Stock/ }).click();
  await page.getByLabel('Storage').selectOption('WH-SYL');
  await page.getByLabel('Product').selectOption('SKU-E2E-CAM');
  await page.getByLabel('Receive (+)').check();
  await page.getByLabel('Quantity').fill('5');
  await page.getByLabel('Note (optional)').fill('E2E PO-1');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(notice(page)).toHaveText(/SKU-E2E-CAM at WH-SYL: 0 -> 5 on hand\./);
  await expect(page.getByTestId('stock-WH-SYL-SKU-E2E-CAM')).toContainText('5');

  // Customer
  await page.getByRole('button', { name: /^Customers/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('E2E Buyer');
  await page.getByLabel('Email').fill('buyer@e2e.example');
  await page.getByLabel('Segment').selectOption('business');
  await page.getByLabel('City').fill('Dhaka');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await expect(notice(page)).toHaveText(/Customer C-103 created\./);

  // Order for 3 webcams
  await openTab(page, 'Orders');
  await page.getByLabel('Customer').selectOption('C-103');
  await page.getByLabel('Product, line 1').selectOption('SKU-E2E-CAM');
  await page.getByLabel('Quantity, line 1').fill('3');
  await expect(page.getByText('Total $150.00')).toBeVisible();
  await page.getByRole('button', { name: 'Create order' }).click();
  await expect(notice(page)).toHaveText(/Order ORD-9005 created with 1 line\(s\)\./);

  const order = page.getByTestId('order-ORD-9005');
  await expect(order.locator('.badge').first()).toHaveText('pending');

  // Allocate → reserved in PostgreSQL
  await order.getByRole('button', { name: 'Allocate' }).click();
  await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9005 -> allocated/);
  await expect(order.locator('.badge').first()).toHaveText('allocated');

  // Ship → stock leaves the storage
  await order.getByRole('button', { name: 'Ship' }).click();
  await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9005 -> shipped/);
  await expect(order.locator('.badge').first()).toHaveText('shipped');

  await openTab(page, 'Admin');
  await page.getByRole('button', { name: /^Stock/ }).click();
  // 5 received − 3 shipped = 2 on hand, 0 reserved, 2 available
  await expect(page.getByTestId('stock-WH-SYL-SKU-E2E-CAM')).toContainText(/2\s*0\s*2/);
  await expectAllChecksOk(page);
});

test('short stock: allocation backorders the order and holds nothing', async ({ page }) => {
  await openTab(page, 'Orders');
  const order = page.getByTestId('order-ORD-9004'); // needs 4 kits, only 3 exist
  await order.getByRole('button', { name: 'Allocate' }).click();
  await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9004 -> backordered/);
  await expect(page.locator('.log-item').filter({ hasText: 'ROLLBACK TO SAVEPOINT' })).toBeVisible();
  await expect(order.locator('.badge').first()).toHaveText('backordered');
  await expect(page.getByRole('heading', { name: /Held stock/ })).toContainText('0');
  await expectAllChecksOk(page);
});

test('release and cancel give reserved stock back', async ({ page }) => {
  await openTab(page, 'Orders');
  const order = page.getByTestId('order-ORD-9001');
  await order.getByRole('button', { name: 'Allocate' }).click();
  await expect(page.getByRole('heading', { name: /Held stock/ })).toContainText('3');

  await order.getByRole('button', { name: 'Release' }).click();
  await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9001 -> pending/);
  await expect(page.getByRole('heading', { name: /Held stock/ })).toContainText('0');

  await order.getByRole('button', { name: 'Allocate' }).click();
  page.once('dialog', d => d.accept());
  await order.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9001 -> cancelled/);
  await expect(page.getByRole('heading', { name: /Held stock/ })).toContainText('0');
  await expectAllChecksOk(page);
});

test('rules the database enforces are explained to the user', async ({ page }) => {
  await openTab(page, 'Admin');
  // A product that is on orders cannot be deleted.
  await page.getByRole('button', { name: /^Products/ }).click();
  page.once('dialog', d => d.accept());
  await page.getByTestId('product-SKU-LAP-14').getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toHaveText(/SKU-LAP-14 appears on orders, so it cannot be deleted\./);

  // More than on hand cannot be removed.
  await page.getByRole('button', { name: /^Stock/ }).click();
  await page.getByTestId('stock-WH-SYL-SKU-LAP-14').click();
  await page.getByLabel('Remove (-)').check();
  await page.getByLabel('Quantity').fill('5');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(notice(page)).toHaveText(/Only 1 unit\(s\) of SKU-LAP-14 at WH-SYL; cannot remove 5\./);

  // A storage cannot go over capacity.
  await page.getByLabel('Receive (+)').check();
  await page.getByLabel('Quantity').fill('5000');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(notice(page)).toHaveText(/capacity is 900/);
});

test('clear all → empty lab; data survives a page reload because it is in PostgreSQL', async ({ page }) => {
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Clear all data' }).click();
  await expect(notice(page)).toHaveText(/All data cleared\./);
  await openTab(page, 'Admin');
  await expect(page.getByText('No storages yet. Add your first one on the left.')).toBeVisible();

  await page.reload();
  await openTab(page, 'Orders');
  await expect(page.getByText('You need at least one customer and one product. Add them in Admin.')).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Orders/ })).toContainText('0');
});
