import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InventoryApi } from '../data/inventory.api';
import { Movement, StockInput, StockRow, Storage } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';
import { Latest } from '../shared/latest';

@Component({
  selector: 'app-ih-stock',
  standalone: true,
  imports: [FormsModule, HelpComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    <div [class.split]="state.isAdmin">
      @if (state.isAdmin) {
        <form class="panel" (ngSubmit)="move()">
          <h3>Change stock</h3>
          <label>What <select name="mode" [(ngModel)]="form.mode">
            <option value="receive">Receive: a delivery arrived</option>
            <option value="remove">Remove: damaged or lost</option>
            <option value="count">Count: set the real number</option>
          </select></label>
          <label>Storage <select name="storageId" [(ngModel)]="form.storageId" required>
            @for (s of storages; track s.storageId) { <option [value]="s.storageId">{{ s.storageId }} · {{ s.name }}</option> }
          </select></label>
          <label>Product (SKU) <input name="sku" [(ngModel)]="form.sku" list="ih-stock-products" autocomplete="off" required></label>
          <datalist id="ih-stock-products">@for (p of products; track p.sku) { <option [value]="p.sku">{{ p.name }}</option> }</datalist>
          <label>{{ form.mode === 'count' ? 'Counted units' : 'Units' }} <input name="quantity" type="number" min="0" [(ngModel)]="form.quantity" required></label>
          <label>Note (optional) <input name="note" [(ngModel)]="form.note" maxlength="300"></label>
          <button class="btn primary" type="submit" [disabled]="state.importing()">Save</button>
        </form>
      }
      <div>
        <div class="panel">
          <div class="head">
            <h3>Stock per storage</h3>
            <form class="actions" (ngSubmit)="load()">
              <select name="fStorage" aria-label="Filter by storage" [(ngModel)]="filter.storageId" (change)="load()" style="width: 150px">
                <option value="">All storages</option>@for (s of storages; track s.storageId) { <option>{{ s.storageId }}</option> }
              </select>
              <input name="fSku" aria-label="Filter by SKU" [(ngModel)]="filter.sku" placeholder="SKU" style="width: 110px">
              <button class="btn small" type="submit">Filter</button>
            </form>
          </div>
          <div class="table-wrap" style="max-height: 420px"><table data-testid="stock">
            <thead><tr><th>Storage</th><th>Product</th><th class="r">On hand <app-ih-help key="onHand" /></th><th class="r">Reserved <app-ih-help key="reserved" /></th>
              <th class="r">Available <app-ih-help key="available" /></th></tr></thead>
            <tbody>
              @for (r of rows; track r.storageId + r.sku) {
                <tr><td>{{ r.storageId }}</td><td><strong>{{ r.sku }}</strong><small>{{ r.productName }}</small></td>
                  <td class="r">{{ f.num(r.onHand) }}</td><td class="r">{{ f.num(r.reserved) }}</td><td class="r">{{ f.num(r.available) }}</td></tr>
              } @empty { <tr><td colspan="5" class="muted">No stock found.</td></tr> }
            </tbody>
          </table></div>
          @if (more) { <p class="muted">Only the first {{ rows.length }} rows are shown. Use the filter to find others.</p> }
        </div>
        <div class="panel">
          <h3>Latest stock changes <app-ih-help key="movement" /></h3>
          <div class="table-wrap" style="max-height: 320px"><table>
            <thead><tr><th>When</th><th>Storage</th><th>SKU</th><th>What</th><th class="r">On hand</th><th class="r">Reserved</th><th>Order / note</th></tr></thead>
            <tbody>
              @for (m of movements; track m.id) {
                <tr><td>{{ f.when(m.createdAt) }}</td><td>{{ m.storageId }}</td><td>{{ m.sku }}</td><td>{{ m.reason }}</td>
                  <td class="r">{{ signed(m.deltaOnHand) }}</td><td class="r">{{ signed(m.deltaReserved) }}</td><td>{{ m.ref ?? m.note ?? '' }}</td></tr>
              } @empty { <tr><td colspan="7" class="muted">Nothing yet.</td></tr> }
            </tbody>
          </table></div>
        </div>
      </div>
    </div>
  `,
})
export class StockPanelComponent {
  readonly f = format;
  rows: StockRow[] = [];
  more = false;
  movements: Movement[] = [];
  storages: Storage[] = [];
  products: { sku: string; name: string }[] = [];
  filter = { storageId: '', sku: '' };
  private readonly listRequest = new Latest();
  form: StockInput = { storageId: '', sku: '', mode: 'receive', quantity: 10, note: '' };

  constructor(private api: InventoryApi, public state: InventoryState) {
    effect(() => {
      state.version();
      this.load();
      const fail = { error: (e: any) => this.state.fail(e) };
      this.api.storages().subscribe({ next: r => { this.storages = r.items; this.form.storageId ||= r.items[0]?.storageId ?? ''; }, ...fail });
      this.api.products().subscribe({ next: r => { this.products = r.items; }, ...fail });
    }, { allowSignalWrites: true });
  }

  load(): void {
    this.listRequest.run(this.api.stock(this.filter.storageId, this.filter.sku), { next: r => { this.rows = r.items; this.more = r.more; }, error: e => this.state.fail(e) });
    this.api.movements().subscribe({ next: r => { this.movements = r.items; }, error: e => this.state.fail(e) });
  }
  move(): void {
    const { sku, storageId, note } = this.form;
    this.state.run(this.api.moveStock({ ...this.form, note: note || undefined }),
      r => `${sku.toUpperCase()} at ${storageId}: ${r.before} → ${r.onHand} units.`, () => this.load());
  }
  signed(n: number): string { return n > 0 ? `+${n}` : n ? String(n) : ''; }
}
