import { TestScale } from '../support/test-scale';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

describe('paying', () => {
  let scale: TestScale, user: ReturnType<TestScale['user']>, account: string;
  before(async () => { scale = await TestScale.start(); });
  after(() => scale.stop());
  beforeEach(async () => {
    await scale.psp.behave('ok');
    user = scale.user();
    account = await user.openAccount();
  });

  it('charges the card, adds the money and writes it in the books', async () => {
    const res = await user.pay(account, 500);

    assert.deepEqual([res.status, res.body.status], [201, 'SUCCEEDED']);
    assert.equal(await user.balance(account), 500);
    const ledger = (await user.get(`/accounts/${account}/ledger`)).body;
    assert.deepEqual(ledger.map((entry: any) => Number(entry.amount_minor)), [500]);
    await scale.assertBooksAreRight();
  });

  it('pressing "pay" five times at once charges once', async () => {
    const before = (await scale.psp.charged()).count;

    const answers = await Promise.all(Array.from({ length: 5 }, () => user.pay(account, 700, { key: 'same-key-1' })));

    assert.equal(new Set(answers.map(a => a.body.payment_id)).size, 1);
    assert.equal(answers.filter(a => a.headers.get('idempotent-replayed') !== 'true').length, 1);
    assert.equal((await scale.psp.charged()).count, before + 1);
    assert.equal(await user.balance(account), 700);
  });

  it('the same key for another amount is a mistake', async () => {
    await user.pay(account, 100, { key: 'my-key-01' });
    const res = await user.pay(account, 200, { key: 'my-key-01' });
    assert.deepEqual([res.status, res.body.error.code], [422, 'IDEMPOTENCY_KEY_REUSED']);
  });

  it('a refused card changes nothing', async () => {
    await scale.psp.behave('decline');
    const res = await user.pay(account, 500);
    assert.deepEqual([res.status, res.body.status, res.body.failure_code], [201, 'FAILED', 'card_declined']);
    assert.equal(await user.balance(account), 0);
  });

  it('checks the input', async () => {
    for (const amount of [0, -5, 1.5, 100_000_001]) assert.equal((await user.pay(account, amount)).status, 400, String(amount));
    assert.equal((await user.pay(account, 100, { key: 'short' })).status, 400);
    assert.equal((await user.pay(account, 100, { currency: 'EUR' })).body.error.code, 'CURRENCY_MISMATCH');
    assert.equal((await user.pay('not-an-id', 100)).status, 400);
  });

  it("nobody can see or use someone else's account", async () => {
    const eve = scale.user();
    assert.equal((await eve.get(`/accounts/${account}`)).status, 404);
    assert.equal((await eve.get(`/accounts/${account}/payments`)).status, 404);
    assert.equal((await eve.pay(account, 100)).status, 404);
    assert.equal((await scale.request('GET', `/accounts/${account}`)).body.error.code, 'GATEWAY_REQUIRED');
  });
});
