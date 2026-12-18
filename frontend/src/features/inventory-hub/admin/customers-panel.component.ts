import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InventoryApi } from '../data/inventory.api';
import { Customer, CustomerInput, SEGMENTS } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';
import { Latest } from '../shared/latest';

const blank = (): CustomerInput => ({ name: '', email: '', segment: 'consumer', city: '' });
const ROWS = 20;

@Component({
  selector: 'app-ih-customers',
  standalone: true,
  imports: [FormsModule, HelpComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    <div [class.split]="state.isAdmin">
      @if (state.isAdmin) {
        <form class="panel" (ngSubmit)="save()">
          <h3>{{ editing ? 'Edit ' + editing.customerId : 'New customer' }}</h3>
          <label>Name <input name="name" [(ngModel)]="form.name" required></label>
          <label>Email <input name="email" type="email" [(ngModel)]="form.email" required></label>
          <div class="two">
            <label>Segment <select name="segment" [(ngModel)]="form.segment">@for (s of segments; track s) { <option>{{ s }}</option> }</select></label>
            <label>City <input name="city" [(ngModel)]="form.city" required></label>
          </div>
          <div class="actions">
            <button class="btn primary" type="submit" [disabled]="state.importing()">{{ editing ? 'Save' : 'Add customer' }}</button>
            @if (editing) { <button class="btn" type="button" (click)="reset()">Cancel</button> }
          </div>
        </form>
      }
      <div class="panel">
        <div class="head">
          <h3>Customers <span class="muted">{{ f.num(total) }}</span></h3>
          <form class="actions" (ngSubmit)="search()">
            <input name="q" aria-label="Find customer" [(ngModel)]="q" placeholder="Name" style="width: 180px"><button class="btn small" type="submit">Search</button>
          </form>
        </div>
        <div class="table-wrap"><table data-testid="customers">
          <thead><tr><th>Id</th><th>Name</th><th>Email</th><th>Segment <app-ih-help key="segment" /></th><th>City</th><th class="r">Orders</th><th></th></tr></thead>
          <tbody>
            @for (c of rows; track c.customerId) {
              <tr [class.open]="editing === c"><td>{{ c.customerId }}</td><td><strong>{{ c.name }}</strong></td><td>{{ c.email }}</td><td>{{ c.segment }}</td><td>{{ c.city }}</td>
                <td class="r">{{ c.orderCount }}</td>
                <td>@if (state.isAdmin) {
                  <button class="link" type="button" (click)="edit(c)">Edit</button>
                  <button class="link danger" type="button" (click)="remove(c)" [disabled]="c.orderCount > 0">Delete</button> }</td></tr>
            } @empty { <tr><td colspan="7" class="muted">No customers found.</td></tr> }
          </tbody>
        </table></div>
        <div class="actions" style="margin-top: 12px">
          <button class="btn small" type="button" (click)="turn(-1)" [disabled]="offset === 0">Previous</button>
          <button class="btn small" type="button" (click)="turn(1)" [disabled]="offset + rows.length >= total">Next</button>
        </div>
      </div>
    </div>
  `,
})
export class CustomersPanelComponent {
  readonly f = format;
  readonly segments = SEGMENTS;
  rows: Customer[] = [];
  total = 0;
  q = '';
  /** The text of the list on screen; typing changes it only after "Search". */
  private searched = '';
  private readonly listRequest = new Latest();
  offset = 0;
  form = blank();
  editing: Customer | null = null;

  constructor(private api: InventoryApi, public state: InventoryState) {
    effect(() => { state.version(); this.load(); }, { allowSignalWrites: true });
  }

  search(): void { this.searched = this.q; this.offset = 0; this.load(); }
  load(): void {
    this.listRequest.run(this.api.customers(this.searched, this.offset, ROWS), { next: r => { this.rows = r.items; this.total = r.total; }, error: e => this.state.fail(e) });
  }
  turn(direction: 1 | -1): void { this.offset = Math.max(0, this.offset + direction * ROWS); this.load(); }
  edit(c: Customer): void { this.editing = c; this.form = { name: c.name, email: c.email, segment: c.segment, city: c.city, version: c.version }; }
  reset(): void { this.editing = null; this.form = blank(); }

  save(): void {
    const call = this.editing ? this.api.updateCustomer(this.editing.customerId, this.form) : this.api.createCustomer(this.form);
    this.state.run(call, c => `${c.name} was saved.`, () => { this.reset(); this.load(); });
  }
  remove(c: Customer): void {
    if (confirm(`Delete ${c.name}?`)) this.state.run(this.api.deleteCustomer(c.customerId), `${c.name} was deleted.`, () => this.load());
  }
}
