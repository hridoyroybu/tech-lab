// INTEGRATION — concurrency on a real PostgreSQL. Several transactions run
// at the same time on separate pool connections; row locks (SELECT … FOR
// UPDATE) must keep the data correct and must not deadlock.
import '../support/env';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { allocateOrder, getPostgresLabSummary, resetPostgresLab } from '../../../src/lib/postgres-lab';
import * as admin from '../../../src/lib/postgres-lab-admin';

closePoolAfterAll();

async function checksOk(): Promise<void> {
  for (const c of (await getPostgresLabSummary()).checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
}

/** Creates an order and returns its id (ORD-n from the message). */
async function order(customerId: string, lines: { sku: string; quantity: number }[]): Promise<string> {
  const msg = await admin.createOrder({ customerId, priority: 'standard', lines });
  return /ORD-\d+/.exec(msg)![0];
}

describe('concurrent allocation', () => {
  dbTest('two orders racing for the last kits: exactly one wins, stock is never oversold', async () => {
    // Repeat a few times: a race that only sometimes goes wrong must still be caught.
    for (let round = 0; round < 5; round++) {
      await resetPostgresLab();
      // 3 kits exist network-wide; each order wants 2.
      const a = await order('C-101', [{ sku: 'SKU-KIT-OPS', quantity: 2 }]);
      const b = await order('C-102', [{ sku: 'SKU-KIT-OPS', quantity: 2 }]);
      const results = await Promise.all([allocateOrder(a), allocateOrder(b)]);

      assert.deepEqual(results.map(r => r.status).sort(), ['allocated', 'backordered'], `round ${round}`);
      const [{ reserved }] = await sql<{ reserved: number }>(
        `SELECT SUM(reserved)::int AS reserved FROM postgres_lab.inventory WHERE sku = 'SKU-KIT-OPS'`);
      assert.equal(reserved, 2, `round ${round}: only the winner's 2 kits are reserved`);
      await checksOk();
    }
  });

  dbTest('orders that lock the same SKUs in opposite line order do not deadlock', async () => {
    // A lists laptop then dock; B lists dock then laptop. Without the fixed
    // (sku, storage) lock order these would deadlock and roll back.
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push(await order('C-101', [{ sku: 'SKU-LAP-14', quantity: 1 }, { sku: 'SKU-DCK-USB', quantity: 1 }]));
      ids.push(await order('C-102', [{ sku: 'SKU-DCK-USB', quantity: 1 }, { sku: 'SKU-LAP-14', quantity: 1 }]));
    }
    const results = await Promise.all(ids.map(id => allocateOrder(id)));
    for (const r of results) {
      assert.equal(r.status, 'allocated', `${r.orderId}: ${r.logs.at(-1)?.detail}`);
    }
    const [{ lap }] = await sql<{ lap: number }>(
      `SELECT SUM(reserved)::int AS lap FROM postgres_lab.inventory WHERE sku = 'SKU-LAP-14'`);
    assert.equal(lap, 10);
    await checksOk();
  });
});

describe('concurrent stock moves', () => {
  dbTest('parallel receipts into one storage never push it over capacity', async () => {
    // WH-SYL: capacity 900, holds 6. Ten receipts of 100 at once: only 8 fit.
    const results = await Promise.allSettled(Array.from({ length: 10 }, () =>
      admin.moveStock({ warehouseId: 'WH-SYL', sku: 'SKU-DCK-USB', mode: 'receive', quantity: 100 })));
    const ok = results.filter(r => r.status === 'fulfilled').length;
    assert.equal(ok, 8);
    for (const r of results) {
      if (r.status === 'rejected') assert.match((r.reason as Error).message, /capacity is 900/);
    }
    const [{ used }] = await sql<{ used: number }>(
      `SELECT SUM(on_hand)::int AS used FROM postgres_lab.inventory WHERE warehouse_id = 'WH-SYL'`);
    assert.equal(used, 806);
    await checksOk();
  });
});
