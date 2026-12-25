import { Component } from '@angular/core';
import { InventoryApi } from '../data/inventory.api';
import { InventoryState } from '../data/inventory.state';

@Component({
  selector: 'app-ih-samples',
  standalone: true,
  styleUrls: ['../shared/ih.scss'],
  template: `
    <div class="panel">
      <h3>Load sample data</h3>
      <p class="muted">Creates a believable company: half a year of orders, with storages, products, stock, shipments and some shortages to solve.
        <strong>Everything that is in the system now is replaced.</strong></p>
      <div class="actions">
        @for (s of sizes; track s.orders) {
          <button class="btn" type="button" (click)="load(s.orders, s.label)" [disabled]="!state.isAdmin || state.importing()">{{ s.label }} <span class="muted">{{ s.hint }}</span></button>
        }
        <button class="btn danger" type="button" (click)="load(0, '')" [disabled]="!state.isAdmin || state.importing()">Remove all data</button>
      </div>
      <p class="muted" style="margin-top: 12px">A background worker does this, so you can keep using the page. 100,000 orders use about 1.5 GB of disk in total.</p>
    </div>
  `,
})
export class SamplesPanelComponent {
  readonly sizes = [
    { orders: 1_000, label: '1,000 orders', hint: 'a few seconds' },
    { orders: 20_000, label: '20,000 orders', hint: 'about 10 seconds' },
    { orders: 100_000, label: '100,000 orders', hint: 'about 1 minute' },
  ];

  constructor(private api: InventoryApi, public state: InventoryState) {}

  load(orders: number, label: string): void {
    const question = orders ? `Replace all inventory data with a sample of ${label}?` : 'Remove ALL inventory data?';
    if (!confirm(question)) return;
    this.state.run(this.api.importSample(orders), 'Started. The progress is shown at the top.', () => this.state.importStarted());
  }
}
