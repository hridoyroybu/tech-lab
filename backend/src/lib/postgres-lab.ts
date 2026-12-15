import { Pool, PoolClient } from 'pg';
import { config } from '../config';
// LabError lives in a dependency-free module so unit tests can load it.
import { LabError } from './postgres-lab-errors';

// ─────────────────────────────────────────────────────────────
// PostgreSQL Fulfillment Lab
//
// A small but real order-fulfillment database. Everything (storages,
// products, stock, customers, orders) is created by the user from the
// Admin and Orders sections of the page. "Load sample data" only fills
// the same tables with a starter set.
//
// The write side (admin CRUD, stock moves, order lifecycle) lives in
// postgres-lab-admin.ts. This file owns the pool, schema, sample data,
// the read-side summary and order allocation.
// ─────────────────────────────────────────────────────────────

export interface TableCount {
  table: string;
  rows: number;
}

export interface OrderLine {
  lineNo: number;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  reserved: number;
  shipped: number;
}

export interface LabOrder {
  orderId: string;
  customerId: string;
  customer: string;
  segment: string;
  status: string;
  priority: string;
  orderDate: string;
  note: string | null;
  totalAmount: number;
  lines: OrderLine[];
}

export interface InventoryRow {
  warehouseId: string;
  warehouseName: string;
  sku: string;
  productName: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
}

export interface WarehouseRow {
  warehouseId: string;
  name: string;
  region: string;
  capacityUnits: number;
  pickPriority: number;
  usedUnits: number;
  skuCount: number;
}

export interface ProductRow {
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  reorderPoint: number;
  onHand: number;
  reserved: number;
}

export interface CustomerRow {
  customerId: string;
  name: string;
  email: string;
  segment: string;
  city: string;
  orderCount: number;
}

export interface MovementRow {
  id: number;
  at: string;
  warehouseId: string;
  sku: string;
  reason: string;
  deltaOnHand: number;
  deltaReserved: number;
  ref: string | null;
  note: string | null;
}

export interface ConsistencyCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Relationship {
  from: string;
  to: string;
  type: string;
  note: string;
}

export interface AllocationLog {
  step: string;
  detail: string;
  sql?: string;
}

export interface AllocationResult {
  success: boolean;
  orderId: string;
  status: string;
  logs: AllocationLog[];
}

/** An error whose message is safe and useful to show in the UI (re-exported for existing callers). */
export { LabError };

const pool = new Pool({
  connectionString: config.POSTGRES_LAB_DATABASE_URL,
  max: 6,
});

let initialized: Promise<void> | null = null;

export function getPostgresLabPool(): Pool {
  return pool;
}

export async function ensurePostgresLab(): Promise<void> {
  initialized ??= initialize();
  return initialized;
}

/** Runs fn inside one transaction on a dedicated client. */
export async function withLabTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensurePostgresLab();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function initialize(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await createSchema(client);
    await seedOnFirstRun(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    initialized = null;
    throw err;
  } finally {
    client.release();
  }
}

async function createSchema(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE SCHEMA IF NOT EXISTS postgres_lab;

    CREATE TABLE IF NOT EXISTS postgres_lab.lab_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.customers (
      customer_id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      segment TEXT NOT NULL CHECK (segment IN ('consumer', 'business', 'enterprise')),
      city TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.warehouses (
      warehouse_id TEXT PRIMARY KEY,
      warehouse_name TEXT NOT NULL,
      region TEXT NOT NULL,
      capacity_units INTEGER NOT NULL CHECK (capacity_units > 0)
    );
    -- Lower number = picked first during allocation (was hardcoded before).
    ALTER TABLE postgres_lab.warehouses
      ADD COLUMN IF NOT EXISTS pick_priority INTEGER NOT NULL DEFAULT 100;

    CREATE TABLE IF NOT EXISTS postgres_lab.products (
      sku TEXT PRIMARY KEY,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
      reorder_point INTEGER NOT NULL CHECK (reorder_point >= 0)
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.inventory (
      warehouse_id TEXT NOT NULL REFERENCES postgres_lab.warehouses(warehouse_id),
      sku TEXT NOT NULL REFERENCES postgres_lab.products(sku),
      on_hand INTEGER NOT NULL CHECK (on_hand >= 0),
      reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
      PRIMARY KEY (warehouse_id, sku),
      CHECK (reserved <= on_hand)
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.orders (
      order_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES postgres_lab.customers(customer_id),
      status TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('standard', 'expedite', 'vip')),
      order_date DATE NOT NULL
    );
    ALTER TABLE postgres_lab.orders ADD COLUMN IF NOT EXISTS note TEXT;
    ALTER TABLE postgres_lab.orders
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
    ALTER TABLE postgres_lab.orders DROP CONSTRAINT IF EXISTS orders_status_check;
    ALTER TABLE postgres_lab.orders ADD CONSTRAINT orders_status_check
      CHECK (status IN ('pending', 'allocated', 'backordered', 'shipped', 'cancelled'));

    CREATE TABLE IF NOT EXISTS postgres_lab.order_items (
      order_id TEXT NOT NULL REFERENCES postgres_lab.orders(order_id) ON DELETE CASCADE,
      line_no INTEGER NOT NULL CHECK (line_no > 0),
      sku TEXT NOT NULL REFERENCES postgres_lab.products(sku),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
      PRIMARY KEY (order_id, line_no),
      UNIQUE (order_id, line_no, sku),
      UNIQUE (order_id, sku)
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.shipments (
      shipment_id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES postgres_lab.orders(order_id),
      warehouse_id TEXT NOT NULL REFERENCES postgres_lab.warehouses(warehouse_id),
      status TEXT NOT NULL CHECK (status IN ('created', 'packed', 'shipped')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (order_id, warehouse_id)
    );

    CREATE TABLE IF NOT EXISTS postgres_lab.stock_reservations (
      order_id TEXT NOT NULL,
      line_no INTEGER NOT NULL,
      sku TEXT NOT NULL,
      warehouse_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      reserved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (order_id, line_no, warehouse_id),
      FOREIGN KEY (order_id, line_no, sku)
        REFERENCES postgres_lab.order_items(order_id, line_no, sku)
        ON DELETE CASCADE,
      FOREIGN KEY (warehouse_id, sku)
        REFERENCES postgres_lab.inventory(warehouse_id, sku)
    );
    -- held = still counted in inventory.reserved; shipped = left the building.
    ALTER TABLE postgres_lab.stock_reservations
      ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'held'
      CHECK (status IN ('held', 'shipped'));

    -- Append-only stock ledger. No foreign keys on purpose: history must
    -- survive even if a product or storage is deleted later.
    CREATE TABLE IF NOT EXISTS postgres_lab.stock_movements (
      movement_id BIGSERIAL PRIMARY KEY,
      warehouse_id TEXT NOT NULL,
      sku TEXT NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN
        ('opening', 'receive', 'remove', 'count', 'reserve', 'release', 'ship')),
      delta_on_hand INTEGER NOT NULL DEFAULT 0,
      delta_reserved INTEGER NOT NULL DEFAULT 0,
      ref TEXT,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE SEQUENCE IF NOT EXISTS postgres_lab.order_seq START 9100;
    CREATE SEQUENCE IF NOT EXISTS postgres_lab.customer_seq START 200;

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_orders_status_priority
      ON postgres_lab.orders(status, priority, order_date);

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_inventory_available
      ON postgres_lab.inventory(sku, warehouse_id)
      WHERE on_hand > reserved;

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_reservations_order
      ON postgres_lab.stock_reservations(order_id, line_no);

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_movements_recent
      ON postgres_lab.stock_movements(created_at DESC);
  `);
}

/**
 * Loads the sample data exactly once per database. After that the user owns
 * the data: clearing everything must not bring the samples back on restart.
 */
async function seedOnFirstRun(client: PoolClient): Promise<void> {
  const meta = await client.query(`SELECT 1 FROM postgres_lab.lab_meta WHERE key = 'initialized'`);
  if (meta.rowCount) return;
  const existing = await client.query('SELECT 1 FROM postgres_lab.customers LIMIT 1');
  if (!existing.rowCount) await loadSampleData(client);
  await client.query(
    `INSERT INTO postgres_lab.lab_meta (key, value) VALUES ('initialized', now()::text)
     ON CONFLICT (key) DO NOTHING`,
  );
}

const ALL_TABLES = `
  postgres_lab.stock_movements,
  postgres_lab.stock_reservations,
  postgres_lab.shipments,
  postgres_lab.order_items,
  postgres_lab.orders,
  postgres_lab.inventory,
  postgres_lab.products,
  postgres_lab.warehouses,
  postgres_lab.customers`;

/** Empties every table so the user can enter everything from scratch. */
export async function clearPostgresLab(): Promise<void> {
  await withLabTx(async (client) => {
    await client.query(`TRUNCATE ${ALL_TABLES} RESTART IDENTITY CASCADE`);
    await client.query(`SELECT setval('postgres_lab.order_seq', 1000)`);
    await client.query(`SELECT setval('postgres_lab.customer_seq', 100)`);
  });
}

/** Replaces all data with the sample set. */
export async function resetPostgresLab(): Promise<void> {
  await withLabTx(loadSampleData);
}

export async function loadSampleData(client: PoolClient): Promise<void> {
  await client.query(`
    TRUNCATE ${ALL_TABLES} RESTART IDENTITY CASCADE;

    INSERT INTO postgres_lab.customers (customer_id, customer_name, email, segment, city) VALUES
      ('C-100', 'Northwind Clinics', 'ops@northwind.example', 'enterprise', 'Dhaka'),
      ('C-101', 'Aster Retail', 'supply@aster.example', 'business', 'Chittagong'),
      ('C-102', 'Mira Home Office', 'mira@example.com', 'consumer', 'Sylhet');

    INSERT INTO postgres_lab.warehouses (warehouse_id, warehouse_name, region, capacity_units, pick_priority) VALUES
      ('WH-DHK', 'Dhaka Central DC', 'Dhaka', 4000, 1),
      ('WH-CTG', 'Chittagong Port DC', 'Chittagong', 2500, 2),
      ('WH-SYL', 'Sylhet Micro Fulfillment', 'Sylhet', 900, 3);

    INSERT INTO postgres_lab.products (sku, product_name, category, unit_price, reorder_point) VALUES
      ('SKU-LAP-14', '14 inch field laptop', 'devices', 980.00, 4),
      ('SKU-DCK-USB', 'USB-C dock', 'accessories', 145.00, 8),
      ('SKU-MON-27', '27 inch monitor', 'devices', 310.00, 5),
      ('SKU-KIT-OPS', 'Clinic operations kit', 'bundles', 1250.00, 2);

    INSERT INTO postgres_lab.inventory (warehouse_id, sku, on_hand, reserved) VALUES
      ('WH-DHK', 'SKU-LAP-14', 8, 0),
      ('WH-DHK', 'SKU-DCK-USB', 18, 0),
      ('WH-DHK', 'SKU-MON-27', 4, 0),
      ('WH-DHK', 'SKU-KIT-OPS', 2, 0),
      ('WH-CTG', 'SKU-LAP-14', 3, 0),
      ('WH-CTG', 'SKU-DCK-USB', 6, 0),
      ('WH-CTG', 'SKU-MON-27', 9, 0),
      ('WH-CTG', 'SKU-KIT-OPS', 1, 0),
      ('WH-SYL', 'SKU-LAP-14', 1, 0),
      ('WH-SYL', 'SKU-DCK-USB', 3, 0),
      ('WH-SYL', 'SKU-MON-27', 2, 0);

    INSERT INTO postgres_lab.stock_movements (warehouse_id, sku, reason, delta_on_hand, note)
      SELECT warehouse_id, sku, 'opening', on_hand, 'sample data'
      FROM postgres_lab.inventory;

    INSERT INTO postgres_lab.orders (order_id, customer_id, status, priority, order_date) VALUES
      ('ORD-9001', 'C-100', 'pending', 'vip', DATE '2026-06-21'),
      ('ORD-9002', 'C-101', 'pending', 'expedite', DATE '2026-06-22'),
      ('ORD-9003', 'C-102', 'pending', 'standard', DATE '2026-06-23'),
      ('ORD-9004', 'C-100', 'pending', 'vip', DATE '2026-06-24');

    INSERT INTO postgres_lab.order_items (order_id, line_no, sku, quantity, unit_price) VALUES
      ('ORD-9001', 1, 'SKU-LAP-14', 5, 980.00),
      ('ORD-9001', 2, 'SKU-DCK-USB', 5, 145.00),
      ('ORD-9001', 3, 'SKU-MON-27', 3, 310.00),
      ('ORD-9002', 1, 'SKU-MON-27', 6, 310.00),
      ('ORD-9002', 2, 'SKU-DCK-USB', 6, 145.00),
      ('ORD-9003', 1, 'SKU-LAP-14', 2, 980.00),
      ('ORD-9003', 2, 'SKU-DCK-USB', 1, 145.00),
      ('ORD-9004', 1, 'SKU-KIT-OPS', 4, 1250.00),
      ('ORD-9004', 2, 'SKU-LAP-14', 4, 980.00);

    SELECT setval('postgres_lab.order_seq', 9004);
    SELECT setval('postgres_lab.customer_seq', 102);
  `);
}

export async function getPostgresLabSummary() {
  await ensurePostgresLab();
  const [counts, orders, inventory, backorders, reservations, warehouses, products, customers, movements, checks] =
    await Promise.all([
      pool.query<TableCount>(`
        SELECT table_name AS table, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM postgres_lab.%I', table_name), false, true, '')))[1]::text::int AS rows
        FROM information_schema.tables
        WHERE table_schema = 'postgres_lab' AND table_type = 'BASE TABLE' AND table_name <> 'lab_meta'
        ORDER BY table_name
      `),
      pool.query(`
        SELECT
          o.order_id,
          o.customer_id,
          c.customer_name,
          c.segment,
          o.status,
          o.priority,
          o.order_date::text AS order_date,
          o.note,
          SUM(oi.quantity * oi.unit_price)::float AS total_amount,
          json_agg(
            json_build_object(
              'lineNo', oi.line_no,
              'sku', oi.sku,
              'productName', p.product_name,
              'quantity', oi.quantity,
              'unitPrice', oi.unit_price::float,
              'reserved', COALESCE(r.held, 0),
              'shipped', COALESCE(r.shipped, 0)
            )
            ORDER BY oi.line_no
          ) AS lines
        FROM postgres_lab.orders o
        JOIN postgres_lab.customers c ON c.customer_id = o.customer_id
        JOIN postgres_lab.order_items oi ON oi.order_id = o.order_id
        JOIN postgres_lab.products p ON p.sku = oi.sku
        LEFT JOIN (
          SELECT order_id, line_no,
                 SUM(quantity) FILTER (WHERE status = 'held') AS held,
                 SUM(quantity) FILTER (WHERE status = 'shipped') AS shipped
          FROM postgres_lab.stock_reservations
          GROUP BY order_id, line_no
        ) r ON r.order_id = oi.order_id AND r.line_no = oi.line_no
        GROUP BY o.order_id, c.customer_name, c.segment
        ORDER BY
          CASE o.status WHEN 'backordered' THEN 1 WHEN 'pending' THEN 2 WHEN 'allocated' THEN 3
                        WHEN 'shipped' THEN 4 ELSE 5 END,
          CASE o.priority WHEN 'vip' THEN 1 WHEN 'expedite' THEN 2 ELSE 3 END,
          o.order_date,
          o.order_id
      `),
      pool.query(`
        SELECT
          i.warehouse_id,
          w.warehouse_name,
          i.sku,
          p.product_name,
          i.on_hand,
          i.reserved,
          i.on_hand - i.reserved AS available,
          p.reorder_point
        FROM postgres_lab.inventory i
        JOIN postgres_lab.warehouses w ON w.warehouse_id = i.warehouse_id
        JOIN postgres_lab.products p ON p.sku = i.sku
        ORDER BY i.sku, w.pick_priority, i.warehouse_id
      `),
      pool.query(`
        SELECT
          oi.order_id,
          oi.line_no,
          oi.sku,
          p.product_name,
          oi.quantity AS requested,
          COALESCE(SUM(i.on_hand - i.reserved), 0)::int AS available_network_wide
        FROM postgres_lab.order_items oi
        JOIN postgres_lab.products p ON p.sku = oi.sku
        LEFT JOIN postgres_lab.inventory i ON i.sku = oi.sku
        JOIN postgres_lab.orders o ON o.order_id = oi.order_id
        WHERE o.status IN ('pending', 'backordered')
        GROUP BY oi.order_id, oi.line_no, oi.sku, p.product_name, oi.quantity
        HAVING COALESCE(SUM(i.on_hand - i.reserved), 0) < oi.quantity
        ORDER BY oi.order_id, oi.line_no
      `),
      pool.query(`
        SELECT
          r.order_id,
          r.line_no,
          r.warehouse_id,
          r.sku,
          r.quantity,
          r.status,
          s.shipment_id
        FROM postgres_lab.stock_reservations r
        LEFT JOIN postgres_lab.shipments s
          ON s.order_id = r.order_id
         AND s.warehouse_id = r.warehouse_id
        WHERE r.status = 'held'
        ORDER BY r.order_id, r.line_no, r.warehouse_id
      `),
      pool.query(`
        SELECT w.warehouse_id, w.warehouse_name, w.region, w.capacity_units, w.pick_priority,
               COALESCE(SUM(i.on_hand), 0)::int AS used_units,
               COUNT(i.sku) FILTER (WHERE i.on_hand > 0)::int AS sku_count
        FROM postgres_lab.warehouses w
        LEFT JOIN postgres_lab.inventory i ON i.warehouse_id = w.warehouse_id
        GROUP BY w.warehouse_id
        ORDER BY w.pick_priority, w.warehouse_id
      `),
      pool.query(`
        SELECT p.sku, p.product_name, p.category, p.unit_price::float AS unit_price, p.reorder_point,
               COALESCE(SUM(i.on_hand), 0)::int AS on_hand,
               COALESCE(SUM(i.reserved), 0)::int AS reserved
        FROM postgres_lab.products p
        LEFT JOIN postgres_lab.inventory i ON i.sku = p.sku
        GROUP BY p.sku
        ORDER BY p.sku
      `),
      pool.query(`
        SELECT c.customer_id, c.customer_name, c.email, c.segment, c.city,
               COUNT(o.order_id)::int AS order_count
        FROM postgres_lab.customers c
        LEFT JOIN postgres_lab.orders o ON o.customer_id = c.customer_id
        GROUP BY c.customer_id
        ORDER BY c.customer_name
      `),
      pool.query(`
        SELECT movement_id, created_at, warehouse_id, sku, reason,
               delta_on_hand, delta_reserved, ref, note
        FROM postgres_lab.stock_movements
        ORDER BY movement_id DESC
        LIMIT 40
      `),
      runConsistencyChecks(),
    ]);

  const relationships: Relationship[] = [
    { from: 'orders.customer_id', to: 'customers.customer_id', type: 'foreign key', note: 'Every order belongs to one customer. A customer with orders cannot be deleted.' },
    { from: 'order_items(order_id, line_no)', to: 'orders.order_id', type: 'composite primary key', note: 'One order has many line items; line_no is only unique inside the order.' },
    { from: 'inventory(warehouse_id, sku)', to: 'warehouses + products', type: 'composite primary key', note: 'The same SKU can be stocked in many storages.' },
    { from: 'stock_reservations(order_id, line_no, sku)', to: 'order_items(order_id, line_no, sku)', type: 'composite foreign key', note: 'A reservation must point to a real order line for the same SKU.' },
    { from: 'stock_reservations(warehouse_id, sku)', to: 'inventory(warehouse_id, sku)', type: 'composite foreign key', note: 'A reservation can only reserve stock that exists at that storage.' },
    { from: 'stock_movements', to: '(no foreign keys)', type: 'append-only ledger', note: 'Every stock change is logged. No FKs, so history survives deletes.' },
  ];

  return {
    counts: counts.rows.map(r => ({ table: r.table, rows: Number(r.rows) })),
    orders: orders.rows.map(mapOrder),
    inventory: inventory.rows.map(mapInventory),
    backorders: backorders.rows,
    reservations: reservations.rows,
    warehouses: warehouses.rows.map((r): WarehouseRow => ({
      warehouseId: r.warehouse_id,
      name: r.warehouse_name,
      region: r.region,
      capacityUnits: Number(r.capacity_units),
      pickPriority: Number(r.pick_priority),
      usedUnits: Number(r.used_units),
      skuCount: Number(r.sku_count),
    })),
    products: products.rows.map((r): ProductRow => ({
      sku: r.sku,
      name: r.product_name,
      category: r.category,
      unitPrice: Number(r.unit_price),
      reorderPoint: Number(r.reorder_point),
      onHand: Number(r.on_hand),
      reserved: Number(r.reserved),
    })),
    customers: customers.rows.map((r): CustomerRow => ({
      customerId: r.customer_id,
      name: r.customer_name,
      email: r.email,
      segment: r.segment,
      city: r.city,
      orderCount: Number(r.order_count),
    })),
    movements: movements.rows.map((r): MovementRow => ({
      id: Number(r.movement_id),
      at: new Date(r.created_at).toISOString(),
      warehouseId: r.warehouse_id,
      sku: r.sku,
      reason: r.reason,
      deltaOnHand: Number(r.delta_on_hand),
      deltaReserved: Number(r.delta_reserved),
      ref: r.ref,
      note: r.note,
    })),
    checks,
    relationships,
    sql: {
      schema: schemaSnippet,
      allocation: allocationSnippet,
      analytics: analyticsSnippet,
    },
  };
}

/** Invariants that must hold no matter what the user enters. */
async function runConsistencyChecks(): Promise<ConsistencyCheck[]> {
  const [reserved, capacity, allocated] = await Promise.all([
    pool.query<{ n: number }>(`
      SELECT COUNT(*)::int AS n
      FROM postgres_lab.inventory i
      LEFT JOIN (
        SELECT warehouse_id, sku, SUM(quantity) AS q
        FROM postgres_lab.stock_reservations
        WHERE status = 'held'
        GROUP BY warehouse_id, sku
      ) r ON r.warehouse_id = i.warehouse_id AND r.sku = i.sku
      WHERE i.reserved <> COALESCE(r.q, 0)
    `),
    pool.query<{ n: number }>(`
      SELECT COUNT(*)::int AS n FROM (
        SELECT w.warehouse_id
        FROM postgres_lab.warehouses w
        JOIN postgres_lab.inventory i ON i.warehouse_id = w.warehouse_id
        GROUP BY w.warehouse_id, w.capacity_units
        HAVING SUM(i.on_hand) > w.capacity_units
      ) over_capacity
    `),
    pool.query<{ n: number }>(`
      SELECT COUNT(*)::int AS n
      FROM postgres_lab.order_items oi
      JOIN postgres_lab.orders o ON o.order_id = oi.order_id AND o.status = 'allocated'
      LEFT JOIN (
        SELECT order_id, line_no, SUM(quantity) AS q
        FROM postgres_lab.stock_reservations
        WHERE status = 'held'
        GROUP BY order_id, line_no
      ) r ON r.order_id = oi.order_id AND r.line_no = oi.line_no
      WHERE COALESCE(r.q, 0) <> oi.quantity
    `),
  ]);
  const n = (r: { rows: { n: number }[] }) => Number(r.rows[0]?.n ?? 0);
  return [
    {
      name: 'inventory.reserved = sum of held reservations',
      ok: n(reserved) === 0,
      detail: n(reserved) === 0 ? 'Every stock row matches its reservations.' : `${n(reserved)} stock row(s) out of sync.`,
    },
    {
      name: 'storage on-hand <= capacity',
      ok: n(capacity) === 0,
      detail: n(capacity) === 0 ? 'No storage is over capacity.' : `${n(capacity)} storage(s) over capacity.`,
    },
    {
      name: 'allocated orders are fully reserved',
      ok: n(allocated) === 0,
      detail: n(allocated) === 0 ? 'Every allocated line has exactly its quantity reserved.' : `${n(allocated)} allocated line(s) not fully reserved.`,
    },
  ];
}

/**
 * Reserves stock for every line of an order, all-or-nothing.
 * If any line is short, everything reserved in this attempt is rolled back
 * (to a savepoint) and the order is marked backordered instead.
 */
export async function allocateOrder(orderId: string): Promise<AllocationResult> {
  await ensurePostgresLab();
  const client = await pool.connect();
  const logs: AllocationLog[] = [];

  try {
    await client.query('BEGIN');
    logs.push({ step: 'BEGIN', detail: 'Started one transaction for order allocation.' });

    const order = await client.query<{ status: string }>(
      `SELECT status FROM postgres_lab.orders WHERE order_id = $1 FOR UPDATE`,
      [orderId],
    );

    if (!order.rowCount) {
      throw new LabError(404, `Order ${orderId} does not exist.`);
    }

    const currentStatus = order.rows[0].status;
    if (currentStatus !== 'pending' && currentStatus !== 'backordered') {
      await client.query('ROLLBACK');
      return {
        success: false,
        orderId,
        status: currentStatus,
        logs: [
          ...logs,
          { step: 'SKIP', detail: `Order is ${currentStatus}; only pending/backordered orders can be allocated.` },
        ],
      };
    }

    const lines = await client.query<{ line_no: number; sku: string; quantity: number; held: number }>(
      `SELECT oi.line_no, oi.sku, oi.quantity,
              COALESCE((SELECT SUM(r.quantity) FROM postgres_lab.stock_reservations r
                        WHERE r.order_id = oi.order_id AND r.line_no = oi.line_no
                          AND r.status = 'held'), 0)::int AS held
       FROM postgres_lab.order_items oi
       WHERE oi.order_id = $1
       ORDER BY oi.line_no`,
      [orderId],
    );

    // Lock every stock row this order could touch, in one fixed order
    // (sku, warehouse). Two workers allocating different orders then always
    // take locks in the same order, so they wait instead of deadlocking.
    const skus = [...new Set(lines.rows.map(l => l.sku))].sort();
    const locked = await client.query(
      `SELECT warehouse_id, sku FROM postgres_lab.inventory
       WHERE sku = ANY($1::text[])
       ORDER BY sku, warehouse_id
       FOR UPDATE`,
      [skus],
    );
    logs.push({
      step: 'LOCK',
      detail: `Locked ${locked.rowCount} stock row(s) for ${skus.length} SKU(s) in (sku, storage) order to avoid deadlocks.`,
      sql: 'SELECT ... FROM inventory WHERE sku = ANY($1) ORDER BY sku, warehouse_id FOR UPDATE',
    });

    await client.query('SAVEPOINT reserve_lines');
    const shipmentWarehouses = new Set<string>();

    for (const line of lines.rows) {
      let remaining = Number(line.quantity) - Number(line.held);
      if (remaining <= 0) {
        logs.push({ step: 'SKIP', detail: `Line ${line.line_no}: already fully reserved.` });
        continue;
      }

      const stockRows = await client.query<{ warehouse_id: string; available: number }>(
        `SELECT i.warehouse_id, i.on_hand - i.reserved AS available
         FROM postgres_lab.inventory i
         JOIN postgres_lab.warehouses w ON w.warehouse_id = i.warehouse_id
         WHERE i.sku = $1 AND i.on_hand > i.reserved
         ORDER BY w.pick_priority, available DESC, i.warehouse_id`,
        [line.sku],
      );

      const totalAvailable = stockRows.rows.reduce((sum, row) => sum + Number(row.available), 0);
      if (totalAvailable < remaining) {
        await client.query('ROLLBACK TO SAVEPOINT reserve_lines');
        await client.query(
          `UPDATE postgres_lab.orders SET status = 'backordered' WHERE order_id = $1`,
          [orderId],
        );
        await client.query('COMMIT');
        return {
          success: false,
          orderId,
          status: 'backordered',
          logs: [
            ...logs,
            {
              step: 'BACKORDER',
              detail: `Line ${line.line_no}: only ${totalAvailable} of ${line.sku} available, needs ${remaining}.`,
            },
            {
              step: 'ROLLBACK TO SAVEPOINT',
              detail: 'Undid every reservation made in this attempt, so no stock is held by a half-filled order.',
              sql: 'ROLLBACK TO SAVEPOINT reserve_lines',
            },
            { step: 'COMMIT', detail: 'Committed only the backordered status so planners can see the exception.' },
          ],
        };
      }

      for (const stock of stockRows.rows) {
        if (remaining === 0) break;
        const reserveQty = Math.min(remaining, Number(stock.available));
        await client.query(
          `UPDATE postgres_lab.inventory
           SET reserved = reserved + $1
           WHERE warehouse_id = $2 AND sku = $3`,
          [reserveQty, stock.warehouse_id, line.sku],
        );
        await client.query(
          `INSERT INTO postgres_lab.stock_reservations (order_id, line_no, sku, warehouse_id, quantity, status)
           VALUES ($1, $2, $3, $4, $5, 'held')
           ON CONFLICT (order_id, line_no, warehouse_id)
           DO UPDATE SET quantity = postgres_lab.stock_reservations.quantity + EXCLUDED.quantity`,
          [orderId, line.line_no, line.sku, stock.warehouse_id, reserveQty],
        );
        await client.query(
          `INSERT INTO postgres_lab.stock_movements (warehouse_id, sku, reason, delta_reserved, ref)
           VALUES ($1, $2, 'reserve', $3, $4)`,
          [stock.warehouse_id, line.sku, reserveQty, orderId],
        );
        shipmentWarehouses.add(stock.warehouse_id);
        remaining -= reserveQty;
        logs.push({
          step: 'RESERVE',
          detail: `Line ${line.line_no}: reserved ${reserveQty} x ${line.sku} at ${stock.warehouse_id}. Remaining: ${remaining}.`,
        });
      }
    }

    for (const warehouseId of shipmentWarehouses) {
      await client.query(
        `INSERT INTO postgres_lab.shipments (shipment_id, order_id, warehouse_id, status)
         VALUES ($1, $2, $3, 'created')
         ON CONFLICT (order_id, warehouse_id) DO NOTHING`,
        [`SHP-${orderId}-${warehouseId}`, orderId, warehouseId],
      );
      logs.push({ step: 'SHIPMENT', detail: `Created shipment record for ${warehouseId}.` });
    }

    await client.query(
      `UPDATE postgres_lab.orders SET status = 'allocated' WHERE order_id = $1`,
      [orderId],
    );
    await client.query('COMMIT');

    return {
      success: true,
      orderId,
      status: 'allocated',
      logs: [
        ...logs,
        { step: 'COMMIT', detail: 'All reservations and shipment rows committed together.' },
      ],
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (err instanceof LabError) throw err;
    return {
      success: false,
      orderId,
      status: 'rolled_back',
      logs: [...logs, { step: 'ROLLBACK', detail: (err as Error).message }],
    };
  } finally {
    client.release();
  }
}

function mapOrder(row: Record<string, unknown>): LabOrder {
  return {
    orderId: String(row['order_id']),
    customerId: String(row['customer_id']),
    customer: String(row['customer_name']),
    segment: String(row['segment']),
    status: String(row['status']),
    priority: String(row['priority']),
    orderDate: String(row['order_date']),
    note: (row['note'] as string | null) ?? null,
    totalAmount: Number(row['total_amount']),
    lines: row['lines'] as OrderLine[],
  };
}

function mapInventory(row: Record<string, unknown>): InventoryRow {
  return {
    warehouseId: String(row['warehouse_id']),
    warehouseName: String(row['warehouse_name']),
    sku: String(row['sku']),
    productName: String(row['product_name']),
    onHand: Number(row['on_hand']),
    reserved: Number(row['reserved']),
    available: Number(row['available']),
    reorderPoint: Number(row['reorder_point']),
  };
}

const schemaSnippet = `CREATE TABLE inventory (
  warehouse_id TEXT REFERENCES warehouses,
  sku TEXT REFERENCES products,
  on_hand INT CHECK (on_hand >= 0),
  reserved INT CHECK (reserved >= 0),
  PRIMARY KEY (warehouse_id, sku),
  CHECK (reserved <= on_hand)
);

CREATE TABLE stock_reservations (
  order_id TEXT,
  line_no INT,
  sku TEXT,
  warehouse_id TEXT,
  quantity INT CHECK (quantity > 0),
  status TEXT CHECK (status IN ('held', 'shipped')),
  PRIMARY KEY (order_id, line_no, warehouse_id),
  FOREIGN KEY (order_id, line_no, sku)
    REFERENCES order_items(order_id, line_no, sku),
  FOREIGN KEY (warehouse_id, sku)
    REFERENCES inventory(warehouse_id, sku)
);

-- append-only ledger: every stock change, no FKs
CREATE TABLE stock_movements (
  movement_id BIGSERIAL PRIMARY KEY,
  warehouse_id TEXT, sku TEXT,
  reason TEXT,           -- receive, remove, count, reserve, release, ship
  delta_on_hand INT, delta_reserved INT,
  ref TEXT               -- order id, if any
);`;

const allocationSnippet = `BEGIN;
  SELECT status FROM orders WHERE order_id = $1 FOR UPDATE;

  -- lock all candidate stock rows in a fixed order (no deadlocks)
  SELECT * FROM inventory
  WHERE sku = ANY($skus)
  ORDER BY sku, warehouse_id
  FOR UPDATE;

  SAVEPOINT reserve_lines;
  -- per line, pick storages by pick_priority
  UPDATE inventory SET reserved = reserved + $qty
  WHERE warehouse_id = $wh AND sku = $sku;
  INSERT INTO stock_reservations (...) VALUES (..., 'held');
  INSERT INTO stock_movements (..., 'reserve', ...);

  -- if any line is short:
  --   ROLLBACK TO SAVEPOINT reserve_lines;
  --   UPDATE orders SET status = 'backordered';
  INSERT INTO shipments (...);
  UPDATE orders SET status = 'allocated';
COMMIT;`;

const analyticsSnippet = `SELECT
  oi.order_id,
  oi.sku,
  oi.quantity AS requested,
  SUM(i.on_hand - i.reserved) AS available_network_wide
FROM order_items oi
JOIN inventory i ON i.sku = oi.sku
GROUP BY oi.order_id, oi.sku, oi.quantity
HAVING SUM(i.on_hand - i.reserved) < oi.quantity;

-- invariant: reserved counter matches reservation rows
SELECT i.warehouse_id, i.sku
FROM inventory i
LEFT JOIN (SELECT warehouse_id, sku, SUM(quantity) q
           FROM stock_reservations WHERE status = 'held'
           GROUP BY 1, 2) r USING (warehouse_id, sku)
WHERE i.reserved <> COALESCE(r.q, 0);`;
