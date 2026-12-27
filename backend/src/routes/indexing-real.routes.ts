import { Router, Request, Response } from 'express';
import { PoolClient } from 'pg';
import { indexingLabPool as pool } from '../lib/indexing-lab-pool';

export const indexingRouter = Router();

interface OrderRow {
  id: number;
  customer_id: number;
  status: 'pending' | 'paid' | 'shipped' | 'delivered';
  amount: string;
  created_at: string;
}

interface PlanSummary {
  nodeType: string;
  indexName: string | null;
  actualRows: number;
  rowsRemovedByFilter: number;
  executionTimeMs: number;
}

const TOTAL_ROWS = 100_000;
const UNIQUE_CUSTOMERS = 10_000;
let initialized: Promise<void> | null = null;

async function ensureIndexingLab(): Promise<void> {
  initialized ??= initialize();
  return initialized;
}

async function initialize(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await createSchema(client);
    await seedIfNeeded(client);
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
    CREATE SCHEMA IF NOT EXISTS indexing_lab;

    CREATE TABLE IF NOT EXISTS indexing_lab.orders_no_index (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'shipped', 'delivered')),
      amount NUMERIC(10, 2) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS indexing_lab.orders_indexed (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'shipped', 'delivered')),
      amount NUMERIC(10, 2) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_indexing_lab_orders_customer_id
      ON indexing_lab.orders_indexed(customer_id);
  `);
}

async function seedIfNeeded(client: PoolClient): Promise<void> {
  const { rows } = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM indexing_lab.orders_indexed',
  );
  if (Number(rows[0]?.count ?? 0) === TOTAL_ROWS) return;

  await client.query(`
    TRUNCATE indexing_lab.orders_no_index, indexing_lab.orders_indexed;

    INSERT INTO indexing_lab.orders_no_index (id, customer_id, status, amount, created_at)
    SELECT
      g AS id,
      ((g * 7919) % ${UNIQUE_CUSTOMERS}) + 1 AS customer_id,
      (ARRAY['pending', 'paid', 'shipped', 'delivered'])[(g % 4) + 1] AS status,
      ((g * 37) % 99900 / 100.0)::numeric(10, 2) AS amount,
      TIMESTAMPTZ '2026-01-01 00:00:00+00' + ((g % 365) * INTERVAL '1 day') AS created_at
    FROM generate_series(1, ${TOTAL_ROWS}) AS g;

    INSERT INTO indexing_lab.orders_indexed
    SELECT * FROM indexing_lab.orders_no_index;

    ANALYZE indexing_lab.orders_no_index;
    ANALYZE indexing_lab.orders_indexed;
  `);
}

function customerIdFrom(req: Request): number {
  const parsed = Number(req.query['customerId'] ?? 42);
  if (!Number.isFinite(parsed)) return 42;
  return Math.min(Math.max(Math.trunc(parsed), 1), UNIQUE_CUSTOMERS);
}

async function runLookup(tableName: 'orders_no_index' | 'orders_indexed', customerId: number) {
  await ensureIndexingLab();
  const client = await pool.connect();
  try {
    const qualifiedTable = `indexing_lab.${tableName}`;
    // Measured without ORDER BY id LIMIT 5: with it, PostgreSQL walks the primary key
    // and stops early, so the table without an index would not show a full scan.
    const explain = await client.query(`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT id, customer_id, status, amount, created_at
      FROM ${qualifiedTable}
      WHERE customer_id = $1
    `, [customerId]);
    const sample = await client.query<OrderRow>(`
      SELECT id, customer_id, status, amount, created_at::text
      FROM ${qualifiedTable}
      WHERE customer_id = $1
      ORDER BY id
      LIMIT 5
    `, [customerId]);
    const count = await client.query<{ total: string }>(`
      SELECT COUNT(*)::text AS total
      FROM ${qualifiedTable}
      WHERE customer_id = $1
    `, [customerId]);

    const plan = summarizePlan(explain.rows[0]['QUERY PLAN'][0]);
    const rowsReturned = Number(count.rows[0]?.total ?? 0);
    const rowsExamined = tableName === 'orders_no_index'
      ? TOTAL_ROWS
      : Math.max(plan.actualRows, rowsReturned);

    return {
      rowsExamined,
      rowsReturned,
      durationMs: +plan.executionTimeMs.toFixed(3),
      sample: sample.rows.map(mapOrder),
      plan,
    };
  } finally {
    client.release();
  }
}

function summarizePlan(planDocument: Record<string, any>): PlanSummary {
  const root = planDocument['Plan'];
  const nodes = flattenPlan(root);
  const scanNode = nodes.find(node => String(node['Node Type']).includes('Index'))
    ?? nodes.find(node => String(node['Node Type']).includes('Seq Scan'))
    ?? root;
  const actualRows = nodes.reduce((sum, node) => sum + Number(node['Actual Rows'] ?? 0), 0);
  const rowsRemovedByFilter = nodes.reduce((sum, node) => sum + Number(node['Rows Removed by Filter'] ?? 0), 0);

  return {
    nodeType: String(scanNode['Node Type'] ?? root['Node Type'] ?? 'Unknown'),
    indexName: scanNode['Index Name'] ? String(scanNode['Index Name']) : null,
    actualRows,
    rowsRemovedByFilter,
    executionTimeMs: Number(planDocument['Execution Time'] ?? 0),
  };
}

function flattenPlan(node: Record<string, any>): Record<string, any>[] {
  return [
    node,
    ...((node['Plans'] ?? []) as Record<string, any>[]).flatMap(child => flattenPlan(child)),
  ];
}

function mapOrder(row: OrderRow) {
  return {
    id: row.id,
    customerId: row.customer_id,
    status: row.status,
    amount: Number(row.amount),
    createdAt: row.created_at,
  };
}

indexingRouter.get('/scan', async (req: Request, res: Response) => {
  const customerId = customerIdFrom(req);
  const result = await runLookup('orders_no_index', customerId);
  res.json({
    method: 'PostgreSQL table without customer_id index',
    rowsExamined: result.rowsExamined,
    rowsReturned: result.rowsReturned,
    durationMs: result.durationMs,
    sample: result.sample,
    plan: result.plan,
    explanation: `Real PostgreSQL queried indexing_lab.orders_no_index. Plan node: ${result.plan.nodeType}.`,
  });
});

indexingRouter.get('/index', async (req: Request, res: Response) => {
  const customerId = customerIdFrom(req);
  const result = await runLookup('orders_indexed', customerId);
  res.json({
    method: 'PostgreSQL B-tree index lookup',
    rowsExamined: result.rowsExamined,
    rowsReturned: result.rowsReturned,
    durationMs: result.durationMs,
    sample: result.sample,
    plan: result.plan,
    explanation: `Real PostgreSQL queried indexing_lab.orders_indexed using idx_indexing_lab_orders_customer_id. Plan node: ${result.plan.nodeType}.`,
  });
});

indexingRouter.get('/compare', async (req: Request, res: Response) => {
  const customerId = customerIdFrom(req);
  const [scan, index] = await Promise.all([
    runLookup('orders_no_index', customerId),
    runLookup('orders_indexed', customerId),
  ]);
  const speedup = scan.durationMs > 0 ? scan.durationMs / Math.max(index.durationMs, 0.001) : 0;

  res.json({
    customerId,
    totalRows: TOTAL_ROWS,
    scan: {
      durationMs: scan.durationMs,
      rowsExamined: scan.rowsExamined,
      rowsReturned: scan.rowsReturned,
      planNode: scan.plan.nodeType,
    },
    index: {
      durationMs: index.durationMs,
      rowsExamined: index.rowsExamined,
      rowsReturned: index.rowsReturned,
      planNode: index.plan.nodeType,
      indexName: index.plan.indexName,
    },
    speedupX: +speedup.toFixed(1),
  });
});

indexingRouter.get('/stats', async (_req: Request, res: Response) => {
  await ensureIndexingLab();
  const stats = await pool.query<{
    total_rows: string;
    unique_customers: string;
    indexed_table: string;
    index_name: string;
  }>(`
    SELECT
      (SELECT COUNT(*)::text FROM indexing_lab.orders_indexed) AS total_rows,
      (SELECT COUNT(DISTINCT customer_id)::text FROM indexing_lab.orders_indexed) AS unique_customers,
      'indexing_lab.orders_indexed' AS indexed_table,
      'idx_indexing_lab_orders_customer_id' AS index_name
  `);
  const row = stats.rows[0];
  const totalRows = Number(row.total_rows);
  const uniqueCustomers = Number(row.unique_customers);

  res.json({
    totalRows,
    uniqueCustomers,
    avgOrdersPerCustomer: +(totalRows / uniqueCustomers).toFixed(1),
    indexSize: uniqueCustomers,
    indexedTable: row.indexed_table,
    indexName: row.index_name,
    database: 'PostgreSQL',
  });
});
