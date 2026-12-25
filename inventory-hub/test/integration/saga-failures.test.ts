import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { DatabaseUnavailableError } from '../../src/common/errors';
import { OrderSaga } from '../../src/database/entities';
import { SagaParticipants } from '../../src/orders/saga-participant.service';
import { SagaRunner } from '../../src/orders/saga-runner';
import { Factory } from '../support/factory';
import { TestApp } from '../support/test-app';

type Step = 'reserve' | 'undo' | 'ship' | 'release';

/** What happens when the other shard stops answering in the middle of the work. */
describe('cross-shard work that is interrupted', () => {
  let app: TestApp, make: Factory, participants: SagaParticipants, runner: SagaRunner;
  let sku: string, orderId: string;

  before(async () => {
    app = await TestApp.start();
    participants = app.get(SagaParticipants);
    runner = app.get(SagaRunner);
  });
  after(() => app.close());

  beforeEach(async () => {
    await app.reset();
    make = new Factory(app);
    sku = (await make.product()).sku;
    await make.storage('DHK', 'MAIN');
    await make.storage('CTG', 'MAIN');
    await make.receive('DHK-MAIN', sku, 3);
    await make.receive('CTG-MAIN', sku, 10);
    orderId = (await make.order((await make.customer()).customerId, [[sku, 5]])).orderId;
  });
  afterEach(async () => {
    repair();
    await make.assertConsistent();
  });

  const repair = () => { for (const s of ['reserve', 'undo', 'ship', 'release']) delete (participants as any)[s]; };
  /** "before": the request never arrives. "after": the work is done but the answer gets lost. */
  const breakShard = (step: Step, when: 'before' | 'after') => {
    const real = (SagaParticipants.prototype as any)[step];
    (participants as any)[step] = async (...args: unknown[]) => {
      if (when === 'after') await real.apply(participants, args);
      throw new DatabaseUnavailableError('shard-1');
    };
  };
  const act = (action: string) => app.admin.post(`/orders/${orderId}/${action}`);
  const status = async () => (await app.admin.get(`/orders/${orderId}`)).body.status;
  const saga = async () => (await app.databases.primary(0)).manager.findOneBy(OrderSaga, { orderId });
  const resume = async () => runner.run(0, (await saga())!.sagaId);

  for (const when of ['before', 'after'] as const) {
    it(`allocate: connection lost ${when} the other shard reserved → finished later, nothing reserved twice`, async () => {
      breakShard('reserve', when);
      const { status: http, body } = await act('allocate');
      assert.equal(http, 200);
      assert.equal(body.finished, false);
      assert.equal(body.order.status, 'processing');
      assert.equal((await act('cancel')).status, 409); // nobody may interfere meanwhile

      repair();
      await resume();
      assert.equal(await status(), 'allocated');
      assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 3], 'CTG-MAIN': [10, 2] });
    });

    it(`ship: connection lost ${when} the other shard shipped → finished later, nothing shipped twice`, async () => {
      await act('allocate');
      breakShard('ship', when);
      assert.equal((await act('ship')).body.finished, false);
      repair();
      await resume();
      assert.equal(await status(), 'shipped');
      assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [0, 0], 'CTG-MAIN': [8, 0] });
    });
  }

  it('gives up after 5 tries, frees the order, and cleans the other shard when it is back', async () => {
    breakShard('reserve', 'after'); // shard 1 keeps 2 units reserved that the order doesn't know about
    breakShard('undo', 'before');
    await act('allocate');
    for (let i = 0; i < 4; i++) await resume();
    assert.equal(await status(), 'backordered');
    assert.equal((await saga())!.kind, 'undo');
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 0], 'CTG-MAIN': [10, 2] });
    assert.equal((await app.admin.delete(`/orders/${orderId}`)).status, 409);

    repair();
    await resume();
    assert.equal(await saga(), null);
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 0], 'CTG-MAIN': [10, 0] });
  });

  it('a second allocation does not mix with the leftovers of the first', async () => {
    breakShard('reserve', 'after');
    breakShard('undo', 'before');
    await act('allocate');
    for (let i = 0; i < 4; i++) await resume();
    const old = (await saga())!;

    repair();
    assert.equal((await act('allocate')).body.order.status, 'allocated'); // the old one is not cleaned up yet
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 3], 'CTG-MAIN': [10, 4] });
    assert.equal((await act('ship')).body.order.status, 'shipped');
    await runner.run(0, old.sagaId);
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [0, 0], 'CTG-MAIN': [8, 0] });
  });

  it('a "reserve" that arrives after "undo" does nothing', async () => {
    const ref = { orderId, regionId: 'DHK', allocationId: '11111111-1111-4111-8111-111111111111' };
    await participants.undo(1, orderId, ref.allocationId);
    assert.deepEqual(await participants.reserve(1, ref, [{ lineNo: 1, sku, quantity: 2 }]), []);
    assert.deepEqual((await make.stockOf(sku))['CTG-MAIN'], [10, 0]);
  });

  it('several workers on the same saga finish it once', async () => {
    breakShard('reserve', 'before');
    await act('allocate');
    repair();
    const { sagaId } = (await saga())!;
    await Promise.all([runner.run(0, sagaId), runner.run(0, sagaId), runner.run(0, sagaId)]);
    assert.equal(await status(), 'allocated');
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 3], 'CTG-MAIN': [10, 2] });
  });

  it('the worker only takes sagas whose waiting time is over', async () => {
    breakShard('reserve', 'before');
    await act('allocate');
    assert.deepEqual(await runner.claimDue(0), []);
    await (await app.databases.primary(0)).manager.update(OrderSaga, { orderId }, { nextRunAt: new Date(0) });
    assert.equal((await runner.claimDue(0)).length, 1);
    assert.deepEqual(await runner.claimDue(0), []); // claimed: nobody else gets it
    repair();
    await resume();
  });
});
