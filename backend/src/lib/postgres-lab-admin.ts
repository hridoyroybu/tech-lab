import { PoolClient } from 'pg';
import { AllocationLog, AllocationResult, LabError, withLabTx } from './postgres-lab';

// ─────────────────────────────────────────────────────────────
// Write side of the PostgreSQL lab: storages, products, customers,
// stock moves and the order lifecycle. Every function validates its
// input, runs in one transaction and throws LabError for anything the
// user should see.
// ─────────────────────────────────────────────────────────────

type Body = Record<string, unknown>;

const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SEGMENTS = ['consumer', 'business', 'enterprise'];
const PRIORITIES = ['standard', 'expedite', 'vip'];
const MAX_LINES = 20;

// ── input helpers ────────────────────────────────────────────

function text(body: Body, field: string, label: string, max = 80): string {
  const v = body[field];
  if (typeof v !== 'string' || !v.trim()) throw new LabError(400, `${label} is required.`);
  const s = v.trim();
  if (s.length > max) throw new LabError(400, `${label} must be at most ${max} characters.`);
  return s;
}

function optionalText(body: Body, field: string, max = 200): string | null {
  const v = body[field];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') throw new LabError(400, `${field} must be text.`);
  const s = v.trim();
  if (s.length > max) throw new LabError(400, `${field} must be at most ${max} characters.`);
  return s || null;
}

function code(value: unknown, label: string): string {
  const s = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!CODE.test(s)) {
    throw new LabError(400, `${label} must be 2-24 characters: letters, digits, "-" or "_" (e.g. WH-DHK).`);
  }
  return s;
}

function int(body: Body, field: string, label: string, min: number, max: number): number {
  const v = Number(body[field]);
  if (!Number.isInteger(v) || v < min || v > max) {
    throw new LabError(400, `${label} must be a whole number between ${min} and ${max}.`);
  }
  return v;
}

function money(body: Body, field: string, label: string): number {
  const v = Number(body[field]);
  if (!Number.isFinite(v) || v < 0 || v > 1_000_000) {
    throw new LabError(400, `${label} must be between 0 and 1,000,000.`);
  }
  return Math.round(v * 100) / 100;
}

function oneOf(body: Body, field: string, label: string, allowed: string[]): string {
  const v = body[field];
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new LabError(400, `${label} must be one of: ${allowed.join(', ')}.`);
  }
  return v;
}

function notFound(rowCount: number | null, what: string): void {
  if (!rowCount) throw new LabError(404, `${what} not found.`);
}

// ── storages (warehouses) ────────────────────────────────────

export async function createWarehouse(body: Body): Promise<string> {
  const id = code(body['warehouseId'], 'Storage code');
  const name = text(body, 'name', 'Name');
  const region = text(body, 'region', 'Region');
  const capacity = int(body, 'capacityUnits', 'Capacity', 1, 10_000_000);
  const priority = int(body, 'pickPriority', 'Pick priority', 1, 999);
  await withLabTx(c => c.query(
    `INSERT INTO postgres_lab.warehouses (warehouse_id, warehouse_name, region, capacity_units, pick_priority)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, name, region, capacity, priority],
  ));
  return `Storage ${id} created.`;
}

export async function updateWarehouse(idParam: string, body: Body): Promise<string> {
  const id = code(idParam, 'Storage code');
  const name = text(body, 'name', 'Name');
  const region = text(body, 'region', 'Region');
  const capacity = int(body, 'capacityUnits', 'Capacity', 1, 10_000_000);
  const priority = int(body, 'pickPriority', 'Pick priority', 1, 999);
  await withLabTx(async (c) => {
    const w = await c.query(
      `SELECT 1 FROM postgres_lab.warehouses WHERE warehouse_id = $1 FOR UPDATE`, [id]);
    notFound(w.rowCount, `Storage ${id}`);
    const used = await usedUnits(c, id);
    if (capacity < used) {
      throw new LabError(409, `${id} already holds ${used} units; capacity cannot go below that.`);
    }
    await c.query(
      `UPDATE postgres_lab.warehouses
       SET warehouse_name = $2, region = $3, capacity_units = $4, pick_priority = $5
       WHERE warehouse_id = $1`,
      [id, name, region, capacity, priority],
    );
  });
  return `Storage ${id} updated.`;
}

export async function deleteWarehouse(idParam: string): Promise<string> {
  const id = code(idParam, 'Storage code');
  await withLabTx(async (c) => {
    const w = await c.query(
      `SELECT 1 FROM postgres_lab.warehouses WHERE warehouse_id = $1 FOR UPDATE`, [id]);
    notFound(w.rowCount, `Storage ${id}`);
    if (await usedUnits(c, id) > 0) {
      throw new LabError(409, `${id} still holds stock. Remove or move the stock first.`);
    }
    const history = await c.query(
      `SELECT 1 FROM postgres_lab.shipments WHERE warehouse_id = $1 LIMIT 1`, [id]);
    if (history.rowCount) {
      throw new LabError(409, `${id} has shipped or allocated orders, so it is kept for history.`);
    }
    await c.query(`DELETE FROM postgres_lab.inventory WHERE warehouse_id = $1`, [id]);
    await c.query(`DELETE FROM postgres_lab.warehouses WHERE warehouse_id = $1`, [id]);
  });
  return `Storage ${id} deleted.`;
}

async function usedUnits(c: PoolClient, warehouseId: string): Promise<number> {
  const r = await c.query<{ used: number }>(
    `SELECT COALESCE(SUM(on_hand), 0)::int AS used FROM postgres_lab.inventory WHERE warehouse_id = $1`,
    [warehouseId],
  );
  return Number(r.rows[0].used);
}

// ── products ─────────────────────────────────────────────────

export async function createProduct(body: Body): Promise<string> {
  const sku = code(body['sku'], 'SKU');
  const name = text(body, 'name', 'Name');
  const category = text(body, 'category', 'Category', 40);
  const price = money(body, 'unitPrice', 'Unit price');
  const reorder = int(body, 'reorderPoint', 'Reorder point', 0, 1_000_000);
  await withLabTx(c => c.query(
    `INSERT INTO postgres_lab.products (sku, product_name, category, unit_price, reorder_point)
     VALUES ($1, $2, $3, $4, $5)`,
    [sku, name, category, price, reorder],
  ));
  return `Product ${sku} created.`;
}

export async function updateProduct(skuParam: string, body: Body): Promise<string> {
  const sku = code(skuParam, 'SKU');
  const name = text(body, 'name', 'Name');
  const category = text(body, 'category', 'Category', 40);
  const price = money(body, 'unitPrice', 'Unit price');
  const reorder = int(body, 'reorderPoint', 'Reorder point', 0, 1_000_000);
  // Price changes affect new orders only: order_items keeps its own unit_price.
  const r = await withLabTx(c => c.query(
    `UPDATE postgres_lab.products
     SET product_name = $2, category = $3, unit_price = $4, reorder_point = $5
     WHERE sku = $1`,
    [sku, name, category, price, reorder],
  ));
  notFound(r.rowCount, `Product ${sku}`);
  return `Product ${sku} updated. Existing orders keep their old price.`;
}

export async function deleteProduct(skuParam: string): Promise<string> {
  const sku = code(skuParam, 'SKU');
  await withLabTx(async (c) => {
    const p = await c.query(`SELECT 1 FROM postgres_lab.products WHERE sku = $1 FOR UPDATE`, [sku]);
    notFound(p.rowCount, `Product ${sku}`);
    const ordered = await c.query(`SELECT 1 FROM postgres_lab.order_items WHERE sku = $1 LIMIT 1`, [sku]);
    if (ordered.rowCount) throw new LabError(409, `${sku} appears on orders, so it cannot be deleted.`);
    const stock = await c.query<{ n: number }>(
      `SELECT COALESCE(SUM(on_hand), 0)::int AS n FROM postgres_lab.inventory WHERE sku = $1`, [sku]);
    if (Number(stock.rows[0].n) > 0) throw new LabError(409, `${sku} still has stock. Remove it first.`);
    await c.query(`DELETE FROM postgres_lab.inventory WHERE sku = $1`, [sku]);
    await c.query(`DELETE FROM postgres_lab.products WHERE sku = $1`, [sku]);
  });
  return `Product ${sku} deleted.`;
}

// ── customers ────────────────────────────────────────────────

function customerFields(body: Body) {
  const name = text(body, 'name', 'Name');
  const email = text(body, 'email', 'Email', 120).toLowerCase();
  if (!EMAIL.test(email)) throw new LabError(400, 'Email is not valid.');
  const segment = oneOf(body, 'segment', 'Segment', SEGMENTS);
  const city = text(body, 'city', 'City', 60);
  return { name, email, segment, city };
}

export async function createCustomer(body: Body): Promise<string> {
  const f = customerFields(body);
  const r = await withLabTx(c => c.query<{ customer_id: string }>(
    `INSERT INTO postgres_lab.customers (customer_id, customer_name, email, segment, city)
     VALUES ('C-' || nextval('postgres_lab.customer_seq'), $1, $2, $3, $4)
     RETURNING customer_id`,
    [f.name, f.email, f.segment, f.city],
  ));
  return `Customer ${r.rows[0].customer_id} created.`;
}

export async function updateCustomer(id: string, body: Body): Promise<string> {
  const f = customerFields(body);
  const r = await withLabTx(c => c.query(
    `UPDATE postgres_lab.customers
     SET customer_name = $2, email = $3, segment = $4, city = $5
     WHERE customer_id = $1`,
    [id, f.name, f.email, f.segment, f.city],
  ));
  notFound(r.rowCount, `Customer ${id}`);
  return `Customer ${id} updated.`;
}

export async function deleteCustomer(id: string): Promise<string> {
  await withLabTx(async (c) => {
    const orders = await c.query(`SELECT 1 FROM postgres_lab.orders WHERE customer_id = $1 LIMIT 1`, [id]);
    if (orders.rowCount) throw new LabError(409, `${id} has orders, so it cannot be deleted.`);
    const r = await c.query(`DELETE FROM postgres_lab.customers WHERE customer_id = $1`, [id]);
    notFound(r.rowCount, `Customer ${id}`);
  });
  return `Customer ${id} deleted.`;
}

// ── stock ────────────────────────────────────────────────────

/**
 * receive: add units. remove: take units out (damage, loss).
 * count: a physical count sets the exact on-hand number.
 * Reserved units can never be removed, and a storage can never go over capacity.
 */
export async function moveStock(body: Body): Promise<string> {
  const warehouseId = code(body['warehouseId'], 'Storage');
  const sku = code(body['sku'], 'SKU');
  const mode = oneOf(body, 'mode', 'Mode', ['receive', 'remove', 'count']);
  const quantity = int(body, 'quantity', 'Quantity', mode === 'count' ? 0 : 1, 1_000_000);
  const note = optionalText(body, 'note');

  return withLabTx(async (c) => {
    // Lock the storage row first: two receipts into the same storage
    // then run one after the other and the capacity check stays correct.
    const w = await c.query<{ capacity_units: number }>(
      `SELECT capacity_units FROM postgres_lab.warehouses WHERE warehouse_id = $1 FOR UPDATE`,
      [warehouseId],
    );
    notFound(w.rowCount, `Storage ${warehouseId}`);
    const p = await c.query(`SELECT 1 FROM postgres_lab.products WHERE sku = $1`, [sku]);
    notFound(p.rowCount, `Product ${sku}`);

    await c.query(
      `INSERT INTO postgres_lab.inventory (warehouse_id, sku, on_hand, reserved)
       VALUES ($1, $2, 0, 0) ON CONFLICT (warehouse_id, sku) DO NOTHING`,
      [warehouseId, sku],
    );
    const row = await c.query<{ on_hand: number; reserved: number }>(
      `SELECT on_hand, reserved FROM postgres_lab.inventory
       WHERE warehouse_id = $1 AND sku = $2 FOR UPDATE`,
      [warehouseId, sku],
    );
    const onHand = Number(row.rows[0].on_hand);
    const reserved = Number(row.rows[0].reserved);
    const next = mode === 'receive' ? onHand + quantity : mode === 'remove' ? onHand - quantity : quantity;

    if (next < reserved) {
      throw new LabError(409,
        `${reserved} unit(s) of ${sku} at ${warehouseId} are reserved by orders. On-hand cannot go below ${reserved}.`);
    }
    const capacity = Number(w.rows[0].capacity_units);
    const usedAfter = (await usedUnits(c, warehouseId)) - onHand + next;
    if (usedAfter > capacity) {
      throw new LabError(409,
        `${warehouseId} would hold ${usedAfter} units but its capacity is ${capacity}.`);
    }

    const delta = next - onHand;
    if (delta === 0) return `No change: ${sku} at ${warehouseId} is already ${next}.`;
    await c.query(
      `UPDATE postgres_lab.inventory SET on_hand = $3 WHERE warehouse_id = $1 AND sku = $2`,
      [warehouseId, sku, next],
    );
    await c.query(
      `INSERT INTO postgres_lab.stock_movements (warehouse_id, sku, reason, delta_on_hand, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [warehouseId, sku, mode, delta, note],
    );
    return `${sku} at ${warehouseId}: ${onHand} -> ${next} on hand.`;
  });
}

// ── orders ───────────────────────────────────────────────────

interface LineInput { sku: string; quantity: number }

function orderLines(body: Body): LineInput[] {
  const raw = body['lines'];
  if (!Array.isArray(raw) || raw.length === 0) throw new LabError(400, 'An order needs at least one line.');
  if (raw.length > MAX_LINES) throw new LabError(400, `An order can have at most ${MAX_LINES} lines.`);
  // Same SKU twice is merged: order_items has UNIQUE (order_id, sku).
  const merged = new Map<string, number>();
  for (const item of raw as Body[]) {
    const sku = code(item?.['sku'], 'SKU');
    const qty = int(item ?? {}, 'quantity', `Quantity for ${sku}`, 1, 100_000);
    merged.set(sku, (merged.get(sku) ?? 0) + qty);
  }
  return [...merged].map(([sku, quantity]) => ({ sku, quantity }));
}

async function insertLines(c: PoolClient, orderId: string, lines: LineInput[]): Promise<void> {
  // unit_price is copied from the product now, so later price edits
  // don't change what this customer was quoted.
  const r = await c.query(
    `INSERT INTO postgres_lab.order_items (order_id, line_no, sku, quantity, unit_price)
     SELECT $1, l.ord::int, p.sku, l.qty, p.unit_price
     FROM unnest($2::text[], $3::int[]) WITH ORDINALITY AS l(sku, qty, ord)
     JOIN postgres_lab.products p ON p.sku = l.sku`,
    [orderId, lines.map(l => l.sku), lines.map(l => l.quantity)],
  );
  if (r.rowCount !== lines.length) {
    const known = await c.query<{ sku: string }>(
      `SELECT sku FROM postgres_lab.products WHERE sku = ANY($1::text[])`, [lines.map(l => l.sku)]);
    const missing = lines.map(l => l.sku).filter(s => !known.rows.some(k => k.sku === s));
    throw new LabError(400, `Unknown product: ${missing.join(', ')}.`);
  }
}

function orderDate(body: Body): string | null {
  const v = body['orderDate'];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new LabError(400, 'Order date must look like 2026-12-31.');
  }
  return v;
}

export async function createOrder(body: Body): Promise<string> {
  const customerId = text(body, 'customerId', 'Customer', 40);
  const priority = oneOf(body, 'priority', 'Priority', PRIORITIES);
  const date = orderDate(body);
  const note = optionalText(body, 'note');
  const lines = orderLines(body);

  return withLabTx(async (c) => {
    const cust = await c.query(`SELECT 1 FROM postgres_lab.customers WHERE customer_id = $1`, [customerId]);
    notFound(cust.rowCount, `Customer ${customerId}`);
    const o = await c.query<{ order_id: string }>(
      `INSERT INTO postgres_lab.orders (order_id, customer_id, status, priority, order_date, note)
       VALUES ('ORD-' || nextval('postgres_lab.order_seq'), $1, 'pending', $2, COALESCE($3::date, CURRENT_DATE), $4)
       RETURNING order_id`,
      [customerId, priority, date, note],
    );
    const orderId = o.rows[0].order_id;
    await insertLines(c, orderId, lines);
    return `Order ${orderId} created with ${lines.length} line(s).`;
  });
}

/** Edit customer, priority, date, note and lines while nothing is reserved yet. */
export async function updateOrder(orderId: string, body: Body): Promise<string> {
  const customerId = text(body, 'customerId', 'Customer', 40);
  const priority = oneOf(body, 'priority', 'Priority', PRIORITIES);
  const date = orderDate(body);
  const note = optionalText(body, 'note');
  const lines = orderLines(body);

  return withLabTx(async (c) => {
    const status = await lockOrder(c, orderId);
    if (status !== 'pending' && status !== 'backordered') {
      throw new LabError(409, `Order is ${status}. Release it first to edit it.`);
    }
    const held = await c.query(
      `SELECT 1 FROM postgres_lab.stock_reservations WHERE order_id = $1 LIMIT 1`, [orderId]);
    if (held.rowCount) throw new LabError(409, 'Order still has reservations. Release it first.');
    const cust = await c.query(`SELECT 1 FROM postgres_lab.customers WHERE customer_id = $1`, [customerId]);
    notFound(cust.rowCount, `Customer ${customerId}`);

    await c.query(
      `UPDATE postgres_lab.orders
       SET customer_id = $2, priority = $3, order_date = COALESCE($4::date, order_date),
           note = $5, status = 'pending'
       WHERE order_id = $1`,
      [orderId, customerId, priority, date, note],
    );
    await c.query(`DELETE FROM postgres_lab.order_items WHERE order_id = $1`, [orderId]);
    await insertLines(c, orderId, lines);
    return `Order ${orderId} updated.`;
  });
}

async function lockOrder(c: PoolClient, orderId: string): Promise<string> {
  const r = await c.query<{ status: string }>(
    `SELECT status FROM postgres_lab.orders WHERE order_id = $1 FOR UPDATE`, [orderId]);
  notFound(r.rowCount, `Order ${orderId}`);
  return r.rows[0].status;
}

/** Gives every held unit of an order back to available stock. */
async function releaseHeld(c: PoolClient, orderId: string, logs: AllocationLog[]): Promise<number> {
  const held = await c.query<{ warehouse_id: string; sku: string; quantity: number }>(
    `SELECT r.warehouse_id, r.sku, SUM(r.quantity)::int AS quantity
     FROM postgres_lab.stock_reservations r
     WHERE r.order_id = $1 AND r.status = 'held'
     GROUP BY r.warehouse_id, r.sku
     ORDER BY r.sku, r.warehouse_id`,
    [orderId],
  );
  for (const h of held.rows) {
    await c.query(
      `UPDATE postgres_lab.inventory SET reserved = reserved - $3
       WHERE warehouse_id = $1 AND sku = $2`,
      [h.warehouse_id, h.sku, h.quantity],
    );
    await c.query(
      `INSERT INTO postgres_lab.stock_movements (warehouse_id, sku, reason, delta_reserved, ref)
       VALUES ($1, $2, 'release', $3, $4)`,
      [h.warehouse_id, h.sku, -h.quantity, orderId],
    );
    logs.push({ step: 'RELEASE', detail: `Returned ${h.quantity} x ${h.sku} at ${h.warehouse_id} to available stock.` });
  }
  await c.query(`DELETE FROM postgres_lab.stock_reservations WHERE order_id = $1 AND status = 'held'`, [orderId]);
  await c.query(`DELETE FROM postgres_lab.shipments WHERE order_id = $1 AND status <> 'shipped'`, [orderId]);
  return held.rowCount ?? 0;
}

export async function releaseOrder(orderId: string): Promise<AllocationResult> {
  const logs: AllocationLog[] = [{ step: 'BEGIN', detail: 'Started one transaction to release the order.' }];
  return withLabTx(async (c) => {
    const status = await lockOrder(c, orderId);
    if (status !== 'allocated' && status !== 'backordered') {
      return { success: false, orderId, status, logs: [...logs, { step: 'SKIP', detail: `Order is ${status}; only allocated or backordered orders can be released.` }] };
    }
    const n = await releaseHeld(c, orderId, logs);
    await c.query(`UPDATE postgres_lab.orders SET status = 'pending' WHERE order_id = $1`, [orderId]);
    if (!n) logs.push({ step: 'RELEASE', detail: 'Nothing was reserved.' });
    logs.push({ step: 'COMMIT', detail: 'Order is pending again; stock is available to other orders.' });
    return { success: true, orderId, status: 'pending', logs };
  });
}

export async function cancelOrder(orderId: string): Promise<AllocationResult> {
  const logs: AllocationLog[] = [{ step: 'BEGIN', detail: 'Started one transaction to cancel the order.' }];
  return withLabTx(async (c) => {
    const status = await lockOrder(c, orderId);
    if (status === 'shipped' || status === 'cancelled') {
      return { success: false, orderId, status, logs: [...logs, { step: 'SKIP', detail: `Order is already ${status}.` }] };
    }
    await releaseHeld(c, orderId, logs);
    await c.query(`UPDATE postgres_lab.orders SET status = 'cancelled' WHERE order_id = $1`, [orderId]);
    logs.push({ step: 'COMMIT', detail: 'Order cancelled. Its rows stay for history.' });
    return { success: true, orderId, status: 'cancelled', logs };
  });
}

/**
 * Ship: reserved units physically leave. on_hand and reserved both go down,
 * reservations become 'shipped' (kept as history), shipments are marked shipped.
 */
export async function shipOrder(orderId: string): Promise<AllocationResult> {
  const logs: AllocationLog[] = [{ step: 'BEGIN', detail: 'Started one transaction to ship the order.' }];
  return withLabTx(async (c) => {
    const status = await lockOrder(c, orderId);
    if (status !== 'allocated') {
      return { success: false, orderId, status, logs: [...logs, { step: 'SKIP', detail: `Order is ${status}; only allocated orders can ship.` }] };
    }
    const held = await c.query<{ warehouse_id: string; sku: string; quantity: number }>(
      `SELECT warehouse_id, sku, SUM(quantity)::int AS quantity
       FROM postgres_lab.stock_reservations
       WHERE order_id = $1 AND status = 'held'
       GROUP BY warehouse_id, sku
       ORDER BY sku, warehouse_id`,
      [orderId],
    );
    for (const h of held.rows) {
      await c.query(
        `UPDATE postgres_lab.inventory
         SET on_hand = on_hand - $3, reserved = reserved - $3
         WHERE warehouse_id = $1 AND sku = $2`,
        [h.warehouse_id, h.sku, h.quantity],
      );
      await c.query(
        `INSERT INTO postgres_lab.stock_movements (warehouse_id, sku, reason, delta_on_hand, delta_reserved, ref)
         VALUES ($1, $2, 'ship', $3, $3, $4)`,
        [h.warehouse_id, h.sku, -h.quantity, orderId],
      );
      logs.push({ step: 'SHIP', detail: `${h.quantity} x ${h.sku} left ${h.warehouse_id} (on hand and reserved both -${h.quantity}).` });
    }
    await c.query(
      `UPDATE postgres_lab.stock_reservations SET status = 'shipped' WHERE order_id = $1 AND status = 'held'`,
      [orderId]);
    await c.query(`UPDATE postgres_lab.shipments SET status = 'shipped' WHERE order_id = $1`, [orderId]);
    await c.query(`UPDATE postgres_lab.orders SET status = 'shipped' WHERE order_id = $1`, [orderId]);
    logs.push({ step: 'COMMIT', detail: 'Stock, reservations, shipments and order status changed together.' });
    return { success: true, orderId, status: 'shipped', logs };
  });
}

export async function deleteOrder(orderId: string): Promise<string> {
  await withLabTx(async (c) => {
    const status = await lockOrder(c, orderId);
    if (status === 'allocated' || status === 'shipped') {
      throw new LabError(409, `Order is ${status}. Only pending, backordered or cancelled orders can be deleted.`);
    }
    const held = await c.query(
      `SELECT 1 FROM postgres_lab.stock_reservations WHERE order_id = $1 AND status = 'held' LIMIT 1`, [orderId]);
    if (held.rowCount) throw new LabError(409, 'Order still holds stock. Release or cancel it first.');
    await c.query(`DELETE FROM postgres_lab.shipments WHERE order_id = $1`, [orderId]);
    await c.query(`DELETE FROM postgres_lab.orders WHERE order_id = $1`, [orderId]);
  });
  return `Order ${orderId} deleted.`;
}
