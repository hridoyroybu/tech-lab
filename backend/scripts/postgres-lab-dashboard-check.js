/* eslint-disable */
// Checks the PostgreSQL lab dashboard against the sample data WITHOUT
// touching the real lab tables: everything runs in one transaction that is
// rolled back at the end.
//
// Run (backend container must be up):
//   docker compose exec -T -w /app backend node -r ts-node/register/transpile-only - < backend/scripts/postgres-lab-dashboard-check.js
const lab = require('./src/lib/postgres-lab');
const { getPostgresLabDashboard } = require('./src/lib/postgres-lab-dashboard');

const SCENARIO = `
  SET LOCAL search_path = postgres_lab;
  -- spread order creation over the last days
  UPDATE orders SET created_at = now() - make_interval(days => (9005 - substr(order_id, 5)::int) * 2);
  -- ORD-9002 allocated
  UPDATE inventory SET reserved = 4 WHERE warehouse_id = 'WH-DHK' AND sku = 'SKU-MON-27';
  UPDATE inventory SET reserved = 2 WHERE warehouse_id = 'WH-CTG' AND sku = 'SKU-MON-27';
  UPDATE inventory SET reserved = 6 WHERE warehouse_id = 'WH-DHK' AND sku = 'SKU-DCK-USB';
  INSERT INTO stock_reservations (order_id, line_no, sku, warehouse_id, quantity, status) VALUES
    ('ORD-9002', 1, 'SKU-MON-27', 'WH-DHK', 4, 'held'),
    ('ORD-9002', 1, 'SKU-MON-27', 'WH-CTG', 2, 'held'),
    ('ORD-9002', 2, 'SKU-DCK-USB', 'WH-DHK', 6, 'held');
  UPDATE orders SET status = 'allocated' WHERE order_id = 'ORD-9002';
  -- ORD-9003 shipped 3 days ago
  UPDATE inventory SET on_hand = on_hand - 2 WHERE warehouse_id = 'WH-DHK' AND sku = 'SKU-LAP-14';
  UPDATE inventory SET on_hand = on_hand - 1 WHERE warehouse_id = 'WH-DHK' AND sku = 'SKU-DCK-USB';
  INSERT INTO stock_reservations (order_id, line_no, sku, warehouse_id, quantity, status) VALUES
    ('ORD-9003', 1, 'SKU-LAP-14', 'WH-DHK', 2, 'shipped'),
    ('ORD-9003', 2, 'SKU-DCK-USB', 'WH-DHK', 1, 'shipped');
  INSERT INTO stock_movements (warehouse_id, sku, reason, delta_on_hand, delta_reserved, ref, created_at) VALUES
    ('WH-DHK', 'SKU-LAP-14', 'ship', -2, -2, 'ORD-9003', now() - interval '3 days'),
    ('WH-DHK', 'SKU-DCK-USB', 'ship', -1, -1, 'ORD-9003', now() - interval '3 days'),
    ('WH-CTG', 'SKU-MON-27', 'receive', 5, 0, 'PO-1', now() - interval '6 days');
  UPDATE orders SET status = 'shipped' WHERE order_id = 'ORD-9003';
`;

(async () => {
  await lab.ensurePostgresLab();
  const pool = lab.getPostgresLabPool();
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await lab.loadSampleData(c);
    await c.query(SCENARIO);
    const d = await getPostgresLabDashboard(c);
    console.log('KPIs', JSON.stringify(d.kpis));
    console.log('pipeline', d.pipeline.map(p => `${p.status}:${p.orders} orders, ${p.value} USD`).join(' | '));
    console.log('storages', d.storages.map(s => `${s.warehouseId} ${s.onHand}/${s.capacity} reserved ${s.reserved} value ${s.stockValue}`).join(' | '));
    console.log('trend (non-zero days)', JSON.stringify(d.trend.filter(t => t.ordersCreated || t.unitsShipped || t.unitsReceived)));
    console.table(d.stockHealth.map(h => ({
      sku: h.sku, available: h.available, demand: h.openDemand, net: h.net,
      reorderPt: h.reorderPoint, cover: h.daysOfCover, status: h.status, order: h.suggested,
    })));
    console.log('blockers', JSON.stringify(d.blockers));
    console.log('orders at risk', JSON.stringify(d.atRiskOrders));
    console.log('customers', d.customers.map(x => `${x.name}: ${x.orders} orders, ${x.value} USD`).join(' | '));
    console.log('insights:');
    d.insights.forEach(i => console.log(`  [${i.severity}] ${i.title} -- ${i.detail}`));
  } finally {
    await c.query('ROLLBACK');
    c.release();
  }
  const after = await pool.query('SELECT count(*)::int AS n FROM postgres_lab.orders');
  console.log('real lab tables untouched; orders there now:', after.rows[0].n);
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
