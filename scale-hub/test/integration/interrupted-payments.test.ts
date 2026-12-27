import { TestScale } from '../support/test-scale';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { reconcileOnce } from '../../src/roles/reconciler';

/** The payment company takes the money but we never hear back: who puts it right? The reconciler. */
describe('payments that are cut off in the middle', () => {
  let scale: TestScale, user: ReturnType<TestScale['user']>, account: string;
  before(async () => { scale = await TestScale.start(); });
  after(() => scale.stop());
  beforeEach(async () => {
    await scale.psp.behave('ok');
    user = scale.user();
    account = await user.openAccount();
  });

  /** Pays while the payment company misbehaves. Returns the way to look at that payment. */
  async function payDuring(problem: 'timeout_after_charge' | 'error_before_charge') {
    await scale.psp.behave(problem);
    const { status, body } = await user.pay(account, 900);
    assert.deepEqual([status, body.status], [202, 'UNKNOWN'], 'we say honestly that we do not know yet');
    return async () => (await user.get(`/accounts/${account}/payments/${body.payment_id}`)).body;
  }
  const reconcile = async () => { await new Promise(r => setTimeout(r, 20)); await reconcileOnce(); };

  it('the card was charged: the money is added later, exactly once', async () => {
    const payment = await payDuring('timeout_after_charge');
    assert.equal(await user.balance(account), 0);

    await reconcile();
    await reconcile();

    assert.equal((await payment()).status, 'SUCCEEDED');
    assert.equal(await user.balance(account), 900);
    await scale.assertBooksAreRight();
  });

  it('the card was not charged: the same payment is sent again', async () => {
    const before = (await scale.psp.charged()).count;
    const payment = await payDuring('error_before_charge');

    await scale.psp.behave('ok');
    await reconcile();

    assert.deepEqual([(await payment()).status, await user.balance(account)], ['SUCCEEDED', 900]);
    assert.equal((await scale.psp.charged()).count, before + 1);
    await scale.assertBooksAreRight();
  });

  it('it never works: after three tries the payment has failed and nothing was charged', async () => {
    const payment = await payDuring('error_before_charge');

    for (let i = 0; i < 4; i++) await reconcile();

    const { status, failure_code } = await payment();
    assert.deepEqual([status, failure_code], ['FAILED', 'PSP_NO_RECORD']);
    assert.equal(await user.balance(account), 0);
  });

  it('after many failures we stop asking for a moment, but old payments can still be looked up', async () => {
    const paid = await user.pay(account, 100, { key: 'paid-before' });
    await scale.psp.behave('error_before_charge');

    let refused = await user.pay(account, 100);
    for (let i = 0; i < 6 && refused.status !== 503; i++) refused = await user.pay(account, 100);

    assert.equal(refused.body.error.code, 'CIRCUIT_OPEN');
    assert.ok(Number(refused.headers.get('retry-after')) > 0);
    const replay = await user.pay(account, 100, { key: 'paid-before' });
    assert.deepEqual([replay.status, replay.body.payment_id], [200, paid.body.payment_id]);
  });
});
