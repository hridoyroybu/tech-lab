import { Component } from '@angular/core';
import { InventoryState } from '../data/inventory.state';
import { CustomersPanelComponent } from './customers-panel.component';
import { ProductsPanelComponent } from './products-panel.component';
import { SamplesPanelComponent } from './samples-panel.component';
import { StockPanelComponent } from './stock-panel.component';
import { StoragesPanelComponent } from './storages-panel.component';

type Panel = 'storages' | 'products' | 'stock' | 'customers' | 'samples';

@Component({
  selector: 'app-ih-admin',
  standalone: true,
  imports: [StoragesPanelComponent, ProductsPanelComponent, StockPanelComponent, CustomersPanelComponent, SamplesPanelComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    @if (state.me() && !state.isAdmin) {
      <div class="warn" data-testid="view-only">You can look at everything here, but only people listed in INVENTORY_ADMIN_EMAILS can make changes.</div>
    }
    <div class="actions" style="margin-bottom: 14px" role="tablist">
      @for (p of panels; track p.key) {
        <button class="btn" type="button" role="tab" [attr.aria-selected]="panel === p.key" [class.primary]="panel === p.key" (click)="panel = p.key">{{ p.label }}</button>
      }
    </div>
    @switch (panel) {
      @case ('storages') { <app-ih-storages /> }
      @case ('products') { <app-ih-products /> }
      @case ('stock') { <app-ih-stock /> }
      @case ('customers') { <app-ih-customers /> }
      @case ('samples') { <app-ih-samples /> }
    }
  `,
})
export class InventoryAdminComponent {
  panel: Panel = 'storages';
  readonly panels: { key: Panel; label: string }[] = [
    { key: 'storages', label: 'Storages' }, { key: 'products', label: 'Products' }, { key: 'stock', label: 'Stock' },
    { key: 'customers', label: 'Customers' }, { key: 'samples', label: 'Sample data' },
  ];
  constructor(public state: InventoryState) {}
}
