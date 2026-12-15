import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { PgDashboardComponent } from './dashboard/pg-dashboard.component';
import {
  ActionResponse,
  Customer,
  CustomerInput,
  LabOrder,
  LabSummary,
  OrderAction,
  OrderInput,
  OrderStatus,
  PostgresLabApi,
  Product,
  ProductInput,
  StockInput,
  TxResult,
  Warehouse,
  WarehouseInput,
  WriteResponse,
} from './postgres-lab.api';

type Tab = 'dashboard' | 'admin' | 'orders' | 'learn';
type AdminPanel = 'storages' | 'products' | 'stock' | 'customers';

interface LineDraft { sku: string; quantity: number; }

@Component({
  selector: 'app-postgres-lab',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, PgDashboardComponent],
  templateUrl: './postgres-lab.component.html',
  styleUrl: './postgres-lab.component.scss',
})
export class PostgresLabComponent implements OnInit {
  summary: LabSummary | null = null;
  loading = false;
  busy = false;
  notice: { kind: 'ok' | 'error'; text: string } | null = null;
  lastTx: TxResult | null = null;
  actionOrderId: string | null = null;

  tab: Tab = 'dashboard';
  /** Bumped after every change so the dashboard reloads. */
  dataVersion = 0;
  adminPanel: AdminPanel = 'storages';
  activeSql: 'schema' | 'allocation' | 'analytics' = 'schema';
  statusFilter: OrderStatus | 'all' = 'all';

  // Admin forms. editing* = the key being edited, null = creating.
  warehouseForm: WarehouseInput = blankWarehouse();
  editingWarehouse: string | null = null;
  productForm: ProductInput = blankProduct();
  editingProduct: string | null = null;
  customerForm: CustomerInput = blankCustomer();
  editingCustomer: string | null = null;
  stockForm: StockInput = { warehouseId: '', sku: '', mode: 'receive', quantity: 1, note: '' };

  // Order form
  orderForm: Omit<OrderInput, 'lines'> = blankOrder();
  orderLines: LineDraft[] = [{ sku: '', quantity: 1 }];
  editingOrder: string | null = null;

  readonly statuses: OrderStatus[] = ['pending', 'backordered', 'allocated', 'shipped', 'cancelled'];

  readonly tableNotes: Record<string, string> = {
    customers: 'Who places orders.',
    inventory: 'Composite PK: one stock row per storage and SKU.',
    order_items: 'Composite PK: one line number inside each order.',
    orders: 'Order header and workflow status.',
    products: 'SKU master data, price and reorder threshold.',
    shipments: 'Created when allocation succeeds.',
    stock_movements: 'Append-only ledger of every stock change.',
    stock_reservations: 'Composite FKs connect order lines to storage stock.',
    warehouses: 'Your storages: capacity and pick priority.',
  };

  constructor(private api: PostgresLabApi) {}

  ngOnInit(): void {
    this.loading = true;
    this.api.summary().subscribe({
      next: s => { this.summary = s; this.loading = false; this.prefillForms(); },
      error: e => { this.loading = false; this.fail(e); },
    });
  }

  // ── shared plumbing ─────────────────────────────────────────

  private run(call: Observable<WriteResponse>, after?: () => void): void {
    this.busy = true;
    call.subscribe({
      next: ({ message, summary }) => {
        this.summary = summary;
        this.dataVersion++;
        this.busy = false;
        this.notice = { kind: 'ok', text: message };
        after?.();
        this.prefillForms();
      },
      error: e => { this.busy = false; this.fail(e); },
    });
  }

  private fail(e: unknown): void {
    const err = e as HttpErrorResponse;
    const text = err?.error?.error ?? (err?.status === 0 ? 'Backend is not reachable.' : err?.message ?? 'Request failed.');
    this.notice = { kind: 'error', text };
  }

  /** Pick sensible defaults for selects once data exists. */
  private prefillForms(): void {
    const s = this.summary;
    if (!s) return;
    if (!s.warehouses.some(w => w.warehouseId === this.stockForm.warehouseId)) {
      this.stockForm.warehouseId = s.warehouses[0]?.warehouseId ?? '';
    }
    if (!s.products.some(p => p.sku === this.stockForm.sku)) {
      this.stockForm.sku = s.products[0]?.sku ?? '';
    }
    if (!s.customers.some(c => c.customerId === this.orderForm.customerId)) {
      this.orderForm.customerId = s.customers[0]?.customerId ?? '';
    }
  }

  dismissNotice(): void { this.notice = null; }

  loadSample(): void {
    if (!confirm('Replace ALL lab data with the sample data?')) return;
    this.lastTx = null;
    this.run(this.api.loadSample());
  }

  clearAll(): void {
    if (!confirm('Delete ALL storages, products, stock, customers and orders? You will start from an empty database.')) return;
    this.lastTx = null;
    this.run(this.api.clearAll());
  }

  // ── storages ────────────────────────────────────────────────

  saveWarehouse(): void {
    this.run(this.api.saveWarehouse(this.warehouseForm, !!this.editingWarehouse), () => this.cancelWarehouseEdit());
  }
  editWarehouse(w: Warehouse): void {
    this.editingWarehouse = w.warehouseId;
    this.warehouseForm = { warehouseId: w.warehouseId, name: w.name, region: w.region, capacityUnits: w.capacityUnits, pickPriority: w.pickPriority };
  }
  cancelWarehouseEdit(): void { this.editingWarehouse = null; this.warehouseForm = blankWarehouse(); }
  deleteWarehouse(w: Warehouse): void {
    if (confirm(`Delete storage ${w.warehouseId}?`)) this.run(this.api.deleteWarehouse(w.warehouseId));
  }
  usedPct(w: Warehouse): number { return Math.min(100, Math.round((w.usedUnits / w.capacityUnits) * 100)); }

  // ── products ────────────────────────────────────────────────

  saveProduct(): void {
    this.run(this.api.saveProduct(this.productForm, !!this.editingProduct), () => this.cancelProductEdit());
  }
  editProduct(p: Product): void {
    this.editingProduct = p.sku;
    this.productForm = { sku: p.sku, name: p.name, category: p.category, unitPrice: p.unitPrice, reorderPoint: p.reorderPoint };
  }
  cancelProductEdit(): void { this.editingProduct = null; this.productForm = blankProduct(); }
  deleteProduct(p: Product): void {
    if (confirm(`Delete product ${p.sku}?`)) this.run(this.api.deleteProduct(p.sku));
  }

  // ── customers ───────────────────────────────────────────────

  saveCustomer(): void {
    this.run(this.api.saveCustomer(this.customerForm, this.editingCustomer), () => this.cancelCustomerEdit());
  }
  editCustomer(c: Customer): void {
    this.editingCustomer = c.customerId;
    this.customerForm = { name: c.name, email: c.email, segment: c.segment, city: c.city };
  }
  cancelCustomerEdit(): void { this.editingCustomer = null; this.customerForm = blankCustomer(); }
  deleteCustomer(c: Customer): void {
    if (confirm(`Delete customer ${c.name}?`)) this.run(this.api.deleteCustomer(c.customerId));
  }

  // ── stock ───────────────────────────────────────────────────

  moveStock(): void {
    this.run(this.api.moveStock(this.stockForm), () => { this.stockForm.quantity = 1; this.stockForm.note = ''; });
  }
  stockFor(warehouseId: string, sku: string) {
    return this.summary?.inventory.find(i => i.warehouseId === warehouseId && i.sku === sku);
  }
  pickStockRow(warehouseId: string, sku: string): void {
    this.stockForm.warehouseId = warehouseId;
    this.stockForm.sku = sku;
  }

  // ── orders ──────────────────────────────────────────────────

  get visibleOrders(): LabOrder[] {
    const orders = this.summary?.orders ?? [];
    return this.statusFilter === 'all' ? orders : orders.filter(o => o.status === this.statusFilter);
  }

  statusCount(status: OrderStatus): number {
    return this.summary?.orders.filter(o => o.status === status).length ?? 0;
  }

  addLine(): void { this.orderLines.push({ sku: '', quantity: 1 }); }
  removeLine(i: number): void { this.orderLines.splice(i, 1); if (!this.orderLines.length) this.addLine(); }

  product(sku: string): Product | undefined { return this.summary?.products.find(p => p.sku === sku); }

  availableFor(sku: string): number {
    return this.summary?.inventory.filter(i => i.sku === sku).reduce((n, i) => n + i.available, 0) ?? 0;
  }

  get draftTotal(): number {
    return this.orderLines.reduce((sum, l) => sum + (this.product(l.sku)?.unitPrice ?? 0) * (Number(l.quantity) || 0), 0);
  }

  saveOrder(): void {
    const input: OrderInput = {
      ...this.orderForm,
      lines: this.orderLines.filter(l => l.sku).map(l => ({ sku: l.sku, quantity: Number(l.quantity) })),
    };
    this.run(this.api.saveOrder(input, this.editingOrder), () => this.cancelOrderEdit());
  }

  editOrder(o: LabOrder): void {
    this.editingOrder = o.orderId;
    this.orderForm = { customerId: o.customerId, priority: o.priority, orderDate: o.orderDate, note: o.note ?? '' };
    this.orderLines = o.lines.map(l => ({ sku: l.sku, quantity: l.quantity }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelOrderEdit(): void {
    this.editingOrder = null;
    const customerId = this.orderForm.customerId;
    this.orderForm = { ...blankOrder(), customerId };
    this.orderLines = [{ sku: '', quantity: 1 }];
  }

  deleteOrder(o: LabOrder): void {
    if (confirm(`Delete order ${o.orderId}?`)) this.run(this.api.deleteOrder(o.orderId));
  }

  act(o: LabOrder, action: OrderAction): void {
    if (action === 'cancel' && !confirm(`Cancel order ${o.orderId}? Reserved stock goes back to available.`)) return;
    this.actionOrderId = o.orderId;
    this.api.orderAction(o.orderId, action).subscribe({
      next: ({ result, summary }: ActionResponse) => {
        this.summary = summary;
        this.dataVersion++;
        this.lastTx = result;
        this.actionOrderId = null;
        this.notice = null;
      },
      error: e => { this.actionOrderId = null; this.fail(e); },
    });
  }

  can(o: LabOrder, action: OrderAction | 'edit' | 'delete'): boolean {
    switch (action) {
      case 'allocate': return o.status === 'pending' || o.status === 'backordered';
      case 'release': return o.status === 'allocated' || o.status === 'backordered';
      case 'ship': return o.status === 'allocated';
      case 'cancel': return o.status !== 'shipped' && o.status !== 'cancelled';
      case 'edit': return o.status === 'pending' || o.status === 'backordered';
      case 'delete': return o.status === 'pending' || o.status === 'backordered' || o.status === 'cancelled';
    }
  }

  // ── learn tab / formatting ──────────────────────────────────

  sqlText(): string { return this.summary?.sql[this.activeSql] ?? ''; }

  money(value: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
  }

  signed(n: number): string { return n > 0 ? `+${n}` : String(n); }

  time(iso: string): string { return new Date(iso).toLocaleString(); }
}

function blankWarehouse(): WarehouseInput {
  return { warehouseId: '', name: '', region: '', capacityUnits: 1000, pickPriority: 10 };
}
function blankProduct(): ProductInput {
  return { sku: '', name: '', category: '', unitPrice: 0, reorderPoint: 0 };
}
function blankCustomer(): CustomerInput {
  return { name: '', email: '', segment: 'consumer', city: '' };
}
function blankOrder(): Omit<OrderInput, 'lines'> {
  return { customerId: '', priority: 'standard', orderDate: new Date().toISOString().slice(0, 10), note: '' };
}
