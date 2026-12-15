// INTEGRATION — schema, sample data, summary and clear, on a real PostgreSQL.
import '../support/env';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { clearPostgresLab, getPostgresLabSummary, resetPostgresLab } from '../../../src/lib/postgres-lab';

closePoolAfterAll();

describe('sample data', () => {
  dbTest('loads the starter set into every table', async () => {
    const s = await getPostgresLabSummary();
    const rows = Object.fromEntries(s.counts.map(c => [c.table, c.rows]));
    assert.deepEqual(rows, {
      customers: 3,
      inventory: 11,
      order_items: 9,
      orders: 4,
      products: 4,
      shipments: 0,
      stock_movements: 11,      // one "opening" movement per stock row
      stock_reservations: 0,
      warehouses: 3,
    });
  });

  dbTest('summary lists storages by pick priority with used units', async () => {
    const s = await getPostgresLabSummary();
    assert.deepEqual(s.warehouses.map(w => [w.warehouseId, w.pickPriority, w.usedUnits, w.capacityUnits]), [
      ['WH-DHK', 1, 32, 4000],
      ['WH-CTG', 2, 19, 2500],
      ['WH-SYL', 3, 6, 900],
    ]);
  });

  dbTest('summary sorts orders: VIP first, then expedite, then standard', async () => {
    const s = await getPostgresLabSummary();
    assert.deepEqual(s.orders.map(o => o.orderId), ['ORD-9001', 'ORD-9004', 'ORD-9002', 'ORD-9003']);
    const o = s.orders.find(x => x.orderId === 'ORD-9001')!;
    assert.equal(o.totalAmount, 5 * 980 + 5 * 145 + 3 * 310);
    assert.equal(o.lines.length, 3);
    assert.equal(o.status, 'pending');
  });

  dbTest('summary reports the KIT shortage as a backorder risk', async () => {
    const s = await getPostgresLabSummary();
    // 4 kits ordered, only 3 in the whole network.
    assert.deepEqual(
      s.backorders.map((b: Record<string, unknown>) => [b['order_id'], b['sku'], b['requested'], b['available_network_wide']]),
      [['ORD-9004', 'SKU-KIT-OPS', 4, 3]],
    );
  });

  dbTest('all consistency checks pass on fresh data', async () => {
    const s = await getPostgresLabSummary();
    assert.equal(s.checks.length, 3);
    for (const c of s.checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
  });

  dbTest('reset is repeatable: loading twice gives the same data, not duplicates', async () => {
    await resetPostgresLab();
    await resetPostgresLab();
    const [{ n }] = await sql<{ n: number }>('SELECT count(*)::int AS n FROM postgres_lab.orders');
    assert.equal(n, 4);
  });
});

describe('clear all data', () => {
  dbTest('empties every table and restarts the id sequences', async () => {
    await clearPostgresLab();
    const s = await getPostgresLabSummary();
    for (const c of s.counts) assert.equal(c.rows, 0, `${c.table} should be empty`);
    for (const c of s.checks) assert.ok(c.ok, c.name);
    const [seq] = await sql<{ order: string; customer: string }>(
      `SELECT (SELECT last_value FROM postgres_lab.order_seq)::text AS order,
              (SELECT last_value FROM postgres_lab.customer_seq)::text AS customer`);
    assert.deepEqual(seq, { order: '1000', customer: '100' });
  });

  dbTest('the "initialized" marker stays, so samples do not come back on restart', async () => {
    await clearPostgresLab();
    const meta = await sql(`SELECT 1 FROM postgres_lab.lab_meta WHERE key = 'initialized'`);
    assert.equal(meta.length, 1);
  });
});
