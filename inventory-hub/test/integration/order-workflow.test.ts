import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { Factory } from '../support/factory';
import { TestApp } from '../support/test-app';

describe('order workflow on two shards', () => {
  let app: TestApp, make: Factory;
  let sku: string, customerId: string;

  before(async () => { app = await TestApp.start(); });
  after(() => app.close());
  beforeEach(async () => {
    await app.reset();
    make = new Factory(app);
    sku = (await make.product()).sku;
    customerId = (await make.customer()).customerId;
    await make.storage('DHK', 'MAIN');
    await make.storage('DHK', 'EAST', { pickPriority: 2 });
    await make.storage('CTG', 'MAIN');
  });
  afterEach(() => make.assertConsistent());

  const act = (id: string, action: string) => app.admin.post(`/orders/${id}/${action}`);

  it('fills an order from its own region when there is enough', async () => {
    await make.receive('DHK-MAIN', sku, 3);
    await make.receive('DHK-EAST', sku, 10);
    await make.receive('CTG-MAIN', sku, 10);
    const { orderId } = await make.order(customerId, [[sku, 5]]);

    const { body } = await act(orderId, 'allocate');
    assert.equal(body.finished, true);
    assert.equal(body.order.status, 'allocated');
    assert.deepEqual(body.order.remoteShards, []);
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 3], 'DHK-EAST': [10, 2], 'CTG-MAIN': [10, 0] });
    assert.equal(body.order.shipments.length, 2);
  });

  it('takes the missing units from another shard, then ships from both', async () => {
    await make.receive('DHK-MAIN', sku, 3);
    await make.receive('CTG-MAIN', sku, 10);
    const { orderId } = await make.order(customerId, [[sku, 5]]);

    const allocated = (await act(orderId, 'allocate')).body;
    assert.equal(allocated.order.status, 'allocated');
    assert.deepEqual(allocated.order.remoteShards, [1]);
    assert.deepEqual(allocated.steps.map((s: any) => s.shardId), [0, 1, 0]);
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 3], 'CTG-MAIN': [10, 2] });
    await make.assertConsistent();

    const shipped = (await act(orderId, 'ship')).body;
    assert.equal(shipped.order.status, 'shipped');
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [0, 0], 'CTG-MAIN': [8, 0] });
    assert.deepEqual(shipped.order.shipments.map((s: any) => [s.shardId, s.status]), [[0, 'shipped'], [1, 'shipped']]);
  });

  it('gives everything back when all shards together have too little', async () => {
    await make.receive('DHK-MAIN', sku, 3);
    await make.receive('CTG-MAIN', sku, 1);
    const { orderId } = await make.order(customerId, [[sku, 5]]);

    const { body } = await act(orderId, 'allocate');
    assert.equal(body.order.status, 'backordered');
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 0], 'CTG-MAIN': [1, 0] });

    await make.receive('CTG-MAIN', sku, 9);
    assert.equal((await act(orderId, 'allocate')).body.order.status, 'allocated');
  });

  for (const [action, status] of [['release', 'pending'], ['cancel', 'cancelled']] as const) {
    it(`${action} returns the units in both shards`, async () => {
      await make.receive('DHK-MAIN', sku, 3);
      await make.receive('CTG-MAIN', sku, 10);
      const { orderId } = await make.order(customerId, [[sku, 5]]);
      await act(orderId, 'allocate');
      const { body } = await act(orderId, action);
      assert.equal(body.order.status, status);
      assert.deepEqual(body.order.shipments, []);
      assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [3, 0], 'CTG-MAIN': [10, 0] });
    });
  }

  it('never sells the same unit twice when many orders arrive together', async () => {
    await make.receive('DHK-MAIN', sku, 5);
    await make.receive('CTG-MAIN', sku, 5);
    const orders = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      make.order(customerId, [[sku, 2]], { regionId: i % 2 ? 'DHK' : 'CTG' })));
    const answers = await Promise.all(orders.map(o => act(o.orderId, 'allocate')));
    assert.deepEqual([...new Set(answers.map(a => a.status))], [200]);

    const allocated = answers.filter(a => a.body.order.status === 'allocated').length;
    assert.ok(allocated >= 3 && allocated <= 5, `${allocated} orders got stock`);
    const reserved = Object.values(await make.stockOf(sku)).reduce((n, [, r]) => n + r, 0);
    assert.equal(reserved, allocated * 2);
  });

  it('refuses actions that do not fit the status', async () => {
    const { orderId } = await make.order(customerId, [[sku, 1]]);
    const ship = await act(orderId, 'ship');
    assert.equal(ship.status, 409);
    await act(orderId, 'cancel');
    assert.equal((await act(orderId, 'allocate')).status, 409);
  });
});
