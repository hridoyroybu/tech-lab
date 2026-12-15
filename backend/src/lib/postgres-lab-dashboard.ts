import { Pool, PoolClient, QueryResult } from 'pg';
import { ensurePostgresLab, getPostgresLabPool } from './postgres-lab';

// ─────────────────────────────────────────────────────────────
// Operations dashboard for the PostgreSQL lab.
//
// Every widget is one SQL query. The same query text is sent to the UI
// (without the schema prefix) so the user can see exactly how each number
// is computed: FILTER aggregates, CTEs, generate_series, window functions.
// Plain-language "insights" are derived in TypeScript from those results.
// ─────────────────────────────────────────────────────────────

const PRIORITY_RANK = `CASE o.priority WHEN 'vip' THEN 1 WHEN 'expedite' THEN 2 ELSE 3 END`;

const SQL = {
  pipeline: `
-- Orders, units and money per status: a CTE per order, then GROUP BY status
WITH order_totals AS (
  SELECT o.order_id, o.status,
         SUM(oi.quantity) AS units,
         SUM(oi.quantity * oi.unit_price) AS value
  FROM postgres_lab.orders o
  JOIN postgres_lab.order_items oi ON oi.order_id = o.order_id
  GROUP BY o.order_id, o.status
)
SELECT status,
       COUNT(*)::int        AS orders,
       SUM(units)::int      AS units,
       SUM(value)::float    AS value
FROM order_totals
GROUP BY status`,

  fillRate: `
-- Fill rate: share of ordered units that are reserved or already shipped
SELECT COALESCE(SUM(oi.quantity), 0)::int AS ordered_units,
       COALESCE(SUM(r.covered), 0)::int  AS covered_units
FROM postgres_lab.order_items oi
JOIN postgres_lab.orders o ON o.order_id = oi.order_id AND o.status <> 'cancelled'
LEFT JOIN (
  SELECT order_id, line_no, SUM(quantity) AS covered
  FROM postgres_lab.stock_reservations          -- held + shipped
  GROUP BY order_id, line_no
) r ON r.order_id = oi.order_id AND r.line_no = oi.line_no`,

  storages: `
-- Storage utilisation and stock value per storage
SELECT w.warehouse_id, w.warehouse_name, w.capacity_units,
       COALESCE(SUM(i.on_hand), 0)::int                   AS on_hand,
       COALESCE(SUM(i.reserved), 0)::int                  AS reserved,
       COALESCE(SUM(i.on_hand * p.unit_price), 0)::float  AS stock_value
FROM postgres_lab.warehouses w
LEFT JOIN postgres_lab.inventory i ON i.warehouse_id = w.warehouse_id
LEFT JOIN postgres_lab.products  p ON p.sku = i.sku
GROUP BY w.warehouse_id
ORDER BY w.pick_priority, w.warehouse_id`,

  trend: `
-- Last 14 days, one row per day even when nothing happened (generate_series)
WITH days AS (
  SELECT d::date AS day
  FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') AS d
),
created AS (
  SELECT created_at::date AS day, COUNT(*) AS n
  FROM postgres_lab.orders
  WHERE created_at >= CURRENT_DATE - 13
  GROUP BY 1
),
moves AS (
  SELECT created_at::date AS day,
         SUM(delta_on_hand)  FILTER (WHERE reason = 'receive') AS received,
         -SUM(delta_on_hand) FILTER (WHERE reason = 'ship')    AS shipped
  FROM postgres_lab.stock_movements
  WHERE created_at >= CURRENT_DATE - 13
  GROUP BY 1
)
SELECT to_char(d.day, 'YYYY-MM-DD')       AS day,
       COALESCE(c.n, 0)::int              AS orders_created,
       COALESCE(m.received, 0)::int       AS units_received,
       COALESCE(m.shipped, 0)::int        AS units_shipped
FROM days d
LEFT JOIN created c ON c.day = d.day
LEFT JOIN moves   m ON m.day = d.day
ORDER BY d.day`,

  stockHealth: `
-- Per product: stock, unreserved open demand, and 14-day usage
WITH stock AS (
  SELECT p.sku, p.product_name, p.reorder_point, p.unit_price,
         COALESCE(SUM(i.on_hand), 0)  AS on_hand,
         COALESCE(SUM(i.reserved), 0) AS reserved
  FROM postgres_lab.products p
  LEFT JOIN postgres_lab.inventory i ON i.sku = p.sku
  GROUP BY p.sku
),
held AS (
  SELECT order_id, line_no, SUM(quantity) AS q
  FROM postgres_lab.stock_reservations
  WHERE status = 'held'
  GROUP BY order_id, line_no
),
demand AS (
  SELECT oi.sku,
         SUM(oi.quantity - COALESCE(h.q, 0)) AS open_demand,
         COUNT(DISTINCT oi.order_id)         AS open_orders
  FROM postgres_lab.order_items oi
  JOIN postgres_lab.orders o
    ON o.order_id = oi.order_id AND o.status IN ('pending', 'backordered')
  LEFT JOIN held h ON h.order_id = oi.order_id AND h.line_no = oi.line_no
  GROUP BY oi.sku
),
usage AS (
  SELECT sku, -SUM(delta_on_hand) AS shipped_14d
  FROM postgres_lab.stock_movements
  WHERE reason = 'ship' AND created_at >= now() - interval '14 days'
  GROUP BY sku
)
SELECT s.sku, s.product_name, s.reorder_point, s.unit_price::float,
       s.on_hand::int, s.reserved::int,
       (s.on_hand - s.reserved)::int          AS available,
       COALESCE(d.open_demand, 0)::int        AS open_demand,
       COALESCE(d.open_orders, 0)::int        AS open_orders,
       COALESCE(u.shipped_14d, 0)::int        AS shipped_14d
FROM stock s
LEFT JOIN demand d ON d.sku = s.sku
LEFT JOIN usage  u ON u.sku = s.sku
ORDER BY s.sku`,

  atRisk: `
-- Which open order lines can't be filled? Walk each SKU's queue in
-- allocation order with a running total (window function). A line is at
-- risk once the running total passes what is available.
WITH held AS (
  SELECT order_id, line_no, SUM(quantity) AS q
  FROM postgres_lab.stock_reservations
  WHERE status = 'held'
  GROUP BY order_id, line_no
),
open_lines AS (
  SELECT oi.order_id, oi.sku, o.priority, o.order_date, c.customer_name,
         oi.quantity - COALESCE(h.q, 0) AS need,
         ${PRIORITY_RANK} AS rank,
         SUM(oi.quantity * oi.unit_price) OVER (PARTITION BY oi.order_id) AS order_value
  FROM postgres_lab.order_items oi
  JOIN postgres_lab.orders o
    ON o.order_id = oi.order_id AND o.status IN ('pending', 'backordered')
  JOIN postgres_lab.customers c ON c.customer_id = o.customer_id
  LEFT JOIN held h ON h.order_id = oi.order_id AND h.line_no = oi.line_no
),
available AS (
  SELECT sku, SUM(on_hand - reserved) AS qty
  FROM postgres_lab.inventory
  GROUP BY sku
),
queue AS (
  SELECT l.*, COALESCE(a.qty, 0) AS available,
         SUM(l.need) OVER (
           PARTITION BY l.sku
           ORDER BY l.rank, l.order_date, l.order_id
           ROWS UNBOUNDED PRECEDING
         ) AS running_need
  FROM open_lines l
  LEFT JOIN available a ON a.sku = l.sku
  WHERE l.need > 0
)
SELECT order_id, sku, priority, customer_name, order_value::float,
       LEAST(need, running_need - available)::int AS short_units
FROM queue
WHERE running_need > available
ORDER BY rank, order_date, order_id`,

  customers: `
-- Top customers by order value (cancelled orders excluded)
SELECT c.customer_id, c.customer_name, c.segment,
       COUNT(DISTINCT o.order_id) FILTER (WHERE o.status <> 'cancelled')::int AS orders,
       COALESCE(SUM(oi.quantity * oi.unit_price)
                FILTER (WHERE o.status <> 'cancelled'), 0)::float               AS value,
       COALESCE(SUM(oi.quantity * oi.unit_price)
                FILTER (WHERE o.status = 'shipped'), 0)::float                  AS shipped_value
FROM postgres_lab.customers c
JOIN postgres_lab.orders o       ON o.customer_id = c.customer_id
JOIN postgres_lab.order_items oi ON oi.order_id = o.order_id
GROUP BY c.customer_id
ORDER BY value DESC
LIMIT 8`,
};

const STATUSES = ['pending', 'backordered', 'allocated', 'shipped', 'cancelled'] as const;

type Severity = 'critical' | 'warning' | 'info' | 'good';
export interface Insight { severity: Severity; title: string; detail: string; }

/** db defaults to the pool; tests pass one client inside a rolled-back transaction. */
export async function getPostgresLabDashboard(db: Pool | PoolClient = getPostgresLabPool()) {
  await ensurePostgresLab();
  const order = [SQL.pipeline, SQL.fillRate, SQL.storages, SQL.trend, SQL.stockHealth, SQL.atRisk, SQL.customers];
  // A pool runs the queries in parallel; a single client must run them one by one.
  const results = db instanceof Pool
    ? await Promise.all(order.map(q => db.query(q)))
    : await order.reduce<Promise<QueryResult[]>>(
        async (acc, q) => [...(await acc), await db.query(q)], Promise.resolve([]));
  const [pipeline, fill, storages, trend, health, risk, customers] = results;

  // ── order pipeline (always all five statuses, in lifecycle order) ──
  const byStatus = new Map(pipeline.rows.map(r => [r.status as string, r]));
  const pipelineRows = STATUSES.map(status => ({
    status,
    orders: Number(byStatus.get(status)?.orders ?? 0),
    units: Number(byStatus.get(status)?.units ?? 0),
    value: Number(byStatus.get(status)?.value ?? 0),
  }));
  const stat = (s: string) => pipelineRows.find(p => p.status === s)!;

  const orderedUnits = Number(fill.rows[0]?.ordered_units ?? 0);
  const coveredUnits = Number(fill.rows[0]?.covered_units ?? 0);

  const storageRows = storages.rows.map(r => {
    const capacity = Number(r.capacity_units);
    const onHand = Number(r.on_hand);
    return {
      warehouseId: r.warehouse_id as string,
      name: r.warehouse_name as string,
      capacity,
      onHand,
      reserved: Number(r.reserved),
      free: Math.max(0, onHand - Number(r.reserved)),
      usedPct: capacity ? Math.round((onHand / capacity) * 1000) / 10 : 0,
      stockValue: Number(r.stock_value),
    };
  });
  const stockValue = storageRows.reduce((n, s) => n + s.stockValue, 0);

  // ── stock health: status + suggested reorder quantity ──
  const healthRows = health.rows.map(r => {
    const available = Number(r.available);
    const openDemand = Number(r.open_demand);
    const reorderPoint = Number(r.reorder_point);
    const shipped14d = Number(r.shipped_14d);
    const net = available - openDemand;
    const dailyUsage = shipped14d / 14;
    const status: 'short' | 'reorder' | 'ok' = net < 0 ? 'short' : net <= reorderPoint ? 'reorder' : 'ok';
    // Order up to: cover open demand and get back to 2x the reorder point.
    const suggested = status === 'ok' ? 0 : Math.max(0, 2 * reorderPoint + openDemand - available);
    return {
      sku: r.sku as string,
      name: r.product_name as string,
      unitPrice: Number(r.unit_price),
      onHand: Number(r.on_hand),
      reserved: Number(r.reserved),
      available,
      openDemand,
      openOrders: Number(r.open_orders),
      net,
      reorderPoint,
      shipped14d,
      daysOfCover: dailyUsage > 0 ? Math.round((available / dailyUsage) * 10) / 10 : null,
      status,
      suggested,
    };
  });
  const rank = { short: 0, reorder: 1, ok: 2 };
  healthRows.sort((a, b) => rank[a.status] - rank[b.status] || a.net - b.net || a.sku.localeCompare(b.sku));

  // ── at-risk lines -> per SKU blockers and per order list ──
  const blockers = new Map<string, { sku: string; orders: number; shortUnits: number; valueAtRisk: number }>();
  const ordersAtRisk = new Map<string, { orderId: string; customer: string; priority: string; value: number; blockedBy: string[]; shortUnits: number }>();
  for (const r of risk.rows) {
    const b = blockers.get(r.sku) ?? { sku: r.sku, orders: 0, shortUnits: 0, valueAtRisk: 0 };
    b.orders += 1;
    b.shortUnits += Number(r.short_units);
    b.valueAtRisk += Number(r.order_value);
    blockers.set(r.sku, b);
    const o = ordersAtRisk.get(r.order_id) ?? {
      orderId: r.order_id, customer: r.customer_name, priority: r.priority,
      value: Number(r.order_value), blockedBy: [] as string[], shortUnits: 0,
    };
    o.blockedBy.push(r.sku);
    o.shortUnits += Number(r.short_units);
    ordersAtRisk.set(r.order_id, o);
  }
  const blockerRows = [...blockers.values()].sort((a, b) => b.valueAtRisk - a.valueAtRisk);
  const atRiskOrders = [...ordersAtRisk.values()];
  const valueAtRisk = atRiskOrders.reduce((n, o) => n + o.value, 0);

  const kpis = {
    openOrders: stat('pending').orders + stat('backordered').orders,
    openValue: stat('pending').value + stat('backordered').value,
    readyOrders: stat('allocated').orders,
    readyValue: stat('allocated').value,
    shippedOrders: stat('shipped').orders,
    shippedValue: stat('shipped').value,
    fillRatePct: orderedUnits ? Math.round((coveredUnits / orderedUnits) * 1000) / 10 : null,
    orderedUnits,
    coveredUnits,
    stockValue,
    atRiskOrders: atRiskOrders.length,
    valueAtRisk,
    productsNeedingAction: healthRows.filter(h => h.status !== 'ok').length,
  };

  return {
    generatedAt: new Date().toISOString(),
    kpis,
    pipeline: pipelineRows,
    storages: storageRows,
    trend: trend.rows.map(r => ({
      day: r.day as string,
      ordersCreated: Number(r.orders_created),
      unitsReceived: Number(r.units_received),
      unitsShipped: Number(r.units_shipped),
    })),
    stockHealth: healthRows,
    blockers: blockerRows,
    atRiskOrders,
    customers: customers.rows.map(r => ({
      customerId: r.customer_id as string,
      name: r.customer_name as string,
      segment: r.segment as string,
      orders: Number(r.orders),
      value: Number(r.value),
      shippedValue: Number(r.shipped_value),
    })),
    insights: buildInsights(kpis, storageRows, healthRows, blockerRows),
    sql: Object.fromEntries(
      Object.entries(SQL).map(([k, v]) => [k, v.trim().replace(/postgres_lab\./g, '')]),
    ) as Record<keyof typeof SQL, string>,
  };
}

function money(n: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
}

/** Turns the numbers into a short, ranked to-do list. */
function buildInsights(
  kpis: { readyOrders: number; readyValue: number; fillRatePct: number | null; stockValue: number; openOrders: number },
  storages: { warehouseId: string; usedPct: number; onHand: number; capacity: number; stockValue: number }[],
  health: { sku: string; status: string; net: number; suggested: number; daysOfCover: number | null; available: number }[],
  blockers: { sku: string; orders: number; shortUnits: number; valueAtRisk: number }[],
): Insight[] {
  const out: Insight[] = [];

  for (const b of blockers.slice(0, 3)) {
    out.push({
      severity: 'critical',
      title: `${b.sku} blocks ${b.orders} order${b.orders > 1 ? 's' : ''} worth ${money(b.valueAtRisk)}`,
      detail: `Receive at least ${b.shortUnits} unit(s) of ${b.sku} to fill every queued order for it.`,
    });
  }

  const reorder = health.filter(h => h.status === 'reorder');
  if (reorder.length) {
    out.push({
      severity: 'warning',
      title: `${reorder.length} product${reorder.length > 1 ? 's are' : ' is'} at or below the reorder point`,
      detail: reorder.slice(0, 4).map(h => `${h.sku} (order ${h.suggested})`).join(', ') + '.',
    });
  }

  const lowCover = health.filter(h => h.daysOfCover !== null && h.daysOfCover < 7 && h.available > 0);
  if (lowCover.length) {
    out.push({
      severity: 'warning',
      title: `${lowCover.length} product${lowCover.length > 1 ? 's' : ''} will run out within a week at the current shipping pace`,
      detail: lowCover.slice(0, 4).map(h => `${h.sku}: ${h.daysOfCover} days`).join(', ') + '.',
    });
  }

  for (const s of storages.filter(s => s.usedPct >= 85)) {
    out.push({
      severity: s.usedPct >= 100 ? 'critical' : 'warning',
      title: `${s.warehouseId} is ${s.usedPct}% full`,
      detail: `${s.onHand} of ${s.capacity} units used. New receipts there may be rejected; receive into another storage or raise capacity.`,
    });
  }

  if (kpis.readyOrders) {
    out.push({
      severity: 'info',
      title: `${kpis.readyOrders} order${kpis.readyOrders > 1 ? 's' : ''} (${money(kpis.readyValue)}) ready to ship`,
      detail: 'Stock is reserved. Shipping them turns reserved units into revenue and frees the reservation.',
    });
  }

  if (kpis.stockValue > 0 && storages.length > 1) {
    const top = [...storages].sort((a, b) => b.stockValue - a.stockValue)[0];
    const share = Math.round((top.stockValue / kpis.stockValue) * 100);
    if (share >= 60) {
      out.push({
        severity: 'info',
        title: `${share}% of stock value sits in ${top.warehouseId}`,
        detail: 'A single storage outage would block most fulfilment. Consider spreading fast-moving SKUs.',
      });
    }
  }

  if (!out.some(i => i.severity === 'critical' || i.severity === 'warning')) {
    out.unshift({
      severity: 'good',
      title: 'No shortages or stock alerts',
      detail: kpis.openOrders
        ? `All ${kpis.openOrders} open order(s) can be filled from current stock.`
        : 'There are no open orders waiting for stock.',
    });
  }
  return out;
}
