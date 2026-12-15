// FUNCTIONAL (API) — every /api/postgres-lab endpoint over real HTTP,
// against a real PostgreSQL: status codes, error messages, response shape.
import '../support/env';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { buildLabApp } from '../support/app';

closePoolAfterAll();

const api = request(buildLabApp('user'));
const BASE = '/api/postgres-lab';

/** Every successful write answers { message, summary } with a fresh summary. */
function assertWriteShape(body: Record<string, unknown>): void {
  assert.equal(typeof body['message'], 'string');
  const summary = body['summary'] as Record<string, unknown>;
  for (const key of ['counts', 'orders', 'inventory', 'warehouses', 'products', 'customers', 'movements', 'checks', 'sql']) {
    assert.ok(key in summary, `summary.${key} missing`);
  }
}

describe('authentication (real token check)', () => {
  const secured = request(buildLabApp('real'));

  test('no token → 401 on every kind of endpoint', async () => {
    for (const [method, path] of [
      ['get', '/summary'], ['get', '/dashboard'], ['post', '/reset'], ['post', '/clear'],
      ['post', '/warehouses'], ['delete', '/products/SKU-LAP-14'], ['post', '/orders/ORD-9001/allocate'],
    ] as const) {
      const res = await secured[method](BASE + path);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${path}`);
      assert.deepEqual(res.body, { error: 'Unauthorized' });
    }
  });

  test('a forged / malformed token → 401 without leaking why', async () => {
    const res = await secured.get(BASE + '/summary').set('Authorization', 'Bearer not.a.jwt');
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, { error: 'Unauthorized' });
  });
});

describe('reads', () => {
  dbTest('GET /summary', async () => {
    const res = await api.get(BASE + '/summary').expect(200).expect('content-type', /json/);
    assert.equal(res.body.orders.length, 4);
    assert.equal(res.body.checks.every((c: { ok: boolean }) => c.ok), true);
  });

  dbTest('GET /dashboard', async () => {
    const res = await api.get(BASE + '/dashboard').expect(200);
    assert.equal(res.body.kpis.openOrders, 4);
    assert.equal(res.body.pipeline.length, 5);
    assert.ok(Date.parse(res.body.generatedAt));
  });
});

describe('reset and clear', () => {
  dbTest('POST /clear then POST /reset', async () => {
    const cleared = await api.post(BASE + '/clear').expect(200);
    assert.equal(cleared.body.message, 'All data cleared.');
    assert.equal(cleared.body.summary.orders.length, 0);
    const reset = await api.post(BASE + '/reset').expect(200);
    assert.equal(reset.body.message, 'Sample data loaded.');
    assert.equal(reset.body.summary.orders.length, 4);
  });
});

describe('storages', () => {
  const body = { warehouseId: 'WH-KHL', name: 'Khulna Hub', region: 'Khulna', capacityUnits: 50, pickPriority: 4 };

  dbTest('POST / PUT / DELETE happy path', async () => {
    const created = await api.post(BASE + '/warehouses').send(body).expect(200);
    assertWriteShape(created.body);
    assert.equal(created.body.message, 'Storage WH-KHL created.');
    assert.ok(created.body.summary.warehouses.some((w: { warehouseId: string }) => w.warehouseId === 'WH-KHL'));

    const updated = await api.put(BASE + '/warehouses/WH-KHL').send({ ...body, name: 'Khulna' }).expect(200);
    assert.equal(updated.body.message, 'Storage WH-KHL updated.');

    const deleted = await api.delete(BASE + '/warehouses/WH-KHL').expect(200);
    assert.equal(deleted.body.message, 'Storage WH-KHL deleted.');
  });

  dbTest('400 on invalid input, with the message the UI shows', async () => {
    const res = await api.post(BASE + '/warehouses').send({ ...body, warehouseId: 'x' }).expect(400);
    assert.match(res.body.error, /Storage code must be 2-24 characters/);
    const noBody = await api.post(BASE + '/warehouses').expect(400);
    assert.match(noBody.body.error, /Storage code/);
  });

  dbTest('409 on a duplicate code (Postgres unique violation mapped)', async () => {
    const res = await api.post(BASE + '/warehouses').send({ ...body, warehouseId: 'WH-DHK' }).expect(409);
    assert.match(res.body.error, /^Already exists\./);
  });

  dbTest('409 when deleting a storage that still holds stock; 404 when unknown', async () => {
    assert.match((await api.delete(BASE + '/warehouses/WH-DHK').expect(409)).body.error, /still holds stock/);
    assert.match((await api.delete(BASE + '/warehouses/WH-NONE').expect(404)).body.error, /not found/);
  });
});

describe('products and customers', () => {
  dbTest('product create / update / blocked delete', async () => {
    await api.post(BASE + '/products')
      .send({ sku: 'SKU-CAM', name: 'Webcam', category: 'accessories', unitPrice: 59, reorderPoint: 2 }).expect(200);
    const upd = await api.put(BASE + '/products/SKU-CAM')
      .send({ name: 'Webcam HD', category: 'accessories', unitPrice: 64, reorderPoint: 2 }).expect(200);
    assert.match(upd.body.message, /Existing orders keep their old price/);
    assert.match((await api.delete(BASE + '/products/SKU-LAP-14').expect(409)).body.error, /appears on orders/);
    assert.match((await api.post(BASE + '/products').send({ sku: 'SKU-X1', name: 'x', category: 'c', unitPrice: -1, reorderPoint: 0 })
      .expect(400)).body.error, /Unit price must be between 0 and 1,000,000/);
  });

  dbTest('customer create / update / delete, and duplicate email → 409', async () => {
    const c = { name: 'Delta Labs', email: 'ops@delta.example', segment: 'business', city: 'Rajshahi' };
    assert.equal((await api.post(BASE + '/customers').send(c).expect(200)).body.message, 'Customer C-103 created.');
    await api.put(BASE + '/customers/C-103').send({ ...c, city: 'Khulna' }).expect(200);
    assert.match((await api.post(BASE + '/customers').send(c).expect(409)).body.error, /Already exists/);
    assert.match((await api.post(BASE + '/customers').send({ ...c, email: 'nope' }).expect(400)).body.error, /Email is not valid/);
    assert.match((await api.delete(BASE + '/customers/C-100').expect(409)).body.error, /has orders/);
    await api.delete(BASE + '/customers/C-103').expect(200);
    await api.put(BASE + '/customers/C-103').send(c).expect(404);
  });
});

describe('stock', () => {
  dbTest('POST /stock receive, then refusals with clear messages', async () => {
    const ok = await api.post(BASE + '/stock')
      .send({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'receive', quantity: 2, note: 'PO-1' }).expect(200);
    assert.equal(ok.body.message, 'SKU-KIT-OPS at WH-SYL: 0 -> 2 on hand.');
    assert.match((await api.post(BASE + '/stock')
      .send({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'remove', quantity: 5 }).expect(409)).body.error, /cannot remove 5/);
    assert.match((await api.post(BASE + '/stock')
      .send({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'steal', quantity: 1 }).expect(400)).body.error, /Mode must be one of/);
    assert.match((await api.post(BASE + '/stock')
      .send({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'receive', quantity: 5000 }).expect(409)).body.error, /capacity is 900/);
  });
});

describe('orders', () => {
  dbTest('create → allocate → ship returns transaction logs and a fresh summary', async () => {
    const created = await api.post(BASE + '/orders')
      .send({ customerId: 'C-102', priority: 'vip', lines: [{ sku: 'SKU-MON-27', quantity: 2 }] }).expect(200);
    assert.equal(created.body.message, 'Order ORD-9005 created with 1 line(s).');

    const alloc = await api.post(BASE + '/orders/ORD-9005/allocate').expect(200);
    assert.equal(alloc.body.result.success, true);
    assert.equal(alloc.body.result.status, 'allocated');
    assert.ok(Array.isArray(alloc.body.result.logs));
    assert.equal(alloc.body.summary.orders.find((o: { orderId: string }) => o.orderId === 'ORD-9005').status, 'allocated');

    const ship = await api.post(BASE + '/orders/ORD-9005/ship').expect(200);
    assert.equal(ship.body.result.status, 'shipped');
  });

  dbTest('a short order comes back 200 with success=false and status backordered', async () => {
    const res = await api.post(BASE + '/orders/ORD-9004/allocate').expect(200);
    assert.equal(res.body.result.success, false);
    assert.equal(res.body.result.status, 'backordered');
  });

  dbTest('release and cancel', async () => {
    await api.post(BASE + '/orders/ORD-9001/allocate').expect(200);
    assert.equal((await api.post(BASE + '/orders/ORD-9001/release').expect(200)).body.result.status, 'pending');
    assert.equal((await api.post(BASE + '/orders/ORD-9001/cancel').expect(200)).body.result.status, 'cancelled');
  });

  dbTest('edit and delete rules', async () => {
    await api.put(BASE + '/orders/ORD-9003')
      .send({ customerId: 'C-102', priority: 'standard', lines: [{ sku: 'SKU-DCK-USB', quantity: 2 }] }).expect(200);
    await api.post(BASE + '/orders/ORD-9003/allocate').expect(200);
    assert.match((await api.delete(BASE + '/orders/ORD-9003').expect(409)).body.error, /Order is allocated/);
    assert.equal((await api.delete(BASE + '/orders/ORD-9002').expect(200)).body.message, 'Order ORD-9002 deleted.');
  });

  dbTest('400 / 404 errors', async () => {
    assert.match((await api.post(BASE + '/orders').send({ customerId: 'C-100', priority: 'vip', lines: [] })
      .expect(400)).body.error, /at least one line/);
    assert.match((await api.post(BASE + '/orders').send({ customerId: 'C-100', priority: 'urgent', lines: [{ sku: 'SKU-LAP-14', quantity: 1 }] })
      .expect(400)).body.error, /Priority must be one of/);
    assert.match((await api.post(BASE + '/orders').send({ customerId: 'C-999', priority: 'vip', lines: [{ sku: 'SKU-LAP-14', quantity: 1 }] })
      .expect(404)).body.error, /Customer C-999 not found/);
    assert.match((await api.post(BASE + '/orders/ORD-0000/allocate').expect(404)).body.error, /does not exist/);
  });

  dbTest('an impossible date (2026-02-30) is a 400, not a hang or crash', async () => {
    const res = await api.post(BASE + '/orders')
      .send({ customerId: 'C-100', priority: 'vip', orderDate: '2026-02-30', lines: [{ sku: 'SKU-LAP-14', quantity: 1 }] })
      .timeout(5000)
      .expect(400);
    assert.match(res.body.error, /Order date must look like/);
  });

  dbTest('the old /allocate/:orderId path still works', async () => {
    const res = await api.post(BASE + '/allocate/ORD-9003').expect(200);
    assert.equal(res.body.result.status, 'allocated');
  });
});

describe('unexpected errors', () => {
  dbTest('an unmapped database error → 500 response (no hang), and the server keeps serving', async () => {
    // Hide the stock ledger table for one request: the insert fails with
    // 42P01 (undefined_table), which is not a known rule → must become a 500.
    await sql('ALTER TABLE postgres_lab.stock_movements RENAME TO stock_movements_hidden');
    try {
      const res = await api.post(BASE + '/stock')
        .send({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'receive', quantity: 1 })
        .timeout(5000);
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { error: 'Internal Server Error' });
    } finally {
      await sql('ALTER TABLE postgres_lab.stock_movements_hidden RENAME TO stock_movements');
    }
    await api.get(BASE + '/summary').expect(200);
  });
});
