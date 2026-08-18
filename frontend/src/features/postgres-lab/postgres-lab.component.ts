import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface TableCount {
  table: string;
  rows: number;
}

interface OrderLine {
  lineNo: number;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  reserved: number;
}

interface LabOrder {
  orderId: string;
  customer: string;
  segment: string;
  status: string;
  priority: string;
  orderDate: string;
  totalAmount: number;
  lines: OrderLine[];
}

interface InventoryRow {
  warehouseId: string;
  warehouseName: string;
  sku: string;
  productName: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
}

interface Relationship {
  from: string;
  to: string;
  type: string;
  note: string;
}

interface BackorderRow {
  order_id: string;
  line_no: number;
  sku: string;
  product_name: string;
  requested: number;
  available_network_wide: number;
}

interface ReservationRow {
  order_id: string;
  line_no: number;
  warehouse_id: string;
  sku: string;
  quantity: number;
  shipment_id: string | null;
}

interface LabSummary {
  counts: TableCount[];
  orders: LabOrder[];
  inventory: InventoryRow[];
  backorders: BackorderRow[];
  reservations: ReservationRow[];
  relationships: Relationship[];
  sql: {
    schema: string;
    allocation: string;
    analytics: string;
  };
}

interface AllocationLog {
  step: string;
  detail: string;
  sql?: string;
}

interface AllocationResult {
  success: boolean;
  orderId: string;
  status: string;
  logs: AllocationLog[];
}

@Component({
  selector: 'app-postgres-lab',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent],
  templateUrl: './postgres-lab.component.html',
  styleUrl: './postgres-lab.component.scss',
})
export class PostgresLabComponent implements OnInit {
  private readonly base = `${environment.apiBaseUrl}/api/postgres-lab`;

  summary: LabSummary | null = null;
  allocation: AllocationResult | null = null;
  loading = false;
  actionOrderId: string | null = null;
  activeSql: 'schema' | 'allocation' | 'analytics' = 'schema';

  readonly learningGoals = [
    'Model a realistic fulfillment domain with normalized tables.',
    'Read foreign keys, composite primary keys, and composite foreign keys in context.',
    'Use a transaction to reserve stock and create shipments together.',
    'See why row locks matter when two workers could allocate the same inventory.',
    'Run analytical queries for backorder risk and operational visibility.',
  ];

  readonly tableNotes: Record<string, string> = {
    customers: 'Who placed the order.',
    inventory: 'Composite PK: one stock row per warehouse and SKU.',
    order_items: 'Composite PK: one line number inside each order.',
    orders: 'Order header and workflow status.',
    products: 'SKU master data and reorder thresholds.',
    shipments: 'Created only after allocation succeeds.',
    stock_reservations: 'Composite FKs connect order lines to warehouse stock.',
    warehouses: 'Physical fulfillment locations.',
  };

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.http.get<LabSummary>(`${this.base}/summary`).subscribe({
      next: (summary) => {
        this.summary = summary;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  reset(): void {
    this.loading = true;
    this.allocation = null;
    this.http.post<LabSummary>(`${this.base}/reset`, {}).subscribe({
      next: (summary) => {
        this.summary = summary;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  allocate(orderId: string): void {
    this.actionOrderId = orderId;
    this.http.post<{ result: AllocationResult; summary: LabSummary }>(`${this.base}/allocate/${orderId}`, {}).subscribe({
      next: ({ result, summary }) => {
        this.allocation = result;
        this.summary = summary;
        this.actionOrderId = null;
      },
      error: () => {
        this.actionOrderId = null;
      },
    });
  }

  sqlText(): string {
    if (!this.summary) return '';
    return this.summary.sql[this.activeSql];
  }

  count(table: string): number {
    return this.summary?.counts.find(c => c.table === table)?.rows ?? 0;
  }

  inventoryForOrder(order: LabOrder): InventoryRow[] {
    const skus = new Set(order.lines.map(l => l.sku));
    return this.summary?.inventory.filter(i => skus.has(i.sku)) ?? [];
  }

  statusClass(status: string): string {
    return `status-${status}`;
  }

  priorityClass(priority: string): string {
    return `priority-${priority}`;
  }

  money(value: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
  }
}
