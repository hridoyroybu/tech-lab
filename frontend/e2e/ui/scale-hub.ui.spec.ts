import { expect, test, type App } from '../support/test';

const ACCOUNT = { account_id: 'aaaaaaaa-0000-4000-8000-000000000001', shard_id: 7, node_id: 1, owner: 'me', currency: 'USD', balance_minor: '0', created_at: '2026-12-20T10:00:00Z' };
const ONE = `/scale/accounts/${ACCOUNT.account_id}`;

/** A tiny payment service: the same key never charges twice. */
async function fakeScaleHub(app: App) {
  const accounts: typeof ACCOUNT[] = [];
  const payments = new Map<string, { payment_id: string; amount_minor: string; status: string; [field: string]: unknown }>();
  await app.answer('GET /scale/accounts', () => ({ json: accounts }));
  await app.answer('POST /scale/accounts', () => { accounts.push({ ...ACCOUNT }); return { status: 201, json: accounts[0] }; });
  await app.answer('/scale/admin/psp/mode', { mode: 'ok', modes: ['ok'] });
  await app.answer('/scale/admin/invariants', { ok: true, violations: [], nodes: [], credited: { count: 0, sum: 0 }, psp: null, creditedSincePspStart: null, pspMatchesCredited: true });
  await app.answer(`${ONE}/ledger`, []);
  await app.answer(`GET ${ONE}/payments`, () => ({ json: [...payments.values()] }));
  await app.answer(`${ONE}/payments/p-1`, () => ({ json: { ...[...payments.values()][0], events: [] } }));
  return app.answer(`POST ${ONE}/payments`, request => {
    const key = request.headers()['idempotency-key'];
    const replay = payments.has(key);
    if (!replay) {
      const { amount_minor } = request.postDataJSON();
      payments.set(key, { payment_id: `p-${payments.size + 1}`, amount_minor, currency: 'USD', status: 'SUCCEEDED', attempt: 1, psp_key: key, failure_code: null, created_at: ACCOUNT.created_at });
      accounts[0].balance_minor = String(Number(accounts[0].balance_minor) + amount_minor);
    }
    return { status: replay ? 200 : 201, json: payments.get(key)!, headers: { 'x-served-by': 'api1', ...(replay && { 'idempotent-replayed': 'true' }) } };
  });
}

test.describe('Scale Hub', () => {
  test('a payment that is sent again with the same key is not charged twice', async ({ app, page }) => {
    const sent = await fakeScaleHub(app);
    const wallet = page.getByRole('row', { name: /pg-shard-1/ });
    await app.open('/scale-hub/payments');

    await page.getByRole('button', { name: '+ New wallet (USD)' }).click();
    await page.getByRole('spinbutton', { name: 'Amount (USD)' }).fill('12.5');
    await page.getByRole('button', { name: 'Pay (new key)' }).click();
    await expect(page.getByText('(final now)')).toBeVisible();
    await expect(wallet).toContainText('12.50 USD');

    await page.getByRole('button', { name: 'Send again, same key' }).click();
    await expect(page.getByText('no new charge')).toBeVisible();
    await expect(wallet).toContainText('12.50 USD');

    const keys = sent.map(r => r.headers()['idempotency-key']);
    expect(keys).toEqual([keys[0], keys[0]]);
    expect(sent[0].postDataJSON()).toEqual({ amount_minor: 1250, currency: 'USD' });
  });

  test('says how to start it when it is off', async ({ app, page }) => {
    await app.answer('/scale/accounts', () => ({ status: 502, json: null }));
    await app.open('/scale-hub/payments');

    await expect(page.locator('.sh-error').first()).toContainText('docker compose --profile scale up');
  });
});
