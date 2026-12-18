import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InventoryApi } from '../data/inventory.api';
import { Customer, OrderDetail, OrderInput, PRIORITIES, Priority, Product } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { Latest } from '../shared/latest';

/** Creates a new order, or edits one that still waits for stock. */
@Component({
  selector: 'app-ih-order-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './ih-order-form.component.html',
  styleUrls: ['../shared/ih.scss', './ih-order-form.component.scss'],
})
export class OrderFormComponent implements OnInit {
  @Input() order: OrderDetail | null = null;
  @Output() saved = new EventEmitter<OrderDetail>();
  @Output() cancelled = new EventEmitter<void>();

  readonly f = format;
  readonly priorities = PRIORITIES;
  products: Product[] = [];
  customers: Customer[] = [];
  busy = false;

  regionId = '';
  customerId = '';
  priority: Priority = 'standard';
  orderDate = '';
  note = '';
  lines: { sku: string; quantity: number }[] = [{ sku: '', quantity: 1 }];

  /** One key per form: pressing "Create" again after a lost connection can't make a second order. */
  private readonly idempotencyKey = crypto.randomUUID();
  private readonly customerRequest = new Latest();
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor(private api: InventoryApi, public state: InventoryState) {}

  ngOnInit(): void {
    const o = this.order;
    if (o) {
      Object.assign(this, { regionId: o.regionId, customerId: o.customerId, priority: o.priority, orderDate: o.orderDate, note: o.note ?? '' });
      this.lines = o.lines.map(l => ({ sku: l.sku, quantity: l.quantity }));
    } else {
      this.regionId = this.state.me()?.regions[0]?.regionId ?? '';
    }
    this.api.products().subscribe({ next: r => { this.products = r.items; }, error: e => this.state.fail(e) });
    this.findCustomers('');
  }

  /** Waits until typing stops, then asks for matching names. */
  customerTyped(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.findCustomers(text), 250);
  }

  product(sku: string): Product | undefined { return this.products.find(p => p.sku === sku.trim().toUpperCase()); }
  get customerName(): string { return this.customers.find(c => c.customerId === this.customerId)?.name ?? (this.order?.customerId === this.customerId ? this.order.customerName : ''); }
  get total(): number { return this.lines.reduce((n, l) => n + (this.product(l.sku)?.unitPrice ?? 0) * (l.quantity || 0), 0); }

  addLine(): void { this.lines.push({ sku: '', quantity: 1 }); }
  removeLine(index: number): void { this.lines.splice(index, 1); }

  save(): void {
    const input: OrderInput = {
      customerId: this.customerId.trim(), priority: this.priority, note: this.note || undefined, orderDate: this.orderDate || undefined,
      lines: this.lines.filter(l => l.sku.trim()).map(l => ({ sku: l.sku.trim(), quantity: l.quantity })),
    };
    const call = this.order
      ? this.api.updateOrder(this.order.orderId, { ...input, version: this.order.version })
      : this.api.createOrder({ ...input, regionId: this.regionId }, this.idempotencyKey);
    this.busy = true;
    call.subscribe({ next: o => { this.busy = false; this.saved.emit(o); }, error: e => { this.busy = false; this.state.fail(e); } });
  }

  private findCustomers(text: string): void {
    this.customerRequest.run(this.api.customers(/^C-\d+$/i.test(text) ? '' : text), { next: r => { this.customers = r.items; }, error: e => this.state.fail(e) });
  }
}
