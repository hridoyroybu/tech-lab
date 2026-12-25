import { ViewColumn, ViewEntity } from 'typeorm';

// Heavy dashboard questions, answered inside the database as VIEWS (a saved
// query you can read like a table). Each shard answers for its own data and
// DashboardService adds the answers together.

const num = { from: (v: string | number | null) => Number(v ?? 0), to: (v: number) => v };

export const PIPELINE_SQL = `
-- Orders, units and money per status
SELECT status,
       COUNT(*)         AS orders,
       SUM(units)       AS units,
       SUM(total_cents) AS value_cents
FROM orders
GROUP BY status`;

@ViewEntity('v_order_pipeline', { expression: PIPELINE_SQL })
export class OrderPipelineView {
  @ViewColumn() status: string;
  @ViewColumn({ transformer: num }) orders: number;
  @ViewColumn({ transformer: num }) units: number;
  @ViewColumn({ name: 'value_cents', transformer: num }) valueCents: number;
}

export const FILL_RATE_SQL = `
-- Units customers ordered, and how many of them are reserved or shipped
SELECT COALESCE(SUM(l.quantity), 0)      AS ordered_units,
       COALESCE(SUM(l.allocated_qty), 0) AS covered_units
FROM order_lines l
JOIN orders o ON o.order_id = l.order_id
WHERE o.status <> 'cancelled'`;

@ViewEntity('v_fill_rate', { expression: FILL_RATE_SQL })
export class FillRateView {
  @ViewColumn({ name: 'ordered_units', transformer: num }) orderedUnits: number;
  @ViewColumn({ name: 'covered_units', transformer: num }) coveredUnits: number;
}

export const DAILY_ACTIVITY_SQL = `
-- Last 14 days, one row per day even when nothing happened
WITH days AS (
  SELECT d::date AS day
  FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') AS d
),
created AS (
  SELECT created_at::date AS day, COUNT(*) AS n
  FROM orders
  WHERE created_at >= CURRENT_DATE - 13
  GROUP BY 1
),
moves AS (
  SELECT created_at::date AS day,
         SUM(delta_on_hand)  FILTER (WHERE reason = 'receive') AS received,
         -SUM(delta_on_hand) FILTER (WHERE reason = 'ship')    AS shipped
  FROM stock_movements
  WHERE created_at >= CURRENT_DATE - 13
  GROUP BY 1
)
SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       COALESCE(c.n, 0)             AS orders_created,
       COALESCE(m.received, 0)      AS units_received,
       COALESCE(m.shipped, 0)       AS units_shipped
FROM days d
LEFT JOIN created c ON c.day = d.day
LEFT JOIN moves   m ON m.day = d.day`;

@ViewEntity('v_daily_activity', { expression: DAILY_ACTIVITY_SQL })
export class DailyActivityView {
  @ViewColumn() day: string;
  @ViewColumn({ name: 'orders_created', transformer: num }) ordersCreated: number;
  @ViewColumn({ name: 'units_received', transformer: num }) unitsReceived: number;
  @ViewColumn({ name: 'units_shipped', transformer: num }) unitsShipped: number;
}

export const PRODUCT_DEMAND_SQL = `
-- Per product: units that open orders still need, and units shipped lately
WITH demand AS (
  SELECT l.sku,
         SUM(l.quantity - l.allocated_qty) AS open_demand,
         COUNT(*)                          AS open_orders
  FROM orders o
  JOIN order_lines l ON l.order_id = o.order_id
  WHERE o.status IN ('pending', 'backordered')
  GROUP BY l.sku
),
usage AS (
  SELECT sku, -SUM(delta_on_hand) AS shipped_14d
  FROM stock_movements
  WHERE reason = 'ship' AND created_at >= now() - interval '14 days'
  GROUP BY sku
)
SELECT COALESCE(d.sku, u.sku)     AS sku,
       COALESCE(d.open_demand, 0) AS open_demand,
       COALESCE(d.open_orders, 0) AS open_orders,
       COALESCE(u.shipped_14d, 0) AS shipped_14d
FROM demand d
FULL JOIN usage u ON u.sku = d.sku`;

@ViewEntity('v_product_demand', { expression: PRODUCT_DEMAND_SQL })
export class ProductDemandView {
  @ViewColumn() sku: string;
  @ViewColumn({ name: 'open_demand', transformer: num }) openDemand: number;
  @ViewColumn({ name: 'open_orders', transformer: num }) openOrders: number;
  @ViewColumn({ name: 'shipped_14d', transformer: num }) shipped14d: number;
}

export const CUSTOMER_TOTALS_SQL = `
-- Order value per customer (cancelled orders are not counted)
SELECT customer_id,
       MAX(customer_name)    AS customer_name,
       MAX(customer_segment) AS segment,
       COUNT(*)              AS orders,
       SUM(total_cents)      AS value_cents,
       COALESCE(SUM(total_cents) FILTER (WHERE status = 'shipped'), 0) AS shipped_cents
FROM orders
WHERE status <> 'cancelled'
GROUP BY customer_id`;

@ViewEntity('v_customer_totals', { expression: CUSTOMER_TOTALS_SQL })
export class CustomerTotalsView {
  @ViewColumn({ name: 'customer_id' }) customerId: string;
  @ViewColumn({ name: 'customer_name' }) customerName: string;
  @ViewColumn() segment: string;
  @ViewColumn({ transformer: num }) orders: number;
  @ViewColumn({ name: 'value_cents', transformer: num }) valueCents: number;
  @ViewColumn({ name: 'shipped_cents', transformer: num }) shippedCents: number;
}

export const REPORT_VIEWS = {
  v_order_pipeline: PIPELINE_SQL,
  v_fill_rate: FILL_RATE_SQL,
  v_daily_activity: DAILY_ACTIVITY_SQL,
  v_product_demand: PRODUCT_DEMAND_SQL,
  v_customer_totals: CUSTOMER_TOTALS_SQL,
};
