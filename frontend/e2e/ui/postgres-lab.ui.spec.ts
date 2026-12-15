// UI FUNCTIONAL — the PostgreSQL Lab page in a real browser with a mocked API.
// Checks what the user sees and what the page sends; no backend or login needed.
import { expect, test } from '@playwright/test';
import { emptySummary } from '../../src/features/postgres-lab/testing/fixtures';
import { MockLab, openLab } from './support/mock-lab';

const notice = (page: import('@playwright/test').Page) => page.getByTestId('lab-notice');

test.describe('page load', () => {
  test('opens on the dashboard with KPIs and insights from the API', async ({ page }) => {
    await openLab(page);
    await expect(page.getByRole('heading', { name: 'PostgreSQL Fulfillment Lab' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Dashboard' })).toHaveClass(/active/);
    const kpis = page.getByTestId('kpis');
    await expect(kpis).toContainText('Open orders');
    await expect(kpis).toContainText('$20.3K');
    await expect(page.getByText('1 order can not be filled')).toBeVisible();
  });

  test('a failing summary shows the backend message', async ({ page }) => {
    await openLab(page, lab => lab.failNext('GET', '/summary', 500, { error: 'Database is down' }));
    await expect(notice(page)).toHaveText(/Database is down/);
    await expect(notice(page)).toHaveClass(/notice-error/);
  });

  test('an unreachable backend says so', async ({ page }) => {
    await openLab(page, () => undefined);
    // Re-route the summary to a network failure and reload.
    await page.route(/\/api\/postgres-lab\/summary$/, route => route.abort('connectionrefused'));
    await page.reload();
    await expect(notice(page)).toHaveText(/Backend is not reachable\./);
  });

  test('a failing dashboard shows its own error, the rest of the page still works', async ({ page }) => {
    await openLab(page, lab => lab.failNext('GET', '/dashboard', 500, { error: 'Dashboard query failed' }));
    await expect(page.getByTestId('dashboard-error')).toHaveText('Dashboard query failed');
    await page.getByRole('tab', { name: 'Admin' }).click();
    await expect(page.getByTestId('storage-WH-DHK')).toBeVisible();
  });
});

test.describe('tabs', () => {
  test('Admin, Orders and How it works show the summary data', async ({ page }) => {
    await openLab(page);
    await page.getByRole('tab', { name: 'Admin' }).click();
    await expect(page.getByTestId('storage-WH-DHK')).toContainText('32 / 4000');
    await page.getByRole('button', { name: /^Products/ }).click();
    await expect(page.getByTestId('product-SKU-LAP-14')).toContainText('$980.00');
    await page.getByRole('button', { name: /^Customers/ }).click();
    await expect(page.getByTestId('customer-C-100')).toContainText('Northwind Clinics');

    await page.getByRole('tab', { name: /^Orders/ }).click();
    await expect(page.getByRole('tab', { name: /^Orders/ })).toContainText('4');
    await expect(page.locator('[data-testid^="order-ORD-"]')).toHaveCount(4);
    await expect(page.getByTestId('consistency-check')).toHaveCount(3);

    await page.getByRole('tab', { name: 'How it works' }).click();
    await expect(page.getByRole('heading', { name: 'pending -> allocated -> shipped' })).toBeVisible();
    await page.getByRole('button', { name: 'Transaction' }).click();
    await expect(page.locator('pre.code-block')).toHaveText('BEGIN; ... COMMIT;');
  });
});

test.describe('admin forms', () => {
  test('add a storage: sends clean JSON, shows the message, resets the form', async ({ page }) => {
    const lab = await openLab(page);
    await page.getByRole('tab', { name: 'Admin' }).click();
    await page.getByLabel('Code').fill('WH-KHL');
    await page.getByLabel('Name', { exact: true }).fill('Khulna Hub');
    await page.getByLabel('Region / city').fill('Khulna');
    await page.getByLabel('Capacity (units)').fill('50');
    await page.getByLabel('Pick priority').fill('4');
    await page.getByRole('button', { name: 'Add storage' }).click();

    await expect(notice(page)).toHaveText(/Storage WH-KHL created\./);
    expect(lab.calls('POST', '/warehouses')[0].body).toEqual({
      warehouseId: 'WH-KHL', name: 'Khulna Hub', region: 'Khulna', capacityUnits: 50, pickPriority: 4,
    });
    await expect(page.getByLabel('Code')).toHaveValue('');
  });

  test('a backend validation error is shown, can be dismissed, and the form keeps its input', async ({ page }) => {
    const lab = await openLab(page);
    lab.failNext('POST', '/warehouses', 400, { error: 'Storage code must be 2-24 characters: letters, digits, "-" or "_" (e.g. WH-DHK).' });
    await page.getByRole('tab', { name: 'Admin' }).click();
    await page.getByLabel('Code').fill('x');
    await page.getByLabel('Name', { exact: true }).fill('Bad');
    await page.getByLabel('Region / city').fill('Nowhere');
    await page.getByRole('button', { name: 'Add storage' }).click();
    await expect(notice(page)).toHaveText(/Storage code must be 2-24 characters/);
    await expect(page.getByLabel('Code')).toHaveValue('x');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice(page)).toHaveCount(0);
  });

  test('Edit fills the form and locks the code; Cancel clears it', async ({ page }) => {
    await openLab(page);
    await page.getByRole('tab', { name: 'Admin' }).click();
    await page.getByTestId('storage-WH-CTG').getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('heading', { name: 'Edit storage WH-CTG' })).toBeVisible();
    await expect(page.getByLabel('Code')).toBeDisabled();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Chittagong Port DC');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'New storage' })).toBeVisible();
  });

  test('stock: clicking a row fills the form; "Count" changes the quantity label', async ({ page }) => {
    const lab = await openLab(page);
    await page.getByRole('tab', { name: 'Admin' }).click();
    await page.getByRole('button', { name: /^Stock/ }).click();
    await page.getByTestId('stock-WH-CTG-SKU-KIT-OPS').click();
    await expect(page.getByLabel('Storage')).toHaveValue('WH-CTG');
    await expect(page.getByLabel('Product')).toHaveValue('SKU-KIT-OPS');
    await expect(page.getByText('Now: 1 on hand, 0 reserved.')).toBeVisible();
    await page.getByLabel('Count (set)').check();
    await expect(page.getByLabel('Counted on hand')).toBeVisible();
    await page.getByLabel('Counted on hand').fill('0');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(notice(page)).toBeVisible();
    expect(lab.calls('POST', '/stock')[0].body).toMatchObject({ warehouseId: 'WH-CTG', sku: 'SKU-KIT-OPS', mode: 'count', quantity: 0 });
  });
});

test.describe('dangerous actions', () => {
  test('Clear all asks first: dismissing sends nothing', async ({ page }) => {
    const lab = await openLab(page);
    page.once('dialog', d => d.dismiss());
    await page.getByRole('button', { name: 'Clear all data' }).click();
    await page.waitForTimeout(300);
    expect(lab.calls('POST', '/clear')).toHaveLength(0);
  });

  test('Clear all, accepted: empty states everywhere', async ({ page }) => {
    const lab = await openLab(page);
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Clear all data' }).click();
    await expect(notice(page)).toHaveText(/All data cleared\./);
    expect(lab.calls('POST', '/clear')).toHaveLength(1);
    await page.getByRole('tab', { name: 'Admin' }).click();
    await expect(page.getByText('No storages yet. Add your first one on the left.')).toBeVisible();
    await page.getByRole('tab', { name: /^Orders/ }).click();
    await expect(page.getByText('You need at least one customer and one product. Add them in Admin.')).toBeVisible();
    await expect(page.getByText('No orders.')).toBeVisible();
  });

  test('buttons are disabled while a request is running', async ({ page }) => {
    const lab = await openLab(page);
    await expect(page.getByTestId('kpis')).toBeVisible();
    const release = lab.holdNext('POST', '/reset');
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Load sample data' }).click();
    await expect(page.getByRole('button', { name: 'Load sample data' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Clear all data' })).toBeDisabled();
    release();
    await expect(notice(page)).toHaveText(/Sample data loaded\./);
    await expect(page.getByRole('button', { name: 'Load sample data' })).toBeEnabled();
  });
});

test.describe('orders', () => {
  test('each status shows only the buttons it allows', async ({ page }) => {
    await openLab(page);
    await page.getByRole('tab', { name: /^Orders/ }).click();
    const buttons = async (id: string) =>
      (await page.getByTestId(id).locator('.order-actions button').allInnerTexts()).map(t => t.trim());
    expect(await buttons('order-ORD-9001')).toEqual(['Allocate', 'Edit', 'Cancel', 'Delete']);           // pending
    expect(await buttons('order-ORD-9004')).toEqual(['Allocate', 'Release', 'Edit', 'Cancel', 'Delete']); // backordered
    expect(await buttons('order-ORD-9002')).toEqual(['Ship', 'Release', 'Cancel']);                      // allocated
    expect(await buttons('order-ORD-9003')).toEqual([]);                                                 // shipped
  });

  test('status chips filter the list', async ({ page }) => {
    await openLab(page);
    await page.getByRole('tab', { name: /^Orders/ }).click();
    await page.getByRole('button', { name: 'backordered 1' }).click();
    await expect(page.locator('[data-testid^="order-ORD-"]')).toHaveCount(1);
    await expect(page.getByTestId('order-ORD-9004')).toBeVisible();
    await page.getByRole('button', { name: 'cancelled 0' }).click();
    await expect(page.getByText('No orders with status cancelled.')).toBeVisible();
  });

  test('Allocate shows the transaction log and the new status', async ({ page }) => {
    const lab = await openLab(page);
    await page.getByRole('tab', { name: /^Orders/ }).click();
    await page.getByTestId('order-ORD-9001').getByRole('button', { name: 'Allocate' }).click();
    await expect(page.getByTestId('last-tx')).toHaveText(/ORD-9001 -> allocated/);
    await expect(page.getByTestId('order-ORD-9001').locator('.badge').first()).toHaveText('allocated');
    expect(lab.calls('POST', '/orders/ORD-9001/allocate')).toHaveLength(1);
  });

  test('new order: lines, live total, and the JSON that is sent', async ({ page }) => {
    const lab = await openLab(page);
    await page.getByRole('tab', { name: /^Orders/ }).click();
    await page.getByLabel('Customer').selectOption('C-102');
    await page.getByLabel('Priority').selectOption('vip');
    await page.getByLabel('Product, line 1').selectOption('SKU-LAP-14');
    await page.getByLabel('Quantity, line 1').fill('2');
    await page.getByRole('button', { name: '+ Add line' }).click();
    await page.getByLabel('Product, line 2').selectOption('SKU-DCK-USB');
    await page.getByLabel('Quantity, line 2').fill('3');
    await page.getByRole('button', { name: '+ Add line' }).click();          // left empty: must not be sent
    await expect(page.getByText('Total $2,395.00')).toBeVisible();           // 2×980 + 3×145
    await page.getByRole('button', { name: 'Create order' }).click();

    await expect(notice(page)).toHaveText(/Order ORD-9005 created/);
    const sent = lab.calls('POST', '/orders')[0].body as Record<string, unknown>;
    expect(sent).toMatchObject({
      customerId: 'C-102', priority: 'vip',
      lines: [{ sku: 'SKU-LAP-14', quantity: 2 }, { sku: 'SKU-DCK-USB', quantity: 3 }],
    });
  });

  test('ordering more than is available is highlighted before saving', async ({ page }) => {
    await openLab(page);
    await page.getByRole('tab', { name: /^Orders/ }).click();
    await page.getByLabel('Product, line 1').selectOption('SKU-KIT-OPS');
    await page.getByLabel('Quantity, line 1').fill('10');
    await expect(page.locator('.draft-line').nth(1).locator('.danger-text').first()).toHaveText('3');
  });
});

test.describe('empty lab', () => {
  test('the dashboard explains how to get started', async ({ page }) => {
    await openLab(page, (lab: MockLab) => { lab.summary = emptySummary(); });
    // The dashboard comes from its own endpoint; make it empty too.
    await page.route(/\/api\/postgres-lab\/dashboard$/, route => route.fulfill({
      json: {
        generatedAt: new Date().toISOString(),
        kpis: { openOrders: 0, openValue: 0, readyOrders: 0, readyValue: 0, shippedOrders: 0, shippedValue: 0,
          fillRatePct: null, orderedUnits: 0, coveredUnits: 0, stockValue: 0, atRiskOrders: 0, valueAtRisk: 0, productsNeedingAction: 0 },
        pipeline: ['pending', 'backordered', 'allocated', 'shipped', 'cancelled'].map(status => ({ status, orders: 0, units: 0, value: 0 })),
        storages: [], trend: [], stockHealth: [], blockers: [], atRiskOrders: [], customers: [], insights: [],
        sql: { pipeline: '', fillRate: '', storages: '', trend: '', stockHealth: '', atRisk: '', customers: '' },
      },
    }));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No data yet' })).toBeVisible();
  });
});

test.describe('login guard', () => {
  test('without a session the page sends the user to the Cognito login', async ({ page }) => {
    // No fakeLogin here. Stop the redirect at the Cognito authorize URL.
    let authorizeUrl = '';
    await page.route(/\/oauth2\/authorize/, route => {
      authorizeUrl = route.request().url();
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Cognito login (stub)</h1>' });
    });
    await page.route(/^http:\/\/localhost:3000\//, route => route.fulfill({ status: 200, json: {} }));
    await page.goto('/postgres-lab');
    await expect(page.getByRole('heading', { name: 'Cognito login (stub)' })).toBeVisible();
    expect(authorizeUrl).toContain('response_type=code');
    expect(authorizeUrl).toContain('code_challenge=');
  });
});
