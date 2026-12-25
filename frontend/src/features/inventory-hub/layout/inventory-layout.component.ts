import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { InventoryApi } from '../data/inventory.api';
import { ImportJob } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';

const FAST_MS = 1500;
const SLOW_MS = 15_000;

/** Title, tabs, messages and the import progress bar. The tab itself is drawn by the router. */
@Component({
  selector: 'app-inventory-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PageHeaderComponent],
  templateUrl: './inventory-layout.component.html',
  styleUrls: ['../shared/ih.scss', './inventory-layout.component.scss'],
})
export class InventoryLayoutComponent implements OnInit, OnDestroy {
  job: ImportJob | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private started?: Subscription;

  readonly tabs = [
    { path: '/inventory-hub', label: 'Dashboard', exact: true },
    { path: '/inventory-hub/orders', label: 'Orders', exact: false },
    { path: '/inventory-hub/shipments', label: 'Shipments', exact: false },
    { path: '/inventory-hub/admin', label: 'Admin', exact: false },
    { path: '/inventory-hub/monitoring', label: 'Monitoring', exact: false },
    { path: '/inventory-hub/learn', label: 'How it works', exact: false },
  ];

  constructor(public state: InventoryState, private api: InventoryApi) {}

  ngOnInit(): void {
    this.state.notice.set(null);
    this.state.loadMe();
    this.started = this.state.importStarted$.subscribe(() => this.watchImport());
    this.watchImport();
  }
  ngOnDestroy(): void { clearTimeout(this.timer); this.started?.unsubscribe(); }

  /** Asks often while an import runs, rarely otherwise (someone else may start one). */
  private watchImport(): void {
    this.api.latestImport().subscribe({
      next: ({ job }) => {
        const wasRunning = this.state.importing();
        const running = job?.status === 'queued' || job?.status === 'running';
        this.job = running ? job : null;
        this.state.importing.set(running);
        if (wasRunning && !running && job) {
          this.state.notice.set({ kind: job.status === 'done' ? 'ok' : 'error', text: job.message });
          this.state.version.update(v => v + 1);
        }
        this.again(running ? FAST_MS : SLOW_MS);
      },
      error: () => this.again(SLOW_MS),
    });
  }
  private again(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.watchImport(), ms);
  }
}
