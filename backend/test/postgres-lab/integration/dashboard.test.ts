// INTEGRATION — operations dashboard numbers on a real PostgreSQL.
// Replaces the manual scripts/postgres-lab-dashboard-check.js with asserted values.
import '../support/env';
import { describe } from 'node:test';
import assert from 'node:assert/strict';
import { closePoolAfterAll, dbTest, sql } from '../support/db';
import { allocateOrder, getPostgresLabPool, loadSampleData } from '../../../src/lib/postgres-lab';
import { shipOrder } from '../../../src/lib/postgres-lab-admin';
import { getPostgresLabDashboard } from '../../../src/lib/postgres-lab-dashboard';

closePoolAfterAll();

// Sample data: 4 pending orders worth 980*5+145*5+310*3 + 310*6+145*6 + 980*2+145 + 1250*4+980*4.
const OPEN_VALUE = 6555 + 2730 + 2105 + 8920;
// Stock value: every stock row on_hand × unit price.
const STOCK_VALUE = 14190 + 7850 + 2035;

describe('dashboard on sample data', () => {
  dbTest('KPIs', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(d.kpis, {
      openOrders: 4,
      openValue: OPEN_VALUE,
      readyOrders: 0,
      readyValue: 0,
      shippedOrders: 0,
      shippedValue: 0,
      fillRatePct: 0,
      orderedUnits: 36,
      coveredUnits: 0,
      stockValue: STOCK_VALUE,
      atRiskOrders: 1,
      valueAtRisk: 8920,
      productsNeedingAction: 2,
    });
  });

  dbTest('pipeline always lists all five statuses in lifecycle order', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(d.pipeline, [
      { status: 'pending', orders: 4, units: 36, value: OPEN_VALUE },
      { status: 'backordered', orders: 0, units: 0, value: 0 },
      { status: 'allocated', orders: 0, units: 0, value: 0 },
      { status: 'shipped', orders: 0, units: 0, value: 0 },
      { status: 'cancelled', orders: 0, units: 0, value: 0 },
    ]);
  });

  dbTest('stock health: kits are short, laptops need a reorder, with suggested quantities', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(d.stockHealth.map(h => [h.sku, h.status, h.available, h.openDemand, h.net, h.suggested]), [
      ['SKU-KIT-OPS', 'short', 3, 4, -1, 5],     // 2×2 + 4 − 3
      ['SKU-LAP-14', 'reorder', 12, 11, 1, 7],   // 2×4 + 11 − 12
      ['SKU-MON-27', 'ok', 15, 9, 6, 0],         // same status → lowest net first
      ['SKU-DCK-USB', 'ok', 27, 12, 15, 0],
    ]);
  });

  dbTest('at-risk orders come from the running-total window query', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(d.blockers, [{ sku: 'SKU-KIT-OPS', orders: 1, shortUnits: 1, valueAtRisk: 8920 }]);
    assert.deepEqual(d.atRiskOrders, [{
      orderId: 'ORD-9004', customer: 'Northwind Clinics', priority: 'vip', value: 8920, blockedBy: ['SKU-KIT-OPS'], shortUnits: 1,
    }]);
    assert.ok(d.insights.some(i => i.severity === 'critical'), 'a shortage should raise a critical insight');
  });

  dbTest('storages, customers and the 14-day trend', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(d.storages.map(s => [s.warehouseId, s.onHand, s.usedPct, s.stockValue]), [
      ['WH-DHK', 32, 0.8, 14190], ['WH-CTG', 19, 0.8, 7850], ['WH-SYL', 6, 0.7, 2035],
    ]);
    assert.deepEqual(d.customers[0], {
      customerId: 'C-100', name: 'Northwind Clinics', segment: 'enterprise', orders: 2, value: 15475, shippedValue: 0,
    });
    assert.equal(d.trend.length, 14);
    assert.equal(d.trend.at(-1)!.ordersCreated, 4, 'sample orders are created "today"');
  });

  dbTest('every widget ships its SQL without the schema prefix', async () => {
    const d = await getPostgresLabDashboard();
    assert.deepEqual(Object.keys(d.sql).sort(), ['atRisk', 'customers', 'fillRate', 'pipeline', 'stockHealth', 'storages', 'trend']);
    for (const q of Object.values(d.sql)) assert.ok(!q.includes('postgres_lab.'), q.slice(0, 60));
  });
});

describe('dashboard after activity', () => {
  dbTest('allocate + ship moves value from open to shipped and raises the fill rate', async () => {
    await allocateOrder('ORD-9001');
    await shipOrder('ORD-9001');
    const d = await getPostgresLabDashboard();
    assert.equal(d.kpis.shippedOrders, 1);
    assert.equal(d.kpis.shippedValue, 6555);
    assert.equal(d.kpis.openOrders, 3);
    assert.equal(d.kpis.coveredUnits, 13);
    assert.equal(d.kpis.fillRatePct, 36.1);       // 13 / 36
    assert.equal(d.trend.at(-1)!.unitsShipped, 13);
  });

  dbTest('runs inside a caller transaction and leaves real tables untouched', async () => {
    const client = await getPostgresLabPool().connect();
    try {
      await client.query('BEGIN');
      await loadSampleData(client);
      await client.query(`UPDATE postgres_lab.orders SET status = 'shipped' WHERE order_id = 'ORD-9003'`);
      const d = await getPostgresLabDashboard(client);
      assert.equal(d.kpis.shippedOrders, 1);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    const [row] = await sql(`SELECT status FROM postgres_lab.orders WHERE order_id = 'ORD-9003'`);
    assert.equal(row['status'], 'pending');
  });
});
