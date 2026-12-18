import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { InventoryApi } from '../data/inventory.api';
import { Page, Shipment } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';
import { Latest } from '../shared/latest';

@Component({
  selector: 'app-ih-shipments',
  standalone: true,
  imports: [FormsModule, RouterLink, HelpComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    <section class="card">
      <div class="head">
        <h3>Shipments @if (page) { <span class="muted">{{ f.num(page.total) }} found</span> }</h3>
        <form class="actions" (ngSubmit)="search()">
          <select name="status" aria-label="Status" [(ngModel)]="filter.status" (change)="search()" style="width: 130px">
            <option value="">All statuses</option><option>created</option><option>packed</option><option>shipped</option>
          </select>
          <input name="storageId" aria-label="Storage" [(ngModel)]="filter.storageId" placeholder="Storage, e.g. DHK-MAIN" style="width: 180px">
          <input name="orderId" aria-label="Order" [(ngModel)]="filter.orderId" placeholder="Order, e.g. DHK-ORD-1001" style="width: 190px">
          <button class="btn primary" type="submit">Search</button>
        </form>
      </div>
      <p class="muted">One shipment is one parcel: what a single storage sends for an order. An order served by two storages has two shipments.</p>
      @if (page?.unavailableShards?.length) { <div class="warn">Shard {{ page!.unavailableShards.join(', ') }} is not reachable, so its shipments are missing.</div> }
      <div class="table-wrap">
        <table data-testid="shipments">
          <thead><tr><th>Shipment</th><th>Order</th><th>From storage</th><th class="r">Units <app-ih-help key="units" /></th>
            <th>Status <app-ih-help key="packed" /></th><th>Created</th><th>Shipped</th><th>Shard <app-ih-help key="shard" /></th><th></th></tr></thead>
          <tbody>
            @for (s of page?.items ?? []; track s.shipmentId) {
              <tr>
                <td><strong>{{ s.shipmentId }}</strong></td>
                <td><a class="link" routerLink="/inventory-hub/orders" [queryParams]="{ q: s.orderId }">{{ s.orderId }}</a></td>
                <td>{{ s.storageId }}</td><td class="r">{{ s.units }}</td>
                <td><span class="tag tag-{{ s.status }}">{{ s.status }}</span></td>
                <td>{{ f.when(s.createdAt) }}</td><td>{{ s.shippedAt ? f.when(s.shippedAt) : '–' }}</td>
                <td><span class="shard shard-{{ s.shardId }}">{{ s.shardId }}</span></td>
                <td>@if (s.status === 'created' && state.isAdmin) { <button class="btn small" type="button" (click)="pack(s)">Mark packed</button> }</td>
              </tr>
            } @empty { <tr><td colspan="9" class="muted">No shipments found.</td></tr> }
          </tbody>
        </table>
      </div>
      <div class="actions" style="margin-top: 12px">
        <button class="btn small" type="button" (click)="previous()" [disabled]="cursors.length === 1">Previous</button>
        <span class="muted">Page {{ cursors.length }}</span>
        <button class="btn small" type="button" (click)="next()" [disabled]="!page?.nextCursor">Next</button>
      </div>
    </section>
  `,
})
export class InventoryShipmentsComponent {
  readonly f = format;
  filter = { status: '', storageId: '', orderId: '' };
  /** The filter of the list on screen; typing changes it only after "Search". */
  private searched = { ...this.filter };
  private readonly listRequest = new Latest();
  page: Page<Shipment> | null = null;
  cursors: (string | null)[] = [null];

  constructor(private api: InventoryApi, public state: InventoryState) {
    effect(() => { state.version(); this.search(); }, { allowSignalWrites: true });
  }

  search(): void { this.searched = { ...this.filter }; this.cursors = [null]; this.load(); }
  next(): void { this.cursors.push(this.page!.nextCursor); this.load(); }
  previous(): void { this.cursors.pop(); this.load(); }

  pack(s: Shipment): void { this.state.run(this.api.pack(s.shipmentId), `${s.shipmentId} is packed.`, () => this.load()); }

  private load(): void {
    this.listRequest.run(this.api.shipments(this.searched, this.cursors.at(-1)), { next: p => { this.page = p; }, error: e => this.state.fail(e) });
  }
}
