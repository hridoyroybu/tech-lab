import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { InventoryApi } from '../data/inventory.api';
import { ORDER_STATUSES, OrderAction, OrderDetail, OrderFilter, OrderSummary, Page, PRIORITIES, Step } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';
import { Latest } from '../shared/latest';
import { OrderFormComponent } from './ih-order-form.component';

const NO_FILTER: OrderFilter = { q: '', status: '', priority: '', regionId: '', sku: '', from: '', to: '' };

/** Which buttons an order shows. The service checks the same rules again. */
const ACTIONS: Record<string, OrderAction[]> = {
  pending: ['allocate', 'cancel'], backordered: ['allocate', 'cancel'], allocated: ['ship', 'release', 'cancel'],
};

@Component({
  selector: 'app-ih-orders',
  standalone: true,
  imports: [FormsModule, HelpComponent, OrderFormComponent],
  templateUrl: './ih-orders.component.html',
  styleUrls: ['../shared/ih.scss', './ih-orders.component.scss'],
})
export class InventoryOrdersComponent {
  readonly f = format;
  readonly statuses = ORDER_STATUSES;
  readonly priorities = PRIORITIES;

  /** What is typed in the fields. It only counts after "Search"; until then the pages follow `searched`. */
  filter: OrderFilter = { ...NO_FILTER };
  private searched: OrderFilter = { ...NO_FILTER };
  page: Page<OrderSummary> | null = null;
  loading = false;
  /** Start of each page we visited, so "Previous" can go back. The first page has no cursor. */
  private cursors: (string | null)[] = [null];
  private readonly listRequest = new Latest();
  private readonly detailRequest = new Latest();

  detail: OrderDetail | null = null;
  steps: Step[] = [];
  busy = false;
  form: { order: OrderDetail | null } | null = null;

  constructor(private api: InventoryApi, public state: InventoryState, route: ActivatedRoute) {
    this.filter.q = route.snapshot.queryParamMap.get('q') ?? '';
    effect(() => { state.version(); this.search(); }, { allowSignalWrites: true });
  }

  get pageNumber(): number { return this.cursors.length; }
  get isFiltered(): boolean { return Object.values(this.filter).some(Boolean); }

  search(): void {
    this.searched = { ...this.filter };
    this.cursors = [null];
    this.load();
  }
  clearFilter(): void { this.filter = { ...NO_FILTER }; this.search(); }
  next(): void { this.cursors.push(this.page!.nextCursor); this.load(); }
  previous(): void { this.cursors.pop(); this.load(); }

  load(): void {
    this.loading = true;
    this.listRequest.run(this.api.orders(this.searched, this.cursors.at(-1)), {
      next: page => { this.page = page; this.loading = false; },
      error: e => { this.loading = false; this.state.fail(e); },
    });
  }

  toggle(order: OrderSummary): void {
    this.steps = [];
    this.detailRequest.cancel();
    if (this.detail?.orderId === order.orderId) { this.detail = null; return; }
    this.detail = null;
    this.detailRequest.run(this.api.order(order.orderId), { next: d => { this.detail = d; }, error: e => this.state.fail(e) });
  }

  actions(order: OrderSummary): OrderAction[] { return ACTIONS[order.status] ?? []; }
  canEdit(order: OrderSummary): boolean { return order.status === 'pending' || order.status === 'backordered'; }
  canDelete(order: OrderSummary): boolean { return this.canEdit(order) || order.status === 'cancelled'; }

  act(order: OrderSummary, action: OrderAction): void {
    this.busy = true;
    this.api.act(order.orderId, action).subscribe({
      next: result => {
        this.busy = false;
        // Another order may have been opened while this one was busy; then leave that one open.
        if (this.detail?.orderId === order.orderId) { this.steps = result.steps; this.detail = result.order; }
        this.updateRow(result.order);
        this.state.ok(result.finished
          ? `${order.orderId} is now ${result.order.status}.`
          : `${order.orderId} is in progress: another database is not answering. It will be finished automatically.`);
      },
      error: e => { this.busy = false; this.state.fail(e); },
    });
  }

  remove(order: OrderSummary): void {
    if (!confirm(`Delete ${order.orderId}?`)) return;
    this.state.run(this.api.deleteOrder(order.orderId), `${order.orderId} was deleted.`, () => { this.detail = null; this.load(); });
  }

  edit(order: OrderDetail | null): void { this.form = { order }; }

  saved(order: OrderDetail): void {
    const isNew = !this.form?.order;
    this.form = null;
    this.state.ok(`${order.orderId} was ${isNew ? 'created' : 'saved'}.`);
    if (isNew) { this.filter = { ...NO_FILTER }; this.detail = order; this.search(); } else { this.detail = order; this.updateRow(order); }
  }

  /** Shows the new values in the list without loading it again. */
  private updateRow(order: OrderDetail): void {
    if (this.page) this.page = { ...this.page, items: this.page.items.map(o => (o.orderId === order.orderId ? order : o)) };
  }
}
