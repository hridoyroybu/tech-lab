import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { SampleImporter } from '../../src/samples/sample-importer';
import { SampleService } from '../../src/samples/sample.service';
import { Factory } from '../support/factory';
import { TestApp } from '../support/test-app';

const ORDERS = 1000;

describe('sample data, search and dashboard', () => {
  let app: TestApp, make: Factory;
  const get = async (path: string) => (await app.admin.get(path)).body;

  before(async () => {
    app = await TestApp.start();
    make = new Factory(app);
    assert.equal((await app.admin.post('/samples', { orders: ORDERS })).status, 202);
    await app.get(SampleService).runNext();
  });
  after(async () => { await app.reset(); await app.close(); });

  it('loads the sample and all books agree', async () => {
    const { job } = await get('/samples/latest');
    assert.equal(job.status, 'done', job.message);
    assert.equal(job.progress, 100);
    await make.assertConsistent();
    assert.equal((await get('/orders')).total, ORDERS);
    const { items } = await get('/storages');
    assert.equal(items.length, 12);
    for (const s of items) assert.ok(s.usedUnits <= s.capacityUnits);
  });

  it('new orders still get free ids after an import', async () => {
    const customer = (await get('/customers?limit=1')).items[0];
    const product = (await get('/products')).items[1];
    const order = await make.order(customer.customerId, [[product.sku, 1]]);
    const { body } = await app.admin.post(`/orders/${order.orderId}/allocate`);
    assert.ok(['allocated', 'backordered'].includes(body.order.status));
    await app.admin.post(`/orders/${order.orderId}/cancel`);
    assert.equal((await app.admin.delete(`/orders/${order.orderId}`)).status, 204);
    await make.assertConsistent();
  });

  it('pages through every order of both shards exactly once, newest first', async () => {
    const seen: { orderId: string; createdAt: string }[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page: any = await get(`/orders?limit=90&cursor=${cursor}`);
      seen.push(...page.items);
      cursor = page.nextCursor;
    }
    assert.equal(seen.length, ORDERS);
    assert.equal(new Set(seen.map(o => o.orderId)).size, ORDERS);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i - 1]!.createdAt >= seen[i]!.createdAt);
  });

  it('filters by status, region, product, dates, name and id', async () => {
    const pending = (await get('/orders?status=pending&limit=100')).items;
    assert.ok(pending.length > 0 && pending.every((o: any) => o.status === 'pending'));

    const ctg = await get('/orders?regionId=CTG&limit=100');
    assert.ok(ctg.items.length > 0 && ctg.items.every((o: any) => o.orderId.startsWith('CTG-')));

    const one = await get(`/orders/${pending[0].orderId}`);
    const bySku = await get(`/orders?sku=${one.lines[0].sku}&limit=100&status=pending`);
    assert.ok(bySku.items.some((o: any) => o.orderId === one.orderId));
    assert.ok(bySku.total < pending.length);

    const day = one.orderDate;
    const byDay = await get(`/orders?from=${day}&to=${day}&limit=100`);
    assert.ok(byDay.items.length > 0 && byDay.items.every((o: any) => o.orderDate === day));

    const word = one.customerName.split(' ')[0].toUpperCase();
    const byName = await get(`/orders?q=${word}&limit=100`);
    assert.ok(byName.total > 0 && byName.items.every((o: any) => o.customerName.toUpperCase().includes(word)));

    const number = one.orderId.split('-').at(-1);
    assert.ok((await get(`/orders?q=${number}`)).items.some((o: any) => o.orderId === one.orderId));
    assert.equal((await get(`/orders?q=${one.orderId.toLowerCase()}`)).items[0].orderId, one.orderId);
    assert.equal((await get('/orders?q=100%25')).total, 0); // "%" is a normal character, not "anything"
  });

  it('dashboard numbers equal numbers counted another way', async () => {
    const d = await get('/dashboard');
    for (const p of d.pipeline) assert.equal(p.orders, (await get(`/orders?status=${p.status}&limit=1`)).total, p.status);
    const products = (await get('/products')).items;
    const onHand = products.reduce((n: number, p: any) => n + p.onHand, 0);
    assert.equal(d.storages.reduce((n: number, s: any) => n + s.onHand, 0), onHand);
    assert.equal(d.stockHealth.reduce((n: number, s: any) => n + s.onHand, 0), onHand);
    const value = products.reduce((n: number, p: any) => n + p.onHand * p.unitPrice, 0);
    assert.ok(Math.abs(d.kpis.stockValue - value) < 0.01);
    assert.equal(d.trend.length, 14);
    assert.equal(d.customers.length, 8);
    assert.ok(d.kpis.atRiskOrders > 0);
    assert.equal(d.insights[0].severity, 'critical');
    for (const h of d.stockHealth) assert.equal(h.net, h.available - h.openDemand);
  });

  it('second dashboard read comes from the cache; after a change the user sees fresh numbers', async () => {
    const asViewer = async () => (await app.viewer.get('/dashboard', { 'x-read-after-write': '0' })).body;
    const first = await asViewer();
    assert.equal((await asViewer()).generatedAt, first.generatedAt);
    assert.notEqual((await get('/dashboard')).generatedAt, first.generatedAt);
  });

  it('shows the last good dashboard, marked as old, when a shard is down', async () => {
    await get('/dashboard');
    (app.databases as any).readAll = async () => ({ results: [], unavailable: [1] });
    try {
      const d = await get('/dashboard');
      assert.equal(d.stale, true);
      assert.equal(d.pipeline.length, 6);
    } finally {
      delete (app.databases as any).readAll;
    }
  });

  it('while an import is waiting, other changes are refused', async () => {
    await app.admin.post('/samples', { orders: 0 });
    assert.equal((await app.admin.post('/samples', { orders: 0 })).body.error.code, 'IMPORT_RUNNING');
    const res = await app.admin.post('/customers', { name: 'A', email: 'a@b.co', segment: 'consumer', city: 'X' });
    assert.equal(res.body.error.code, 'IMPORT_RUNNING');
    await app.get(SampleService).runNext();
    assert.equal((await get('/orders')).total, 0);
  });

  it('a failed import says so and does not block the system', async () => {
    const importer = app.get(SampleImporter);
    (importer as any).load = async () => { throw new Error('disk full'); };
    await app.admin.post('/samples', { orders: 1000 });
    await app.get(SampleService).runNext();
    delete (importer as any).load;
    const { job } = await get('/samples/latest');
    assert.equal(job.status, 'failed');
    assert.ok(!job.message.includes('disk full'));
  });
});
