import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InventoryApi } from '../data/inventory.api';
import { Product, ProductInput } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';
import { Latest } from '../shared/latest';

const blank = (): ProductInput => ({ sku: '', name: '', category: '', unitPrice: 1, reorderPoint: 10 });
const ROWS = 50;

@Component({
  selector: 'app-ih-products',
  standalone: true,
  imports: [FormsModule, HelpComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    <div [class.split]="state.isAdmin">
      @if (state.isAdmin) {
        <form class="panel" (ngSubmit)="save()">
          <h3>{{ editing ? 'Edit ' + editing.sku : 'New product' }}</h3>
          <label>SKU (product code) <input name="sku" [(ngModel)]="form.sku" [disabled]="!!editing" placeholder="ELC-900" required></label>
          <label>Name <input name="name" [(ngModel)]="form.name" required></label>
          <label>Category <input name="category" [(ngModel)]="form.category" required></label>
          <div class="two">
            <label>Price ($) <input name="unitPrice" type="number" min="0" step="0.01" [(ngModel)]="form.unitPrice" required></label>
            <label>Reorder point <input name="reorderPoint" type="number" min="0" [(ngModel)]="form.reorderPoint" required></label>
          </div>
          <div class="actions">
            <button class="btn primary" type="submit" [disabled]="state.importing()">{{ editing ? 'Save' : 'Add product' }}</button>
            @if (editing) { <button class="btn" type="button" (click)="reset()">Cancel</button> }
          </div>
        </form>
      }
      <div class="panel">
        <div class="head">
          <h3>Products <span class="muted">{{ f.num(matches.length) }}</span></h3>
          <div class="actions">
            <input name="find" aria-label="Find product" [(ngModel)]="find" placeholder="SKU, name or category" style="width: 200px">
            <button class="btn small" type="button" (click)="archived = !archived; load()">{{ archived ? 'Show active' : 'Show archived' }}</button>
          </div>
        </div>
        <div class="table-wrap"><table data-testid="products">
          <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th class="r">Price</th><th class="r">On hand <app-ih-help key="onHand" /></th>
            <th class="r">Reserved <app-ih-help key="reserved" /></th><th class="r">Reorder point <app-ih-help key="reorderPoint" /></th><th></th></tr></thead>
          <tbody>
            @for (p of matches.slice(0, limit); track p.sku) {
              <tr [class.open]="editing === p">
                <td><strong>{{ p.sku }}</strong></td><td>{{ p.name }}</td><td>{{ p.category }}</td><td class="r">{{ f.exact(p.unitPrice) }}</td>
                <td class="r">{{ f.num(p.onHand) }}</td><td class="r">{{ f.num(p.reserved) }}</td><td class="r">{{ p.reorderPoint }}</td>
                <td>@if (state.isAdmin && p.archived) {
                  <button class="link" type="button" (click)="restore(p)">Restore</button>
                } @else if (state.isAdmin) {
                  <button class="link" type="button" (click)="edit(p)">Edit</button>
                  <button class="link danger" type="button" (click)="archive(p)">Archive</button> }</td>
              </tr>
            } @empty { <tr><td colspan="8" class="muted">No products found.</td></tr> }
          </tbody>
        </table></div>
        @if (matches.length > limit) { <button class="link" type="button" (click)="limit = matches.length">Show all {{ matches.length }}</button> }
        <p class="muted">Products are archived, not deleted, because old orders and the stock history still mention them. You can restore them at any time.</p>
      </div>
    </div>
  `,
})
export class ProductsPanelComponent {
  readonly f = format;
  rows: Product[] = [];
  find = '';
  archived = false;
  limit = ROWS;
  form = blank();
  editing: Product | null = null;
  private readonly listRequest = new Latest();

  constructor(private api: InventoryApi, public state: InventoryState) {
    effect(() => { state.version(); this.load(); }, { allowSignalWrites: true });
  }

  get matches(): Product[] {
    const text = this.find.trim().toLowerCase();
    return text ? this.rows.filter(p => `${p.sku} ${p.name} ${p.category}`.toLowerCase().includes(text)) : this.rows;
  }

  load(): void { this.listRequest.run(this.api.products(this.archived), { next: r => { this.rows = r.items; }, error: e => this.state.fail(e) }); }
  edit(p: Product): void {
    this.editing = p;
    this.form = { sku: p.sku, name: p.name, category: p.category, unitPrice: p.unitPrice, reorderPoint: p.reorderPoint, version: p.version };
  }
  reset(): void { this.editing = null; this.form = blank(); }

  save(): void {
    const call = this.editing ? this.api.updateProduct(this.form) : this.api.createProduct(this.form);
    this.state.run(call, p => `${p.sku} was saved.`, () => { this.reset(); this.load(); });
  }
  restore(p: Product): void { this.state.run(this.api.restoreProduct(p.sku), `${p.sku} can be ordered again.`, () => this.load()); }
  archive(p: Product): void {
    if (confirm(`Archive ${p.sku}? It can no longer be ordered.`)) this.state.run(this.api.archiveProduct(p.sku), `${p.sku} was archived.`, () => this.load());
  }
}
