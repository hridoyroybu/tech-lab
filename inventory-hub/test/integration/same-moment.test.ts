import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import type { Answer } from '../support/test-app';
import { Factory } from '../support/factory';
import { TestApp } from '../support/test-app';

/** Two people do something at the same moment. Each test repeats it, because one try could be lucky. */
describe('changes at the same moment', () => {
  let app: TestApp, make: Factory;
  let customerId: string;

  before(async () => { app = await TestApp.start(); });
  after(() => app.close());
  beforeEach(async () => {
    await app.reset();
    make = new Factory(app);
    customerId = (await make.customer()).customerId;
    await make.storage('DHK', 'MAIN', { capacityUnits: 100_000 });
  });
  afterEach(() => make.assertConsistent());

  const receive = (sku: string, quantity = 1) => app.admin.post('/stock/moves', { storageId: 'DHK-MAIN', sku, mode: 'receive', quantity });
  const statuses = (answers: Answer[]) => [...new Set(answers.map(a => a.status))];

  it('a delivery and an order for the same product do not block each other (deadlock)', async () => {
    const { sku } = await make.product();
    await receive(sku, 100);
    for (let i = 0; i < 25; i++) {
      const { orderId } = await make.order(customerId, [[sku, 1]]);
      assert.deepEqual(statuses(await Promise.all([app.admin.post(`/orders/${orderId}/allocate`), receive(sku)])), [200]);
    }
    assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [125, 25] });
  });

  it('many deliveries and many orders together all succeed', async () => {
    const skus = await Promise.all(Array.from({ length: 4 }, async () => (await make.product()).sku));
    for (const sku of skus) await receive(sku, 200);
    const orders = [];
    for (let i = 0; i < 30; i++) orders.push(await make.order(customerId, skus.map(s => [s, 1])));
    const answers = await Promise.all(orders.flatMap((o, i) => [app.admin.post(`/orders/${o.orderId}/allocate`), receive(skus[i % 4]!)]));
    assert.deepEqual(statuses(answers), [200]);
  });

  it('two admins saving the same product or customer: the second one is told', async () => {
    const product = await make.product(), customer = await make.customer();
    const { version } = product;
    const products = await Promise.all(['A', 'B', 'C'].map(name =>
      app.admin.put(`/products/${product.sku}`, { name, category: 'x', unitPrice: 1, reorderPoint: 0, version })));
    const customers = await Promise.all(['A', 'B', 'C'].map(name =>
      app.admin.put(`/customers/${customer.customerId}`, { name, email: customer.email, segment: 'consumer', city: 'x', version: customer.version })));
    for (const answers of [products, customers]) {
      assert.deepEqual(answers.map(a => a.status).sort(), [200, 409, 409]);
      assert.equal(answers.find(a => a.status === 409)!.body.error.code, 'CHANGED_MEANWHILE');
    }
  });

  it('a product is never archived while it has stock', async () => {
    for (let i = 0; i < 25; i++) {
      const { sku } = await make.product();
      const [delivery, archive] = await Promise.all([receive(sku, 5), app.admin.delete(`/products/${sku}`)]);
      const outcome = `${delivery.status} ${archive.status}`;
      assert.ok(['200 409', '400 204'].includes(outcome), outcome); // exactly one of them wins
    }
  });

  it('a customer is never deleted while an order for them is created', async () => {
    const { sku } = await make.product();
    for (let i = 0; i < 25; i++) {
      const id = (await make.customer()).customerId;
      const body = { regionId: 'DHK', customerId: id, priority: 'standard', lines: [{ sku, quantity: 1 }] };
      const [order, removal] = await Promise.all([app.admin.post('/orders', body), app.admin.delete(`/customers/${id}`)]);
      const outcome = `${order.status} ${removal.status}`;
      assert.ok(['201 409', '404 204'].includes(outcome), outcome);
    }
  });
});
