import { expect, test } from '../support/test';

test.describe('Backend labs: what the page shows for the answers of the backend', () => {
  test('Rate Limiting: allowed and blocked requests are counted', async ({ app, page }) => {
    let left = 2;
    await app.answer('/api/rate-limit/token-bucket/status', () => ({ json: { tokens: left, capacity: 10, refillRate: 1 } }));
    await app.answer('POST /api/rate-limit/token-bucket/request', () =>
      left > 0 ? { json: { tokens: --left } } : { status: 429, json: { message: 'Bucket is empty' } });
    await app.open('/rate-limit');

    await page.getByRole('spinbutton').fill('3');
    await page.getByRole('button', { name: 'Fire 3 in burst' }).click();

    await expect(page.locator('.stat-allowed')).toHaveText('✓ 2');
    await expect(page.locator('.stat-blocked')).toHaveText('✗ 1');
    await expect(page.getByText('Bucket is empty')).toBeVisible();
  });

  test('SQL Injection: the attack works on the unsafe query only', async ({ app, page }) => {
    const users = ['alice', 'admin'].map((username, id) => ({ id, username, email: `${username}@example.com`, role: 'user' }));
    const attacks = await app.answer('POST /api/sql-injection/vulnerable', { sql: "... OR '1'='1'", results: users, rowCount: 2, injected: true });
    await app.answer('POST /api/sql-injection/safe', { sql: '... = $1', results: [], rowCount: 0, injected: false });
    await app.open('/sql-injection');

    await page.getByRole('button', { name: 'Dump all rows' }).click();
    await page.getByRole('button', { name: /Run Vulnerable Query/ }).click();
    await page.getByRole('button', { name: /Run Safe Query/ }).click();

    await expect(page.locator('.panel-vuln')).toContainText('INJECTED');
    await expect(page.locator('.panel-vuln').getByRole('row')).toHaveCount(3);
    await expect(page.locator('.result-panel').last()).toContainText('No results');
    expect(attacks[0].postDataJSON().searchTerm).toContain("'");
  });

  test('Concurrency: lost money without a lock, the right balance with one', async ({ app, page }) => {
    let balance = 1000;
    const transfer = (mode: string, after: () => number) => app.answer(`POST /api/concurrency/${mode}`, () => {
      const before = mode === 'race' ? 1000 : balance;
      balance = after();
      return { json: { opId: crypto.randomUUID(), mode, balanceBefore: before, balanceAfter: balance, amount: 100, durationMs: 80, note: '' } };
    });
    await app.answer('/api/concurrency/state', () => ({ json: { balance, version: 1 } }));
    await app.answer('POST /api/concurrency/reset', () => ({ json: { balance: (balance = 1000), version: 1 } }));
    await transfer('race', () => 900);
    await transfer('locked', () => balance - 100);
    await app.open('/concurrency');

    await page.getByRole('button', { name: /Fire 5 Concurrent Transfers \(No Lock\)/ }).click();
    await expect(page.getByText(/RACE DETECTED .* Lost \$400/)).toBeVisible();

    await page.getByRole('button', { name: 'Reset to $1000' }).click();
    await page.getByRole('button', { name: '🔒 Distributed Lock' }).click();
    await page.getByRole('button', { name: /Fire 5/ }).click();
    await expect(page.getByText(/Correct — all transfers applied/)).toBeVisible();
    await expect(page.locator('.balance-amount')).toHaveText('$500');
  });

  test('Load Balancing: sends the chosen algorithm', async ({ app, page }) => {
    const requests = await app.answer('/api/lb/request', { serverId: 'B', chosenServer: 'B', port: 3002, requestCount: 1, responseTimeMs: 5, proxyLatencyMs: 6, algorithm: 'weighted' });
    await app.answer('/api/lb/upstreams', []);
    await app.open('/load-balancing');

    await page.getByRole('button', { name: 'Weighted' }).click();
    await page.getByRole('button', { name: 'Fire Single Request' }).click();

    await expect.poll(() => requests.map(r => new URL(r.url()).search)).toEqual(['?algorithm=weighted']);
  });

  test('Redis: a saved key appears in the list', async ({ app, page }) => {
    const entries: object[] = [];
    await app.answer('/api/redis/keys', () => ({ json: { entries } }));
    await app.answer('POST /api/redis/set', request => { entries.push({ ...request.postDataJSON(), ttl: -1 }); return { json: { ok: true } }; });
    await app.open('/redis');

    await page.getByPlaceholder('key').first().fill('greeting');
    await page.getByPlaceholder('value').first().fill('hello');
    await page.getByRole('button', { name: 'SET', exact: true }).click();

    await expect(app.main.getByText('greeting', { exact: true })).toBeVisible();
  });
});
