import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ADMIN } from '../support/databases';
import { Factory } from '../support/factory';
import { TestApp } from '../support/test-app';

describe('HTTP API', () => {
  let app: TestApp, make: Factory;
  before(async () => { app = await TestApp.start(); });
  after(() => app.close());
  beforeEach(async () => { await app.reset(); make = new Factory(app); });

  describe('who may call it', () => {
    it('refuses unsigned, forged, old and repeated requests', async () => {
      const path = '/products';
      const code = async (headers: Record<string, string>, p = path) => (await app.raw('GET', p, headers)).body.error?.code;
      assert.equal(await code({}), 'GATEWAY_REQUIRED');

      const good = app.signedHeaders('GET', path, ADMIN);
      assert.equal(await code({ ...good, 'x-user-email': 'boss@inventory.test' }), 'GATEWAY_SIGNATURE_INVALID');
      assert.equal(await code(good, `${path}?archived=true`), 'GATEWAY_SIGNATURE_INVALID');
      assert.equal(await code({ ...good, 'x-gateway-timestamp': '2020-01-01T00:00:00.000Z' }), 'GATEWAY_EXPIRED');
      assert.equal(await code(good), undefined);
      assert.equal(await code(good), 'GATEWAY_REPLAY');
    });

    it('health checks work without a signature', async () => {
      assert.equal((await app.raw('GET', '/health/ready', {})).status, 200);
      assert.equal((await app.raw('GET', '/health/live', {})).status, 200);
    });

    it('lets everyone view but only admins change', async () => {
      assert.equal((await app.viewer.get('/me')).body.isAdmin, false);
      assert.equal((await app.admin.get('/me')).body.isAdmin, true);
      const reads = ['/products', '/customers', '/storages', '/stock', '/stock/movements', '/orders', '/shipments',
        '/dashboard', '/samples/latest', '/monitoring', '/monitoring/checks', '/monitoring/indexes'];
      for (const path of reads) assert.equal((await app.viewer.get(path)).status, 200, path);

      const writes: [method: 'post' | 'put' | 'delete', path: string][] = [
        ['post', '/products'], ['put', '/products/X'], ['delete', '/products/X'], ['post', '/products/X/restore'],
        ['post', '/customers'], ['put', '/customers/X'], ['delete', '/customers/X'],
        ['post', '/storages'], ['put', '/storages/DHK-X'], ['delete', '/storages/DHK-X'],
        ['post', '/stock/moves'], ['post', '/samples'], ['post', '/shipments/DHK-SHP-1/pack'],
        ['post', '/orders'], ['put', '/orders/DHK-ORD-1'], ['delete', '/orders/DHK-ORD-1'],
        ['post', '/orders/DHK-ORD-1/allocate'], ['post', '/orders/DHK-ORD-1/ship'],
        ['post', '/orders/DHK-ORD-1/release'], ['post', '/orders/DHK-ORD-1/cancel'],
      ];
      for (const [method, path] of writes) {
        const res = await app.viewer[method](path, {});
        assert.equal(res.body.error?.code, 'ADMIN_ONLY', `${method} ${path}`);
      }
    });
  });

  describe('input rules', () => {
    const line = { sku: 'SKU-1', quantity: 1 };
    const order = { regionId: 'DHK', customerId: 'C-1', priority: 'standard', lines: [line] };
    const product = { sku: 'A1', name: 'x', category: 'x', unitPrice: 1, reorderPoint: 1 };
    const cases: [name: string, path: string, body: object, message: RegExp][] = [
      ['empty product name', '/products', { ...product, name: ' ' }, /Name is required/],
      ['bad SKU', '/products', { ...product, sku: 'a b' }, /SKU must be/],
      ['negative price', '/products', { ...product, unitPrice: -1 }, /cannot be negative/],
      ['text as price', '/products', { ...product, unitPrice: '5' }, /must be a number/],
      ['unknown field', '/products', { ...product, archived: true }, /archived should not exist/],
      ['bad email', '/customers', { name: 'x', email: 'nope', segment: 'consumer', city: 'x' }, /valid email/],
      ['bad segment', '/customers', { name: 'x', email: 'a@b.co', segment: 'alien', city: 'x' }, /Segment must be/],
      ['zero capacity', '/storages', { regionId: 'DHK', code: 'A1', name: 'x', capacityUnits: 0, pickPriority: 1 }, /at least 1/],
      ['unknown region', '/storages', { regionId: 'XXX', code: 'A1', name: 'x', capacityUnits: 1, pickPriority: 1 }, /Unknown region/],
      ['half a unit', '/stock/moves', { storageId: 'DHK-A1', sku: 'A1', mode: 'receive', quantity: 1.5 }, /whole number/],
      ['no lines', '/orders', { ...order, lines: [] }, /at least one product/],
      ['lines missing', '/orders', { ...order, lines: undefined }, /at least one product/],
      ['lines are not objects', '/orders', { ...order, lines: [null, 5] }, /./],
      ['same product twice', '/orders', { ...order, lines: [line, { ...line, sku: 'sku-1' }] }, /only once/],
      ['impossible date', '/orders', { ...order, orderDate: '2026-02-31' }, /valid date/],
      ['bad line quantity', '/orders', { ...order, lines: [{ ...line, quantity: 0 }] }, /at least 1/],
      ['a week as date', '/orders', { ...order, orderDate: '2026-W01-1' }, /valid date/],
      ['invisible zero character', '/products', { ...product, name: 'a\u0000b' }, /cannot be stored/],
      ['too long storage code', '/storages', { regionId: 'DHK', code: 'A'.repeat(21), name: 'x', capacityUnits: 1, pickPriority: 1 }, /at most 20/],
      ['odd sample size', '/samples', { orders: 5 }, /must be one of/],
    ];
    for (const [name, path, body, message] of cases) {
      it(`${name} → 400 with a clear message`, async () => {
        const res = await app.admin.post(path, body);
        assert.equal(res.status, 400, JSON.stringify(res.body));
        assert.match(res.body.error.message, message);
      });
    }

    it('bad query values → 400, unknown ids → 404', async () => {
      for (const q of ['limit=0', 'limit=x', 'status=lost', 'cursor=abc', 'from=tomorrow', 'from=2026-W01-1', 'q=%00', `cursor=${Buffer.from('-8640000000000000|X').toString('base64url')}`]) {
        assert.equal((await app.admin.get(`/orders?${q}`)).status, 400, q);
      }
      assert.equal((await app.admin.get('/customers?offset=1e30')).status, 400);
      for (const p of ['/orders/DHK-ORD-9', '/orders/nonsense', '/orders/XXX-ORD-1']) {
        assert.equal((await app.admin.get(p)).status, 404, p);
      }
    });

    it('a request that is too large → 413, an unknown encoding → 415', async () => {
      const send = (payload: string, type = 'application/json') =>
        app.raw('POST', '/orders', { ...app.signedHeaders('POST', '/orders', ADMIN, payload), 'content-type': type }, payload);
      const large = await send(JSON.stringify({ ...order, note: 'x'.repeat(150_000) }));
      assert.deepEqual([large.status, large.body.error.message], [413, 'The request is too large.']);
      assert.equal((await send('{}', 'application/json; charset=foo')).status, 415);
    });
  });

  describe('products, customers and storages', () => {
    it('product: create, duplicate, edit conflict, archive', async () => {
      const p = await make.product({ sku: 'pen-1', unitPrice: 12.35 });
      assert.deepEqual([p.sku, p.unitPrice, p.version], ['PEN-1', 12.35, 1]);
      const again = await app.admin.post('/products', { sku: 'PEN-1', name: 'x', category: 'x', unitPrice: 1, reorderPoint: 1 });
      assert.equal(again.body.error.code, 'ALREADY_EXISTS');

      const edit = { name: 'Pen', category: 'Office', unitPrice: 13, reorderPoint: 1, version: 1 };
      assert.equal((await app.admin.put('/products/PEN-1', edit)).body.version, 2);
      assert.equal((await app.admin.put('/products/PEN-1', edit)).body.error.code, 'CHANGED_MEANWHILE');

      await make.storage('DHK', 'MAIN');
      await make.receive('DHK-MAIN', 'PEN-1', 1);
      assert.equal((await app.admin.delete('/products/PEN-1')).status, 409);
      await app.admin.post('/stock/moves', { storageId: 'DHK-MAIN', sku: 'PEN-1', mode: 'count', quantity: 0 });
      assert.equal((await app.admin.delete('/products/PEN-1')).status, 204);
      assert.equal((await app.admin.get('/products')).body.items.length, 0);
      assert.equal((await app.admin.get('/products?archived=true')).body.items.length, 1);
    });

    it('an archived product can be brought back and then used again', async () => {
      const { sku } = await make.product();
      await make.storage('DHK', 'MAIN');
      await app.admin.delete(`/products/${sku}`);
      const move = { storageId: 'DHK-MAIN', sku, mode: 'receive', quantity: 1 };
      assert.equal((await app.admin.post('/stock/moves', move)).status, 400);
      const restored = await app.admin.post(`/products/${sku}/restore`);
      assert.deepEqual([restored.status, restored.body.archived], [200, false]);
      assert.equal((await app.admin.post('/stock/moves', move)).status, 200);
      assert.equal((await app.admin.post('/products/NOPE-1/restore')).status, 404);
    });

    it('a storage with the longest allowed code can receive stock', async () => {
      const { sku } = await make.product();
      const id = await make.storage('DHK', 'A'.repeat(20));
      await make.receive(id, sku, 1);
    });

    it('customer: search, unique email, cannot be deleted with orders', async () => {
      const c = await make.customer({ name: 'Nusrat Jahan', email: 'N@Inventory.test' });
      assert.equal(c.email, 'n@inventory.test');
      const again = await app.admin.post('/customers', { name: 'x', email: 'n@inventory.test', segment: 'consumer', city: 'x' });
      assert.equal(again.status, 409);
      assert.equal((await app.admin.get('/customers?q=jaha')).body.items[0].customerId, c.customerId);
      const { sku } = await make.product();
      const { orderId } = await make.order(c.customerId, [[sku, 1]]);
      assert.equal((await app.admin.delete(`/customers/${c.customerId}`)).status, 409);
      await app.admin.delete(`/orders/${orderId}`);
      assert.equal((await app.admin.delete(`/customers/${c.customerId}`)).status, 204);
    });

    it('storage: lives in the shard of its region, protects its stock and capacity', async () => {
      const { sku } = await make.product();
      await make.storage('DHK', 'MAIN', { capacityUnits: 10 });
      await make.storage('KHL', 'MAIN');
      const list = (await app.admin.get('/storages')).body.items.map((s: any) => [s.storageId, s.shardId]);
      assert.deepEqual(list, [['DHK-MAIN', 0], ['KHL-MAIN', 1]]);

      const move = (mode: string, quantity: number) => app.admin.post('/stock/moves', { storageId: 'DHK-MAIN', sku, mode, quantity });
      assert.equal((await move('receive', 11)).status, 409);
      assert.equal((await move('receive', 10)).status, 200);
      assert.equal((await move('remove', 11)).status, 409);
      assert.equal((await move('receive', 0)).status, 400);
      assert.equal((await app.admin.put('/storages/DHK-MAIN', { name: 'x', capacityUnits: 9, pickPriority: 1 })).status, 409);
      assert.equal((await app.admin.delete('/storages/DHK-MAIN')).status, 409);
      await move('remove', 10);
      assert.equal((await app.admin.delete('/storages/DHK-MAIN')).status, 204);
    });

    it('parallel deliveries cannot overfill a storage', async () => {
      const { sku } = await make.product();
      await make.storage('DHK', 'MAIN', { capacityUnits: 10 });
      const all = await Promise.all(Array.from({ length: 6 }, () =>
        app.admin.post('/stock/moves', { storageId: 'DHK-MAIN', sku, mode: 'receive', quantity: 3 })));
      assert.equal(all.filter(r => r.status === 200).length, 3);
      assert.deepEqual(await make.stockOf(sku), { 'DHK-MAIN': [9, 0] });
    });
  });

  describe('orders and shipments', () => {
    it('keeps the price of the day, and can be edited and deleted while waiting', async () => {
      const a = await make.product({ unitPrice: 10.1 }), b = await make.product({ unitPrice: 2 });
      const c = await make.customer();
      const order = await make.order(c.customerId, [[a.sku, 3]], { note: 'ring twice' });
      assert.equal(order.total, 30.3);
      await app.admin.put(`/products/${a.sku}`, { name: 'A', category: 'x', unitPrice: 99, reorderPoint: 1 });
      assert.equal((await app.admin.get(`/orders/${order.orderId}`)).body.total, 30.3);

      const body = { customerId: c.customerId, priority: 'vip', lines: [{ sku: b.sku, quantity: 4 }], version: order.version };
      const edited = (await app.admin.put(`/orders/${order.orderId}`, body)).body;
      assert.deepEqual([edited.total, edited.units, edited.lines.length, edited.priority], [8, 4, 1, 'vip']);
      assert.equal((await app.admin.put(`/orders/${order.orderId}`, body)).status, 409);
      assert.equal((await app.admin.delete(`/orders/${order.orderId}`)).status, 204);
      assert.equal((await app.admin.get(`/orders/${order.orderId}`)).status, 404);
    });

    it('the same Idempotency-Key creates one order, even at the same moment', async () => {
      const { sku } = await make.product();
      const { customerId } = await make.customer();
      const body = { regionId: 'DHK', customerId, priority: 'standard', lines: [{ sku, quantity: 1 }] };
      const key = { 'idempotency-key': 'key-1' };
      const answers = await Promise.all([1, 2, 3].map(() => app.admin.post('/orders', body, key)));
      assert.deepEqual(answers.map(a => a.status).sort(), [200, 200, 201]);
      assert.equal(new Set(answers.map(a => a.body.orderId)).size, 1);
      const other = await app.admin.post('/orders', { ...body, lines: [{ sku, quantity: 2 }] }, key);
      assert.equal(other.body.error.code, 'IDEMPOTENCY_KEY_REUSED');
      const otherShard = await app.admin.post('/orders', { ...body, regionId: 'CTG' }, key);
      assert.equal(otherShard.body.error.code, 'IDEMPOTENCY_KEY_REUSED');
    });

    it('shipment: created → packed → shipped', async () => {
      const { sku } = await make.product();
      await make.storage('SYL', 'MAIN');
      await make.receive('SYL-MAIN', sku, 5);
      const { orderId } = await make.order((await make.customer()).customerId, [[sku, 2]], { regionId: 'SYL' });
      await app.admin.post(`/orders/${orderId}/allocate`);
      const list = async (q = '') => (await app.admin.get(`/shipments?orderId=${orderId}${q}`)).body;
      const { shipmentId, status, units } = (await list()).items[0];
      assert.deepEqual([status, units], ['created', 2]);
      assert.equal((await app.admin.post(`/shipments/${shipmentId}/pack`)).body.status, 'packed');
      assert.equal((await app.admin.post(`/shipments/${shipmentId}/pack`)).status, 409);
      await app.admin.post(`/orders/${orderId}/ship`);
      assert.equal((await list('&status=shipped&storageId=SYL-MAIN')).total, 1);
    });
  });

  it('monitoring shows which shard answered', async () => {
    await app.viewer.get('/orders?regionId=CTG');
    const { requests, shards } = (await app.viewer.get('/monitoring')).body;
    const entry = requests.find((r: any) => r.path === '/orders?regionId=CTG');
    const used = entry.databases.map((d: any) => d.database);
    assert.ok(used.includes('shard-1') && !used.includes('shard-0'), used.join());
    assert.deepEqual(shards.map((s: any) => [s.shardId, s.primary.up]), [[0, true], [1, true]]);
  });
});
