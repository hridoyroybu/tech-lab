// The shapes that inventory-hub sends and receives.

export type OrderStatus = 'pending' | 'backordered' | 'processing' | 'allocated' | 'shipped' | 'cancelled';
export type Priority = 'standard' | 'expedite' | 'vip';
export type Segment = 'consumer' | 'business' | 'enterprise';
export type ShipmentStatus = 'created' | 'packed' | 'shipped';
export type StockMode = 'receive' | 'remove' | 'count';
export type OrderAction = 'allocate' | 'ship' | 'release' | 'cancel';

export const ORDER_STATUSES: OrderStatus[] = ['pending', 'backordered', 'processing', 'allocated', 'shipped', 'cancelled'];
export const PRIORITIES: Priority[] = ['standard', 'expedite', 'vip'];
export const SEGMENTS: Segment[] = ['consumer', 'business', 'enterprise'];

export interface Region { regionId: string; name: string; shardId: number }
export interface Me { email: string; isAdmin: boolean; regions: Region[] }

export interface List<T> { items: T[]; unavailableShards: number[] }
export interface Page<T> extends List<T> { total: number; nextCursor: string | null }

export interface Product {
  sku: string; name: string; category: string; unitPrice: number; reorderPoint: number;
  archived: boolean; version: number; onHand: number; reserved: number;
}
export type ProductInput = Pick<Product, 'sku' | 'name' | 'category' | 'unitPrice' | 'reorderPoint'> & { version?: number };

export interface Customer { customerId: string; name: string; email: string; segment: Segment; city: string; version: number; orderCount: number }
export type CustomerInput = Pick<Customer, 'name' | 'email' | 'segment' | 'city'> & { version?: number };

export interface Storage {
  storageId: string; regionId: string; name: string; capacityUnits: number; pickPriority: number;
  version: number; usedUnits: number; skuCount: number; shardId: number;
}
export interface StorageInput { regionId: string; code: string; name: string; capacityUnits: number; pickPriority: number; version?: number }

export interface StockRow { storageId: string; sku: string; productName: string; onHand: number; reserved: number; available: number; reorderPoint: number }
export interface StockInput { storageId: string; sku: string; mode: StockMode; quantity: number; note?: string }
export interface Movement { id: string; createdAt: string; storageId: string; sku: string; reason: string; deltaOnHand: number; deltaReserved: number; ref: string | null; note: string | null }

export interface OrderSummary {
  orderId: string; regionId: string; customerId: string; customerName: string; customerSegment: Segment;
  status: OrderStatus; priority: Priority; orderDate: string; note: string | null; units: number; total: number;
  remoteShards: number[]; createdAt: string; version: number;
}
export interface OrderDetail extends OrderSummary {
  homeShard: number;
  lines: { lineNo: number; sku: string; productName: string; quantity: number; unitPrice: number; allocatedQty: number; shippedQty: number }[];
  reservations: { lineNo: number; sku: string; storageId: string; quantity: number; status: string; shardId: number }[];
  shipments: { shipmentId: string; storageId: string; units: number; status: ShipmentStatus; shardId: number }[];
  unavailableShards: number[];
}
export interface OrderInput {
  regionId?: string; customerId: string; priority: Priority; orderDate?: string; note?: string;
  lines: { sku: string; quantity: number }[]; version?: number;
}
export interface OrderFilter { q: string; status: string; priority: string; regionId: string; sku: string; from: string; to: string }
export interface Step { shardId: number; text: string }
export interface ActionResult { finished: boolean; steps: Step[]; order: OrderDetail }

export interface Shipment {
  shipmentId: string; orderId: string; storageId: string; units: number; status: ShipmentStatus;
  createdAt: string; shippedAt: string | null; shardId: number;
}

export interface ImportJob {
  jobId: number; orderCount: number; status: 'queued' | 'running' | 'done' | 'failed';
  progress: number; message: string; createdAt: string; finishedAt: string | null;
}

export type Severity = 'critical' | 'warning' | 'info' | 'good';
export type StockStatus = 'short' | 'reorder' | 'ok';
export interface StockHealthRow {
  sku: string; name: string; reorderPoint: number; onHand: number; reserved: number; available: number;
  openDemand: number; openOrders: number; net: number; shipped14d: number; daysOfCover: number | null; status: StockStatus; suggested: number;
}
export interface Dashboard {
  generatedAt: string;
  /** True = a database is down; these are the last numbers we know. */
  stale: boolean;
  kpis: {
    openOrders: number; openValue: number; readyOrders: number; readyValue: number; shippedOrders: number; shippedValue: number;
    fillRatePct: number | null; orderedUnits: number; coveredUnits: number; stockValue: number;
    atRiskOrders: number; valueAtRisk: number; productsNeedingAction: number;
  };
  pipeline: { status: OrderStatus; orders: number; units: number; value: number }[];
  storages: { storageId: string; regionId: string; name: string; shardId: number; capacity: number; onHand: number; reserved: number; free: number; usedPct: number; stockValue: number }[];
  trend: { day: string; ordersCreated: number; unitsReceived: number; unitsShipped: number }[];
  stockHealth: StockHealthRow[];
  blockers: { sku: string; orders: number; shortUnits: number; valueAtRisk: number }[];
  atRiskOrders: { orderId: string; customerName: string; priority: Priority; value: number; blockedBy: string[]; shortUnits: number }[];
  customers: { customerId: string; name: string; segment: Segment; orders: number; value: number; shippedValue: number }[];
  insights: { severity: Severity; title: string; detail: string }[];
  sql: Record<string, string>;
}

export interface DatabaseHealth {
  up: boolean; sizeMb: number; connections: number; rowsRead: number; rowsWritten: number;
  cacheHitPct: number | null; lagSeconds: number | null; following: boolean | null;
}
export interface ShardInfo {
  shardId: number; regions: string[]; primary: DatabaseHealth; replica: DatabaseHealth | null;
  rows: { table: string; rows: number }[]; waitingSagas: number | null;
}
export interface TrailEntry {
  at: string; method: string; path: string; status: number; ms: number; instance: string;
  databases: { database: string; queries: number; ms: number }[]; cache: { key: string; hit: boolean }[];
}
export interface Monitoring {
  catalog: DatabaseHealth; shards: ShardInfo[]; cacheUp: boolean;
  instances: { name: string; role: string; startedAt: string; memoryMb: number }[];
  requests: TrailEntry[];
}
export interface Check { name: string; explanation: string; ok: boolean | null; problems: number }
interface Measured { ms: number; pagesRead: number; steps: string[] }
export interface IndexComparison { title: string; index: string; sql: string; shardId: number; withIndex: Measured; withoutIndex: Measured }
