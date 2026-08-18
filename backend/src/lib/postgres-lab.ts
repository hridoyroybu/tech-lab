import { Pool, PoolClient } from 'pg';
import { config } from '../config';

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
}

export interface LabOrder {
  orderId: string;
  customer: string;
  segment: string;
  status: string;
  priority: string;
  orderDate: string;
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

async function initialize(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await createSchema(client);
    await seedIfEmpty(client);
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
      status TEXT NOT NULL CHECK (status IN ('pending', 'allocated', 'backordered', 'shipped')),
      priority TEXT NOT NULL CHECK (priority IN ('standard', 'expedite', 'vip')),
      order_date DATE NOT NULL
    );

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

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_orders_status_priority
      ON postgres_lab.orders(status, priority, order_date);

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_inventory_available
      ON postgres_lab.inventory(sku, warehouse_id)
      WHERE on_hand > reserved;

    CREATE INDEX IF NOT EXISTS idx_postgres_lab_reservations_order
      ON postgres_lab.stock_reservations(order_id, line_no);
  `);
}

async function seedIfEmpty(client: PoolClient): Promise<void> {
  const { rows } = await client.query<{ exists: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM postgres_lab.customers) AS exists',
  );
  if (rows[0]?.exists) return;
  await resetPostgresLab(client);
}

export async function resetPostgresLab(existingClient?: PoolClient): Promise<void> {
  const client = existingClient ?? await pool.connect();
  const ownTransaction = !existingClient;
  try {
    if (ownTransaction) await client.query('BEGIN');
    await client.query(`
      TRUNCATE
        postgres_lab.stock_reservations,
        postgres_lab.shipments,
        postgres_lab.order_items,
        postgres_lab.orders,
        postgres_lab.inventory,
        postgres_lab.products,
        postgres_lab.warehouses,
        postgres_lab.customers
      RESTART IDENTITY CASCADE;

      INSERT INTO postgres_lab.customers (customer_id, customer_name, email, segment, city) VALUES
        ('C-100', 'Northwind Clinics', 'ops@northwind.example', 'enterprise', 'Dhaka'),
        ('C-101', 'Aster Retail', 'supply@aster.example', 'business', 'Chittagong'),
        ('C-102', 'Mira Home Office', 'mira@example.com', 'consumer', 'Sylhet');

      INSERT INTO postgres_lab.warehouses (warehouse_id, warehouse_name, region, capacity_units) VALUES
        ('WH-DHK', 'Dhaka Central DC', 'Dhaka', 4000),
        ('WH-CTG', 'Chittagong Port DC', 'Chittagong', 2500),
        ('WH-SYL', 'Sylhet Micro Fulfillment', 'Sylhet', 900);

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
    `);
    if (ownTransaction) await client.query('COMMIT');
  } catch (err) {
    if (ownTransaction) await client.query('ROLLBACK');
    throw err;
  } finally {
    if (!existingClient) client.release();
  }
}

export async function getPostgresLabSummary() {
  await ensurePostgresLab();
  const [counts, orders, inventory, backorders, reservations] = await Promise.all([
    pool.query<TableCount>(`
      SELECT table_name AS table, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM postgres_lab.%I', table_name), false, true, '')))[1]::text::int AS rows
      FROM information_schema.tables
      WHERE table_schema = 'postgres_lab' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `),
    pool.query(`
      SELECT
        o.order_id,
        c.customer_name,
        c.segment,
        o.status,
        o.priority,
        o.order_date::text AS order_date,
        SUM(oi.quantity * oi.unit_price)::float AS total_amount,
        COALESCE(
          json_agg(
            json_build_object(
              'lineNo', oi.line_no,
              'sku', oi.sku,
              'productName', p.product_name,
              'quantity', oi.quantity,
              'unitPrice', oi.unit_price::float,
              'reserved', COALESCE(r.reserved, 0)
            )
            ORDER BY oi.line_no
          ),
          '[]'::json
        ) AS lines
      FROM postgres_lab.orders o
      JOIN postgres_lab.customers c ON c.customer_id = o.customer_id
      JOIN postgres_lab.order_items oi ON oi.order_id = o.order_id
      JOIN postgres_lab.products p ON p.sku = oi.sku
      LEFT JOIN (
        SELECT order_id, line_no, SUM(quantity) AS reserved
        FROM postgres_lab.stock_reservations
        GROUP BY order_id, line_no
      ) r ON r.order_id = oi.order_id AND r.line_no = oi.line_no
      GROUP BY o.order_id, c.customer_name, c.segment, o.status, o.priority, o.order_date
      ORDER BY
        CASE o.priority WHEN 'vip' THEN 1 WHEN 'expedite' THEN 2 ELSE 3 END,
        o.order_date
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
      ORDER BY i.sku, i.warehouse_id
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
        s.shipment_id
      FROM postgres_lab.stock_reservations r
      LEFT JOIN postgres_lab.shipments s
        ON s.order_id = r.order_id
       AND s.warehouse_id = r.warehouse_id
      ORDER BY r.order_id, r.line_no, r.warehouse_id
    `),
  ]);

  const relationships: Relationship[] = [
    { from: 'orders.customer_id', to: 'customers.customer_id', type: 'foreign key', note: 'Every order belongs to one customer.' },
    { from: 'order_items(order_id, line_no)', to: 'orders.order_id', type: 'composite primary key', note: 'One order has many line items; line_no is only unique inside the order.' },
    { from: 'inventory(warehouse_id, sku)', to: 'warehouses + products', type: 'composite primary key', note: 'The same SKU can exist in many warehouses.' },
    { from: 'stock_reservations(order_id, line_no, sku)', to: 'order_items(order_id, line_no, sku)', type: 'composite foreign key', note: 'A reservation must point to a real order line for the same SKU.' },
    { from: 'stock_reservations(warehouse_id, sku)', to: 'inventory(warehouse_id, sku)', type: 'composite foreign key', note: 'A reservation can only reserve stock that exists at that warehouse.' },
  ];

  return {
    counts: counts.rows.map(r => ({ table: r.table, rows: Number(r.rows) })),
    orders: orders.rows.map(mapOrder),
    inventory: inventory.rows.map(mapInventory),
    backorders: backorders.rows,
    reservations: reservations.rows,
    relationships,
    sql: {
      schema: schemaSnippet,
      allocation: allocationSnippet,
      analytics: analyticsSnippet,
    },
  };
}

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
      throw new Error(`Order ${orderId} does not exist.`);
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

    const lines = await client.query<{
      line_no: number;
      sku: string;
      quantity: number;
    }>(
      `SELECT line_no, sku, quantity
       FROM postgres_lab.order_items
       WHERE order_id = $1
       ORDER BY line_no`,
      [orderId],
    );

    const shipmentWarehouses = new Set<string>();

    for (const line of lines.rows) {
      let remaining = Number(line.quantity);
      logs.push({
        step: 'LOCK',
        detail: `Line ${line.line_no}: need ${remaining} units of ${line.sku}. Locking candidate inventory rows.`,
        sql: 'SELECT ... FROM postgres_lab.inventory WHERE sku = $1 FOR UPDATE',
      });

      const stockRows = await client.query<{
        warehouse_id: string;
        available: number;
      }>(
        `SELECT warehouse_id, on_hand - reserved AS available
         FROM postgres_lab.inventory
         WHERE sku = $1 AND on_hand > reserved
         ORDER BY
           CASE warehouse_id WHEN 'WH-DHK' THEN 1 WHEN 'WH-CTG' THEN 2 ELSE 3 END,
           available DESC
         FOR UPDATE`,
        [line.sku],
      );

      const totalAvailable = stockRows.rows.reduce((sum, row) => sum + Number(row.available), 0);
      if (totalAvailable < remaining) {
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
              detail: `Only ${totalAvailable} units of ${line.sku} are available, but the order needs ${remaining}. No partial reservations were written for this line.`,
            },
            { step: 'COMMIT', detail: 'Committed the backordered status so planners can see the exception.' },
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
          `INSERT INTO postgres_lab.stock_reservations (order_id, line_no, sku, warehouse_id, quantity)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (order_id, line_no, warehouse_id)
           DO UPDATE SET quantity = postgres_lab.stock_reservations.quantity + EXCLUDED.quantity`,
          [orderId, line.line_no, line.sku, stock.warehouse_id, reserveQty],
        );
        shipmentWarehouses.add(stock.warehouse_id);
        remaining -= reserveQty;
        logs.push({
          step: 'RESERVE',
          detail: `Reserved ${reserveQty} units of ${line.sku} from ${stock.warehouse_id}. Remaining for line: ${remaining}.`,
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
      logs.push({
        step: 'SHIPMENT',
        detail: `Created shipment record for ${warehouseId}.`,
      });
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
    await client.query('ROLLBACK');
    return {
      success: false,
      orderId,
      status: 'rolled_back',
      logs: [
        ...logs,
        { step: 'ROLLBACK', detail: (err as Error).message },
      ],
    };
  } finally {
    client.release();
  }
}

function mapOrder(row: Record<string, unknown>): LabOrder {
  return {
    orderId: String(row['order_id']),
    customer: String(row['customer_name']),
    segment: String(row['segment']),
    status: String(row['status']),
    priority: String(row['priority']),
    orderDate: String(row['order_date']),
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
  PRIMARY KEY (order_id, line_no, warehouse_id),
  FOREIGN KEY (order_id, line_no, sku)
    REFERENCES order_items(order_id, line_no, sku),
  FOREIGN KEY (warehouse_id, sku)
    REFERENCES inventory(warehouse_id, sku)
);`;

const allocationSnippet = `BEGIN;
  SELECT *
  FROM inventory
  WHERE sku = $1 AND on_hand > reserved
  ORDER BY available DESC
  FOR UPDATE;

  UPDATE inventory
  SET reserved = reserved + $qty
  WHERE warehouse_id = $warehouse AND sku = $sku;

  INSERT INTO stock_reservations (...);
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
HAVING SUM(i.on_hand - i.reserved) < oi.quantity;`;

