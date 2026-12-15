import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface TableCount { table: string; rows: number; }

export interface OrderLine {
  lineNo: number;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  reserved: number;
  shipped: number;
}

export type OrderStatus = 'pending' | 'allocated' | 'backordered' | 'shipped' | 'cancelled';
export type Priority = 'standard' | 'expedite' | 'vip';

export interface LabOrder {
  orderId: string;
  customerId: string;
  customer: string;
  segment: string;
  status: OrderStatus;
  priority: Priority;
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

export interface Warehouse {
  warehouseId: string;
  name: string;
  region: string;
  capacityUnits: number;
  pickPriority: number;
  usedUnits: number;
  skuCount: number;
}

export interface Product {
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  reorderPoint: number;
  onHand: number;
  reserved: number;
}

export interface Customer {
  customerId: string;
  name: string;
  email: string;
  segment: 'consumer' | 'business' | 'enterprise';
  city: string;
  orderCount: number;
}

export interface Movement {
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

export interface ConsistencyCheck { name: string; ok: boolean; detail: string; }
export interface Relationship { from: string; to: string; type: string; note: string; }

export interface BackorderRow {
  order_id: string;
  line_no: number;
  sku: string;
  product_name: string;
  requested: number;
  available_network_wide: number;
}

export interface ReservationRow {
  order_id: string;
  line_no: number;
  warehouse_id: string;
  sku: string;
  quantity: number;
  shipment_id: string | null;
}

export interface LabSummary {
  counts: TableCount[];
  orders: LabOrder[];
  inventory: InventoryRow[];
  backorders: BackorderRow[];
  reservations: ReservationRow[];
  warehouses: Warehouse[];
  products: Product[];
  customers: Customer[];
  movements: Movement[];
  checks: ConsistencyCheck[];
  relationships: Relationship[];
  sql: { schema: string; allocation: string; analytics: string };
}

export interface TxLog { step: string; detail: string; sql?: string; }
export interface TxResult { success: boolean; orderId: string; status: string; logs: TxLog[]; }

export interface WriteResponse { message: string; summary: LabSummary; }
export interface ActionResponse { result: TxResult; summary: LabSummary; }

export interface WarehouseInput { warehouseId: string; name: string; region: string; capacityUnits: number; pickPriority: number; }
export interface ProductInput { sku: string; name: string; category: string; unitPrice: number; reorderPoint: number; }
export interface CustomerInput { name: string; email: string; segment: string; city: string; }
export interface StockInput { warehouseId: string; sku: string; mode: 'receive' | 'remove' | 'count'; quantity: number; note: string; }
export interface OrderInput {
  customerId: string;
  priority: Priority;
  orderDate: string;
  note: string;
  lines: { sku: string; quantity: number }[];
}

export type OrderAction = 'allocate' | 'release' | 'ship' | 'cancel';

// ── dashboard ────────────────────────────────────────────────

export type Severity = 'critical' | 'warning' | 'info' | 'good';
export type StockStatus = 'short' | 'reorder' | 'ok';

export interface Dashboard {
  generatedAt: string;
  kpis: {
    openOrders: number; openValue: number;
    readyOrders: number; readyValue: number;
    shippedOrders: number; shippedValue: number;
    fillRatePct: number | null; orderedUnits: number; coveredUnits: number;
    stockValue: number;
    atRiskOrders: number; valueAtRisk: number;
    productsNeedingAction: number;
  };
  pipeline: { status: OrderStatus; orders: number; units: number; value: number }[];
  storages: {
    warehouseId: string; name: string; capacity: number; onHand: number;
    reserved: number; free: number; usedPct: number; stockValue: number;
  }[];
  trend: { day: string; ordersCreated: number; unitsReceived: number; unitsShipped: number }[];
  stockHealth: {
    sku: string; name: string; unitPrice: number; onHand: number; reserved: number; available: number;
    openDemand: number; openOrders: number; net: number; reorderPoint: number; shipped14d: number;
    daysOfCover: number | null; status: StockStatus; suggested: number;
  }[];
  blockers: { sku: string; orders: number; shortUnits: number; valueAtRisk: number }[];
  atRiskOrders: { orderId: string; customer: string; priority: Priority; value: number; blockedBy: string[]; shortUnits: number }[];
  customers: { customerId: string; name: string; segment: string; orders: number; value: number; shippedValue: number }[];
  insights: { severity: Severity; title: string; detail: string }[];
  sql: Record<'pipeline' | 'fillRate' | 'storages' | 'trend' | 'stockHealth' | 'atRisk' | 'customers', string>;
}

@Injectable({ providedIn: 'root' })
export class PostgresLabApi {
  private readonly base = `${environment.apiBaseUrl}/api/postgres-lab`;

  constructor(private http: HttpClient) {}

  summary(): Observable<LabSummary> { return this.http.get<LabSummary>(`${this.base}/summary`); }
  dashboard(): Observable<Dashboard> { return this.http.get<Dashboard>(`${this.base}/dashboard`); }
  loadSample(): Observable<WriteResponse> { return this.http.post<WriteResponse>(`${this.base}/reset`, {}); }
  clearAll(): Observable<WriteResponse> { return this.http.post<WriteResponse>(`${this.base}/clear`, {}); }

  saveWarehouse(input: WarehouseInput, editing: boolean): Observable<WriteResponse> {
    return editing
      ? this.http.put<WriteResponse>(`${this.base}/warehouses/${enc(input.warehouseId)}`, input)
      : this.http.post<WriteResponse>(`${this.base}/warehouses`, input);
  }
  deleteWarehouse(id: string): Observable<WriteResponse> {
    return this.http.delete<WriteResponse>(`${this.base}/warehouses/${enc(id)}`);
  }

  saveProduct(input: ProductInput, editing: boolean): Observable<WriteResponse> {
    return editing
      ? this.http.put<WriteResponse>(`${this.base}/products/${enc(input.sku)}`, input)
      : this.http.post<WriteResponse>(`${this.base}/products`, input);
  }
  deleteProduct(sku: string): Observable<WriteResponse> {
    return this.http.delete<WriteResponse>(`${this.base}/products/${enc(sku)}`);
  }

  saveCustomer(input: CustomerInput, id: string | null): Observable<WriteResponse> {
    return id
      ? this.http.put<WriteResponse>(`${this.base}/customers/${enc(id)}`, input)
      : this.http.post<WriteResponse>(`${this.base}/customers`, input);
  }
  deleteCustomer(id: string): Observable<WriteResponse> {
    return this.http.delete<WriteResponse>(`${this.base}/customers/${enc(id)}`);
  }

  moveStock(input: StockInput): Observable<WriteResponse> {
    return this.http.post<WriteResponse>(`${this.base}/stock`, input);
  }

  saveOrder(input: OrderInput, id: string | null): Observable<WriteResponse> {
    return id
      ? this.http.put<WriteResponse>(`${this.base}/orders/${enc(id)}`, input)
      : this.http.post<WriteResponse>(`${this.base}/orders`, input);
  }
  deleteOrder(id: string): Observable<WriteResponse> {
    return this.http.delete<WriteResponse>(`${this.base}/orders/${enc(id)}`);
  }
  orderAction(id: string, action: OrderAction): Observable<ActionResponse> {
    return this.http.post<ActionResponse>(`${this.base}/orders/${enc(id)}/${action}`, {});
  }
}

function enc(v: string): string {
  return encodeURIComponent(v);
}
