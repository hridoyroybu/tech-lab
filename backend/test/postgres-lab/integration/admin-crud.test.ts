// INTEGRATION — storages, products, customers and stock moves on a real PostgreSQL.
import '../support/env';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { LabError, getPostgresLabSummary } from '../../../src/lib/postgres-lab';
import * as admin from '../../../src/lib/postgres-lab-admin';

closePoolAfterAll();

/** Expects a LabError with this status whose message matches. */
async function rejectsLab(p: Promise<unknown>, status: number, message: RegExp): Promise<void> {
  await assert.rejects(p, (err: unknown) => {
    assert.ok(err instanceof LabError, `expected LabError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.match(err.message, message);
    return true;
  });
}

/** Expects a raw Postgres error with this SQLSTATE (the route maps it to 4xx). */
async function rejectsPg(p: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(p, (err: unknown) => {
    assert.equal((err as { code?: string }).code, code);
    return true;
  });
}

async function checksOk(): Promise<void> {
  for (const c of (await getPostgresLabSummary()).checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
}

const newStorage = { warehouseId: 'wh-khl', name: 'Khulna Hub', region: 'Khulna', capacityUnits: 50, pickPriority: 4 };
const newProduct = { sku: 'sku-cam-hd', name: 'HD webcam', category: 'accessories', unitPrice: 59.999, reorderPoint: 3 };

describe('storages', () => {
  dbTest('create stores an upper-cased code', async () => {
    assert.equal(await admin.createWarehouse(newStorage), 'Storage WH-KHL created.');
    const [row] = await sql(`SELECT * FROM postgres_lab.warehouses WHERE warehouse_id = 'WH-KHL'`);
    assert.deepEqual(
      [row['warehouse_name'], row['region'], row['capacity_units'], row['pick_priority']],
      ['Khulna Hub', 'Khulna', 50, 4]);
  });

  dbTest('creating the same code twice is a unique violation (→ 409)', async () => {
    await rejectsPg(admin.createWarehouse({ ...newStorage, warehouseId: 'WH-DHK' }), '23505');
  });

  dbTest('update changes fields; capacity cannot go below stock on hand', async () => {
    await admin.updateWarehouse('WH-SYL', { name: 'Sylhet MF', region: 'Sylhet', capacityUnits: 6, pickPriority: 9 });
    const [row] = await sql(`SELECT warehouse_name, capacity_units FROM postgres_lab.warehouses WHERE warehouse_id = 'WH-SYL'`);
    assert.deepEqual(row, { warehouse_name: 'Sylhet MF', capacity_units: 6 });
    // WH-SYL holds 6 units
    await rejectsLab(admin.updateWarehouse('WH-SYL', { name: 'x', region: 'y', capacityUnits: 5, pickPriority: 1 }),
      409, /already holds 6 units/);
  });

  dbTest('update / delete of an unknown storage is 404', async () => {
    await rejectsLab(admin.updateWarehouse('WH-NONE', { name: 'x', region: 'y', capacityUnits: 5, pickPriority: 1 }), 404, /Storage WH-NONE not found/);
    await rejectsLab(admin.deleteWarehouse('WH-NONE'), 404, /not found/);
  });

  dbTest('delete is blocked while the storage holds stock', async () => {
    await rejectsLab(admin.deleteWarehouse('WH-DHK'), 409, /still holds stock/);
  });

  dbTest('delete is blocked when the storage has shipment history', async () => {
    const lab = await import('../../../src/lib/postgres-lab');
    await lab.allocateOrder('ORD-9003');   // reserves from WH-DHK → shipment row
    await admin.shipOrder('ORD-9003');
    // empty the storage so only the history blocks it
    for (const r of await sql<{ sku: string; on_hand: number }>(
      `SELECT sku, on_hand FROM postgres_lab.inventory WHERE warehouse_id = 'WH-DHK' AND on_hand > 0`)) {
      await admin.moveStock({ warehouseId: 'WH-DHK', sku: r.sku, mode: 'count', quantity: 0 });
    }
    await rejectsLab(admin.deleteWarehouse('WH-DHK'), 409, /kept for history/);
  });

  dbTest('an empty storage without history can be deleted', async () => {
    await admin.createWarehouse(newStorage);
    assert.equal(await admin.deleteWarehouse('wh-khl'), 'Storage WH-KHL deleted.');
    assert.equal((await sql(`SELECT 1 FROM postgres_lab.warehouses WHERE warehouse_id = 'WH-KHL'`)).length, 0);
  });
});

describe('products', () => {
  dbTest('create rounds the price to cents', async () => {
    await admin.createProduct(newProduct);
    const [row] = await sql(`SELECT unit_price::text AS price, reorder_point FROM postgres_lab.products WHERE sku = 'SKU-CAM-HD'`);
    assert.deepEqual(row, { price: '60.00', reorder_point: 3 });
  });

  dbTest('a price change does not touch existing order lines', async () => {
    const msg = await admin.updateProduct('SKU-LAP-14', { name: 'Laptop', category: 'devices', unitPrice: 999, reorderPoint: 4 });
    assert.match(msg, /Existing orders keep their old price/);
    const [line] = await sql(`SELECT unit_price::float AS p FROM postgres_lab.order_items WHERE order_id = 'ORD-9001' AND sku = 'SKU-LAP-14'`);
    assert.equal(line['p'], 980);
  });

  dbTest('delete is blocked when the product is on an order, or still in stock', async () => {
    await rejectsLab(admin.deleteProduct('SKU-LAP-14'), 409, /appears on orders/);
    await admin.createProduct(newProduct);
    await admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-CAM-HD', mode: 'receive', quantity: 2 });
    await rejectsLab(admin.deleteProduct('SKU-CAM-HD'), 409, /still has stock/);
  });

  dbTest('a product with an empty stock row can be deleted (the row goes too)', async () => {
    await admin.createProduct(newProduct);
    await admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-CAM-HD', mode: 'receive', quantity: 2 });
    await admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-CAM-HD', mode: 'remove', quantity: 2 });
    assert.equal(await admin.deleteProduct('SKU-CAM-HD'), 'Product SKU-CAM-HD deleted.');
    assert.equal((await sql(`SELECT 1 FROM postgres_lab.inventory WHERE sku = 'SKU-CAM-HD'`)).length, 0);
  });

  dbTest('update of an unknown product is 404', async () => {
    await rejectsLab(admin.updateProduct('SKU-NONE', { name: 'x', category: 'y', unitPrice: 1, reorderPoint: 0 }), 404, /Product SKU-NONE not found/);
  });
});

describe('customers', () => {
  const c = { name: 'Delta Labs', email: 'Ops@Delta.example', segment: 'business', city: 'Rajshahi' };

  dbTest('create gives the next C-number and lower-cases the email', async () => {
    assert.equal(await admin.createCustomer(c), 'Customer C-103 created.');
    const [row] = await sql(`SELECT email FROM postgres_lab.customers WHERE customer_id = 'C-103'`);
    assert.equal(row['email'], 'ops@delta.example');
  });

  dbTest('the same email twice is a unique violation (→ 409)', async () => {
    await rejectsPg(admin.createCustomer({ ...c, email: 'MIRA@example.com' }), '23505');
  });

  dbTest('a customer with orders cannot be deleted; one without can', async () => {
    await rejectsLab(admin.deleteCustomer('C-100'), 409, /has orders/);
    await admin.createCustomer(c);
    assert.equal(await admin.deleteCustomer('C-103'), 'Customer C-103 deleted.');
    await rejectsLab(admin.deleteCustomer('C-103'), 404, /not found/);
  });
});

describe('stock moves', () => {
  dbTest('receive, remove and count each write one ledger row', async () => {
    assert.equal(await admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'receive', quantity: 5, note: 'PO-77' }),
      'SKU-KIT-OPS at WH-SYL: 0 -> 5 on hand.');
    assert.match(await admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'remove', quantity: 1 }), /5 -> 4/);
    assert.match(await admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-KIT-OPS', mode: 'count', quantity: 7 }), /4 -> 7/);
    const moves = await sql(
      `SELECT reason, delta_on_hand, note FROM postgres_lab.stock_movements
       WHERE warehouse_id = 'WH-SYL' AND sku = 'SKU-KIT-OPS' ORDER BY movement_id`);
    assert.deepEqual(moves, [
      { reason: 'receive', delta_on_hand: 5, note: 'PO-77' },
      { reason: 'remove', delta_on_hand: -1, note: null },
      { reason: 'count', delta_on_hand: 3, note: null },
    ]);
    await checksOk();
  });

  dbTest('a count that matches the shelf changes nothing and logs nothing', async () => {
    const before = (await sql('SELECT count(*)::int AS n FROM postgres_lab.stock_movements'))[0]['n'];
    assert.match(await admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-LAP-14', mode: 'count', quantity: 8 }), /No change/);
    const after = (await sql('SELECT count(*)::int AS n FROM postgres_lab.stock_movements'))[0]['n'];
    assert.equal(after, before);
  });

  dbTest('reserved units can never be removed', async () => {
    const lab = await import('../../../src/lib/postgres-lab');
    await lab.allocateOrder('ORD-9003'); // reserves 2 laptops at WH-DHK
    await rejectsLab(admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-LAP-14', mode: 'count', quantity: 1 }),
      409, /2 unit\(s\) of SKU-LAP-14 at WH-DHK are reserved/);
    await checksOk();
  });

  dbTest('a storage can never go over capacity', async () => {
    // WH-SYL: capacity 900, holds 6
    await rejectsLab(admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'receive', quantity: 895 }),
      409, /would hold 901 units but its capacity is 900/);
    await admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'receive', quantity: 894 });
    await checksOk();
  });

  dbTest('removing more than on hand is refused with a clear message', async () => {
    // WH-SYL has 1 laptop and nothing reserved.
    await rejectsLab(admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-LAP-14', mode: 'remove', quantity: 2 }),
      409, /^Only 1 unit\(s\) of SKU-LAP-14 at WH-SYL; cannot remove 2\.$/);
    const [row] = await sql(`SELECT on_hand FROM postgres_lab.inventory WHERE warehouse_id = 'WH-SYL' AND sku = 'SKU-LAP-14'`);
    assert.equal(row['on_hand'], 1, 'the failed move must leave stock unchanged');
  });

  dbTest('the table rules are a backstop even if app code is bypassed', async () => {
    // reserved > on_hand → CHECK (23514); negative stock → CHECK; reservation for missing stock row → FK (23503)
    await rejectsPg(sql(`UPDATE postgres_lab.inventory SET reserved = on_hand + 1 WHERE warehouse_id = 'WH-SYL' AND sku = 'SKU-LAP-14'`), '23514');
    await rejectsPg(sql(`UPDATE postgres_lab.inventory SET on_hand = -1 WHERE warehouse_id = 'WH-SYL' AND sku = 'SKU-LAP-14'`), '23514');
    await rejectsPg(sql(
      `INSERT INTO postgres_lab.stock_reservations (order_id, line_no, sku, warehouse_id, quantity)
       VALUES ('ORD-9004', 1, 'SKU-KIT-OPS', 'WH-SYL', 1)`), '23503'); // WH-SYL stocks no kits
  });

  dbTest('unknown storage or product is 404', async () => {
    await rejectsLab(admin.moveStock({ warehouseId: 'WH-NONE', sku: 'SKU-LAP-14', mode: 'receive', quantity: 1 }), 404, /Storage WH-NONE/);
    await rejectsLab(admin.moveStock({ warehouseId: 'WH-DHK', sku: 'SKU-NONE', mode: 'receive', quantity: 1 }), 404, /Product SKU-NONE/);
  });
});
