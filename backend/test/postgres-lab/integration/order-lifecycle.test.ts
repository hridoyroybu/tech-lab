// INTEGRATION — order lifecycle on a real PostgreSQL:
// create → allocate (all-or-nothing) → ship / release / cancel → delete.
// After every step the lab's own consistency checks must still pass.
import '../support/env';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { LabError, allocateOrder, getPostgresLabSummary } from '../../../src/lib/postgres-lab';
import * as admin from '../../../src/lib/postgres-lab-admin';

closePoolAfterAll();

async function checksOk(): Promise<void> {
  for (const c of (await getPostgresLabSummary()).checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
}

async function status(orderId: string): Promise<string> {
  const [row] = await sql<{ status: string }>(`SELECT status FROM postgres_lab.orders WHERE order_id = $1`, [orderId]);
  return row?.status;
}

async function stock(warehouseId: string, sku: string): Promise<{ on_hand: number; reserved: number }> {
  const [row] = await sql<{ on_hand: number; reserved: number }>(
    `SELECT on_hand, reserved FROM postgres_lab.inventory WHERE warehouse_id = $1 AND sku = $2`, [warehouseId, sku]);
  return row;
}

async function held(orderId: string) {
  return sql(`SELECT line_no, sku, warehouse_id, quantity, status FROM postgres_lab.stock_reservations
              WHERE order_id = $1 ORDER BY line_no, warehouse_id`, [orderId]);
}

async function rejectsLab(p: Promise<unknown>, status: number, message: RegExp): Promise<void> {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof LabError, `expected LabError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.match(err.message, message);
    return true;
  });
}

describe('create and edit orders', () => {
  dbTest('create copies the current product price onto the line', async () => {
    const msg = await admin.createOrder({ customerId: 'C-102', priority: 'standard', orderDate: '2026-12-01',
      note: 'gift', lines: [{ sku: 'SKU-MON-27', quantity: 2 }, { sku: 'sku-mon-27', quantity: 1 }] });
    assert.equal(msg, 'Order ORD-9005 created with 1 line(s).');
    const [o] = await sql(`SELECT status, priority, order_date::text AS d, note FROM postgres_lab.orders WHERE order_id = 'ORD-9005'`);
    assert.deepEqual(o, { status: 'pending', priority: 'standard', d: '2026-12-01', note: 'gift' });
    const lines = await sql(`SELECT sku, quantity, unit_price::float AS p FROM postgres_lab.order_items WHERE order_id = 'ORD-9005'`);
    assert.deepEqual(lines, [{ sku: 'SKU-MON-27', quantity: 3, p: 310 }]);
  });

  dbTest('an unknown product rolls the whole order back', async () => {
    await rejectsLab(admin.createOrder({ customerId: 'C-102', priority: 'vip',
      lines: [{ sku: 'SKU-LAP-14', quantity: 1 }, { sku: 'SKU-NOPE', quantity: 1 }] }), 400, /Unknown product: SKU-NOPE\./);
    const [{ n }] = await sql<{ n: number }>('SELECT count(*)::int AS n FROM postgres_lab.orders');
    assert.equal(n, 4, 'no half-created order may remain');
  });

  dbTest('an unknown customer is 404', async () => {
    await rejectsLab(admin.createOrder({ customerId: 'C-999', priority: 'vip', lines: [{ sku: 'SKU-LAP-14', quantity: 1 }] }),
      404, /Customer C-999 not found/);
  });

  dbTest('a pending order can be edited; its lines are replaced', async () => {
    await admin.updateOrder('ORD-9003', { customerId: 'C-101', priority: 'expedite',
      lines: [{ sku: 'SKU-DCK-USB', quantity: 4 }] });
    const [o] = await sql(`SELECT customer_id, priority, order_date::text AS d FROM postgres_lab.orders WHERE order_id = 'ORD-9003'`);
    assert.deepEqual(o, { customer_id: 'C-101', priority: 'expedite', d: '2026-06-23' }); // date kept when not sent
    const lines = await sql(`SELECT line_no, sku, quantity FROM postgres_lab.order_items WHERE order_id = 'ORD-9003'`);
    assert.deepEqual(lines, [{ line_no: 1, sku: 'SKU-DCK-USB', quantity: 4 }]);
  });

  dbTest('an allocated order cannot be edited until released', async () => {
    await allocateOrder('ORD-9003');
    await rejectsLab(admin.updateOrder('ORD-9003', { customerId: 'C-102', priority: 'vip', lines: [{ sku: 'SKU-LAP-14', quantity: 1 }] }),
      409, /Order is allocated\. Release it first/);
  });
});

describe('allocate', () => {
  dbTest('reserves every line from the first-priority storage and creates a shipment', async () => {
    const r = await allocateOrder('ORD-9001');
    assert.equal(r.success, true);
    assert.equal(r.status, 'allocated');
    assert.deepEqual(r.logs.map(l => l.step), ['BEGIN', 'LOCK', 'RESERVE', 'RESERVE', 'RESERVE', 'SHIPMENT', 'COMMIT']);
    assert.equal(await status('ORD-9001'), 'allocated');
    assert.deepEqual(await held('ORD-9001'), [
      { line_no: 1, sku: 'SKU-LAP-14', warehouse_id: 'WH-DHK', quantity: 5, status: 'held' },
      { line_no: 2, sku: 'SKU-DCK-USB', warehouse_id: 'WH-DHK', quantity: 5, status: 'held' },
      { line_no: 3, sku: 'SKU-MON-27', warehouse_id: 'WH-DHK', quantity: 3, status: 'held' },
    ]);
    assert.deepEqual(await stock('WH-DHK', 'SKU-LAP-14'), { on_hand: 8, reserved: 5 });
    const ships = await sql(`SELECT shipment_id, status FROM postgres_lab.shipments WHERE order_id = 'ORD-9001'`);
    assert.deepEqual(ships, [{ shipment_id: 'SHP-ORD-9001-WH-DHK', status: 'created' }]);
    await checksOk();
  });

  dbTest('splits a line across storages when the first one runs short', async () => {
    // 6 monitors: WH-DHK has 4, then WH-CTG (priority 2)
    const r = await allocateOrder('ORD-9002');
    assert.equal(r.status, 'allocated');
    assert.deepEqual((await held('ORD-9002')).filter(h => h['sku'] === 'SKU-MON-27').map(h => [h['warehouse_id'], h['quantity']]),
      [['WH-CTG', 2], ['WH-DHK', 4]]);
    const ships = await sql(`SELECT warehouse_id FROM postgres_lab.shipments WHERE order_id = 'ORD-9002' ORDER BY 1`);
    assert.deepEqual(ships.map(s => s['warehouse_id']), ['WH-CTG', 'WH-DHK']);
    await checksOk();
  });

  dbTest('short stock → backordered, and nothing stays reserved (savepoint rollback)', async () => {
    // ORD-9004 line 1 needs 4 kits, only 3 exist; line 2 (laptops) would fit.
    const r = await allocateOrder('ORD-9004');
    assert.equal(r.success, false);
    assert.equal(r.status, 'backordered');
    assert.ok(r.logs.some(l => l.step === 'ROLLBACK TO SAVEPOINT'));
    assert.match(r.logs.find(l => l.step === 'BACKORDER')!.detail, /only 3 of SKU-KIT-OPS available, needs 4/);
    assert.equal(await status('ORD-9004'), 'backordered');
    assert.deepEqual(await held('ORD-9004'), []);
    const [{ reserved }] = await sql<{ reserved: number }>('SELECT SUM(reserved)::int AS reserved FROM postgres_lab.inventory');
    assert.equal(reserved, 0);
    await checksOk();
  });

  dbTest('a backordered order allocates once stock arrives', async () => {
    await allocateOrder('ORD-9004');
    await admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'receive', quantity: 1 });
    const r = await allocateOrder('ORD-9004');
    assert.equal(r.status, 'allocated');
    await checksOk();
  });

  dbTest('allocating twice is a no-op the second time', async () => {
    await allocateOrder('ORD-9003');
    const again = await allocateOrder('ORD-9003');
    assert.equal(again.success, false);
    assert.equal(again.status, 'allocated');
    assert.equal(again.logs.at(-1)!.step, 'SKIP');
    assert.deepEqual((await stock('WH-DHK', 'SKU-LAP-14')).reserved, 2, 'not reserved twice');
  });

  dbTest('an unknown order is 404', async () => {
    await rejectsLab(allocateOrder('ORD-0000'), 404, /Order ORD-0000 does not exist/);
  });
});

describe('ship, release, cancel, delete', () => {
  dbTest('ship: stock leaves, reservations and shipment become "shipped"', async () => {
    await allocateOrder('ORD-9003'); // 2 laptops + 1 dock from WH-DHK
    const r = await admin.shipOrder('ORD-9003');
    assert.equal(r.status, 'shipped');
    assert.deepEqual(await stock('WH-DHK', 'SKU-LAP-14'), { on_hand: 6, reserved: 0 });
    assert.deepEqual((await held('ORD-9003')).map(h => h['status']), ['shipped', 'shipped']);
    const [s] = await sql(`SELECT status FROM postgres_lab.shipments WHERE order_id = 'ORD-9003'`);
    assert.equal(s['status'], 'shipped');
    const moves = await sql(`SELECT sku, delta_on_hand, delta_reserved FROM postgres_lab.stock_movements
                             WHERE ref = 'ORD-9003' AND reason = 'ship' ORDER BY sku`);
    assert.deepEqual(moves, [
      { sku: 'SKU-DCK-USB', delta_on_hand: -1, delta_reserved: -1 },
      { sku: 'SKU-LAP-14', delta_on_hand: -2, delta_reserved: -2 },
    ]);
    await checksOk();
  });

  dbTest('only allocated orders can ship', async () => {
    const r = await admin.shipOrder('ORD-9003');
    assert.equal(r.success, false);
    assert.equal(await status('ORD-9003'), 'pending');
  });

  dbTest('release: stock is available again and the order is pending', async () => {
    await allocateOrder('ORD-9001');
    const r = await admin.releaseOrder('ORD-9001');
    assert.equal(r.status, 'pending');
    assert.deepEqual(await held('ORD-9001'), []);
    assert.deepEqual(await stock('WH-DHK', 'SKU-LAP-14'), { on_hand: 8, reserved: 0 });
    assert.equal((await sql(`SELECT 1 FROM postgres_lab.shipments WHERE order_id = 'ORD-9001'`)).length, 0);
    await checksOk();
  });

  dbTest('cancel: frees stock, keeps the rows for history; a shipped order cannot be cancelled', async () => {
    await allocateOrder('ORD-9001');
    const r = await admin.cancelOrder('ORD-9001');
    assert.equal(r.status, 'cancelled');
    assert.equal((await stock('WH-DHK', 'SKU-LAP-14')).reserved, 0);
    assert.equal((await sql(`SELECT 1 FROM postgres_lab.order_items WHERE order_id = 'ORD-9001'`)).length, 3);

    await allocateOrder('ORD-9003');
    await admin.shipOrder('ORD-9003');
    const no = await admin.cancelOrder('ORD-9003');
    assert.equal(no.success, false);
    assert.equal(await status('ORD-9003'), 'shipped');
    await checksOk();
  });

  dbTest('delete: allowed for pending/cancelled, refused for allocated/shipped', async () => {
    await allocateOrder('ORD-9001');
    await rejectsLab(admin.deleteOrder('ORD-9001'), 409, /Order is allocated/);
    assert.equal(await admin.deleteOrder('ORD-9002'), 'Order ORD-9002 deleted.');
    assert.equal((await sql(`SELECT 1 FROM postgres_lab.order_items WHERE order_id = 'ORD-9002'`)).length, 0, 'lines cascade');
    await admin.cancelOrder('ORD-9001');
    assert.equal(await admin.deleteOrder('ORD-9001'), 'Order ORD-9001 deleted.');
    await rejectsLab(admin.deleteOrder('ORD-9001'), 404, /not found/);
    await checksOk();
  });
});
