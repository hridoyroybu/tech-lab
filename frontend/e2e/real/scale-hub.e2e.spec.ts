import { expect, test } from '../support/real';

test.describe('Scale Hub: a payment with the real services', () => {
  // Uses made-up money and a new wallet, which stays in the list of the lab.
  test('pay, send it again with the same key, and the money is still right', async ({ openService, page }) => {
    await openService('/scale-hub', '/scale/health/ready');
    await page.getByRole('link', { name: 'Payments sandbox' }).click();

    await page.getByRole('button', { name: '+ New wallet (USD)' }).click();
    const wallet = page.locator('tr.selected').first();
    await expect(wallet).toContainText('0.00 USD');
    await page.getByRole('combobox', { name: 'Card processor mode' }).selectOption('ok');
    await page.getByRole('spinbutton', { name: 'Amount (USD)' }).fill('12.5');
    await page.getByRole('button', { name: 'Pay (new key)' }).click();
    await expect(wallet).toContainText('12.50 USD');

    await page.getByRole('button', { name: 'Send again, same key' }).click();
    await expect(page.getByText('no new charge')).toBeVisible();
    await expect(wallet).toContainText('12.50 USD');
    await expect(page.getByText('All invariants hold')).toBeVisible();
  });
});
