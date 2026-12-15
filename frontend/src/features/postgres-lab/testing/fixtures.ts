// Shared test data for the PostgreSQL lab: Jest unit specs and the Playwright
// UI tests (mocked API) both use it, so the fake backend looks the same everywhere.
// It mirrors the backend's sample data (see backend/src/lib/postgres-lab.ts).
import type {
  ActionResponse, Dashboard, LabOrder, LabSummary, OrderStatus, WriteResponse,
} from '../postgres-lab.api';

function order(orderId: string, customerId: string, customer: string, priority: LabOrder['priority'],
  status: OrderStatus, lines: [string, string, number, number][]): LabOrder {
  return {
    orderId, customerId, customer, segment: 'enterprise', status, priority,
    orderDate: '2026-06-21', note: null,
    totalAmount: lines.reduce((n, [, , q, p]) => n + q * p, 0),
    lines: lines.map(([sku, productName, quantity, unitPrice], i) => ({
      lineNo: i + 1, sku, productName, quantity, unitPrice, reserved: 0, shipped: 0,
    })),
  };
}

export function sampleSummary(): LabSummary {
  return {
    counts: [
      { table: 'customers', rows: 3 }, { table: 'inventory', rows: 11 }, { table: 'order_items', rows: 9 },
      { table: 'orders', rows: 4 }, { table: 'products', rows: 4 }, { table: 'shipments', rows: 0 },
      { table: 'stock_movements', rows: 11 }, { table: 'stock_reservations', rows: 0 }, { table: 'warehouses', rows: 3 },
    ],
    orders: [
      order('ORD-9001', 'C-100', 'Northwind Clinics', 'vip', 'pending',
        [['SKU-LAP-14', '14 inch field laptop', 5, 980], ['SKU-DCK-USB', 'USB-C dock', 5, 145], ['SKU-MON-27', '27 inch monitor', 3, 310]]),
      order('ORD-9004', 'C-100', 'Northwind Clinics', 'vip', 'backordered',
        [['SKU-KIT-OPS', 'Clinic operations kit', 4, 1250], ['SKU-LAP-14', '14 inch field laptop', 4, 980]]),
      order('ORD-9002', 'C-101', 'Aster Retail', 'expedite', 'allocated',
        [['SKU-MON-27', '27 inch monitor', 6, 310], ['SKU-DCK-USB', 'USB-C dock', 6, 145]]),
      order('ORD-9003', 'C-102', 'Mira Home Office', 'standard', 'shipped',
        [['SKU-LAP-14', '14 inch field laptop', 2, 980], ['SKU-DCK-USB', 'USB-C dock', 1, 145]]),
    ],
    inventory: [
      { warehouseId: 'WH-DHK', warehouseName: 'Dhaka Central DC', sku: 'SKU-LAP-14', productName: '14 inch field laptop', onHand: 8, reserved: 0, available: 8, reorderPoint: 4 },
      { warehouseId: 'WH-CTG', warehouseName: 'Chittagong Port DC', sku: 'SKU-LAP-14', productName: '14 inch field laptop', onHand: 3, reserved: 0, available: 3, reorderPoint: 4 },
      { warehouseId: 'WH-DHK', warehouseName: 'Dhaka Central DC', sku: 'SKU-DCK-USB', productName: 'USB-C dock', onHand: 18, reserved: 6, available: 12, reorderPoint: 8 },
      { warehouseId: 'WH-DHK', warehouseName: 'Dhaka Central DC', sku: 'SKU-KIT-OPS', productName: 'Clinic operations kit', onHand: 2, reserved: 0, available: 2, reorderPoint: 2 },
      { warehouseId: 'WH-CTG', warehouseName: 'Chittagong Port DC', sku: 'SKU-KIT-OPS', productName: 'Clinic operations kit', onHand: 1, reserved: 0, available: 1, reorderPoint: 2 },
    ],
    backorders: [
      { order_id: 'ORD-9004', line_no: 1, sku: 'SKU-KIT-OPS', product_name: 'Clinic operations kit', requested: 4, available_network_wide: 3 },
    ],
    reservations: [],
    warehouses: [
      { warehouseId: 'WH-DHK', name: 'Dhaka Central DC', region: 'Dhaka', capacityUnits: 4000, pickPriority: 1, usedUnits: 32, skuCount: 4 },
      { warehouseId: 'WH-CTG', name: 'Chittagong Port DC', region: 'Chittagong', capacityUnits: 2500, pickPriority: 2, usedUnits: 19, skuCount: 4 },
      { warehouseId: 'WH-SYL', name: 'Sylhet Micro Fulfillment', region: 'Sylhet', capacityUnits: 900, pickPriority: 3, usedUnits: 6, skuCount: 3 },
    ],
    products: [
      { sku: 'SKU-DCK-USB', name: 'USB-C dock', category: 'accessories', unitPrice: 145, reorderPoint: 8, onHand: 27, reserved: 6 },
      { sku: 'SKU-KIT-OPS', name: 'Clinic operations kit', category: 'bundles', unitPrice: 1250, reorderPoint: 2, onHand: 3, reserved: 0 },
      { sku: 'SKU-LAP-14', name: '14 inch field laptop', category: 'devices', unitPrice: 980, reorderPoint: 4, onHand: 12, reserved: 0 },
      { sku: 'SKU-MON-27', name: '27 inch monitor', category: 'devices', unitPrice: 310, reorderPoint: 5, onHand: 15, reserved: 0 },
    ],
    customers: [
      { customerId: 'C-101', name: 'Aster Retail', email: 'supply@aster.example', segment: 'business', city: 'Chittagong', orderCount: 1 },
      { customerId: 'C-102', name: 'Mira Home Office', email: 'mira@example.com', segment: 'consumer', city: 'Sylhet', orderCount: 1 },
      { customerId: 'C-100', name: 'Northwind Clinics', email: 'ops@northwind.example', segment: 'enterprise', city: 'Dhaka', orderCount: 2 },
    ],
    movements: [
      { id: 1, at: '2026-12-15T08:00:00.000Z', warehouseId: 'WH-DHK', sku: 'SKU-LAP-14', reason: 'opening', deltaOnHand: 8, deltaReserved: 0, ref: null, note: 'sample data' },
    ],
    checks: [
      { name: 'inventory.reserved = sum of held reservations', ok: true, detail: 'Every stock row matches its reservations.' },
      { name: 'storage on-hand <= capacity', ok: true, detail: 'No storage is over capacity.' },
      { name: 'allocated orders are fully reserved', ok: true, detail: 'Every allocated line has exactly its quantity reserved.' },
    ],
    relationships: [
      { from: 'orders.customer_id', to: 'customers.customer_id', type: 'foreign key', note: 'Every order belongs to one customer.' },
    ],
    sql: { schema: 'CREATE TABLE inventory (...);', allocation: 'BEGIN; ... COMMIT;', analytics: 'SELECT ...;' },
  };
}

/** An empty lab (after "Clear all data"). */
export function emptySummary(): LabSummary {
  const s = sampleSummary();
  return {
    ...s,
    counts: s.counts.map(c => ({ ...c, rows: 0 })),
    orders: [], inventory: [], backorders: [], reservations: [], warehouses: [], products: [], customers: [], movements: [],
  };
}

export function sampleDashboard(): Dashboard {
  return {
    generatedAt: '2026-12-15T08:00:00.000Z',
    kpis: {
      openOrders: 4, openValue: 20310, readyOrders: 0, readyValue: 0, shippedOrders: 0, shippedValue: 0,
      fillRatePct: 0, orderedUnits: 36, coveredUnits: 0, stockValue: 24075,
      atRiskOrders: 1, valueAtRisk: 8920, productsNeedingAction: 2,
    },
    pipeline: [
      { status: 'pending', orders: 4, units: 36, value: 20310 },
      { status: 'backordered', orders: 0, units: 0, value: 0 },
      { status: 'allocated', orders: 0, units: 0, value: 0 },
      { status: 'shipped', orders: 0, units: 0, value: 0 },
      { status: 'cancelled', orders: 0, units: 0, value: 0 },
    ],
    storages: [
      { warehouseId: 'WH-DHK', name: 'Dhaka Central DC', capacity: 4000, onHand: 32, reserved: 0, free: 32, usedPct: 0.8, stockValue: 14190 },
      { warehouseId: 'WH-CTG', name: 'Chittagong Port DC', capacity: 2500, onHand: 19, reserved: 0, free: 19, usedPct: 0.8, stockValue: 7850 },
    ],
    trend: Array.from({ length: 14 }, (_, i) => ({
      day: `2026-12-${String(i + 2).padStart(2, '0')}`, ordersCreated: i === 13 ? 4 : 0, unitsReceived: 0, unitsShipped: 0,
    })),
    stockHealth: [
      { sku: 'SKU-KIT-OPS', name: 'Clinic operations kit', unitPrice: 1250, onHand: 3, reserved: 0, available: 3, openDemand: 4, openOrders: 1,
        net: -1, reorderPoint: 2, shipped14d: 0, daysOfCover: null, status: 'short', suggested: 5 },
      { sku: 'SKU-LAP-14', name: '14 inch field laptop', unitPrice: 980, onHand: 12, reserved: 0, available: 12, openDemand: 11, openOrders: 3,
        net: 1, reorderPoint: 4, shipped14d: 0, daysOfCover: null, status: 'reorder', suggested: 7 },
    ],
    blockers: [{ sku: 'SKU-KIT-OPS', orders: 1, shortUnits: 1, valueAtRisk: 8920 }],
    atRiskOrders: [{ orderId: 'ORD-9004', customer: 'Northwind Clinics', priority: 'vip', value: 8920, blockedBy: ['SKU-KIT-OPS'], shortUnits: 1 }],
    customers: [{ customerId: 'C-100', name: 'Northwind Clinics', segment: 'enterprise', orders: 2, value: 15475, shippedValue: 0 }],
    insights: [{ severity: 'critical', title: '1 order can not be filled', detail: 'SKU-KIT-OPS is short by 1 unit.' }],
    sql: {
      pipeline: 'SELECT status FROM orders', fillRate: 'SELECT 1', storages: 'SELECT 1', trend: 'SELECT 1',
      stockHealth: 'SELECT 1', atRisk: 'SELECT 1', customers: 'SELECT 1',
    },
  };
}

export function writeResponse(message: string, summary: LabSummary = sampleSummary()): WriteResponse {
  return { message, summary };
}

export function actionResponse(orderId: string, status: string, success = true, summary: LabSummary = sampleSummary()): ActionResponse {
  return {
    result: {
      success, orderId, status,
      logs: [
        { step: 'BEGIN', detail: 'Started one transaction.' },
        { step: success ? 'COMMIT' : 'BACKORDER', detail: success ? 'Committed.' : 'Short on stock.' },
      ],
    },
    summary,
  };
}
