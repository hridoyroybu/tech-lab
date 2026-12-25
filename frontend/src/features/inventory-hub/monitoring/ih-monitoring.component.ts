import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { concatMap, from, Observable } from 'rxjs';
import { describeError, InventoryApi } from '../data/inventory.api';
import { Check, IndexComparison, Monitoring, ShardInfo, TrailEntry } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';

const REFRESH_MS = 3000;

/** Shows what the system really does: which copy answers, which shard is asked, and whether all numbers agree. */
@Component({
  selector: 'app-ih-monitoring',
  standalone: true,
  imports: [HelpComponent, NgTemplateOutlet],
  templateUrl: './ih-monitoring.component.html',
  styleUrls: ['../shared/ih.scss', './ih-monitoring.component.scss'],
})
export class InventoryMonitoringComponent implements OnInit, OnDestroy {
  readonly f = format;
  data: Monitoring | null = null;
  error = '';
  live = true;
  sending = false;
  checks: Check[] | null = null;
  comparisons: IndexComparison[] | null = null;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private api: InventoryApi, private state: InventoryState) {}

  ngOnInit(): void { this.refresh(); }
  ngOnDestroy(): void { clearTimeout(this.timer); }

  refresh(): void {
    clearTimeout(this.timer);
    this.api.monitoring().subscribe({
      next: d => { this.data = d; this.error = ''; this.schedule(); },
      error: e => { this.error = describeError(e); this.schedule(); },
    });
  }
  toggleLive(): void { this.live = !this.live; this.refresh(); }
  private schedule(): void { if (this.live) this.timer = setTimeout(() => this.refresh(), REFRESH_MS); }

  /** Real requests, one after another. Compare how many shards each of them needs. */
  sendRequests(): void {
    const calls: Observable<unknown>[] = [
      this.api.orders({ regionId: 'DHK' }), this.api.orders({ regionId: 'CTG' }), this.api.orders({}),
      this.api.orders({ status: 'backordered' }), this.api.dashboard(), this.api.dashboard(),
    ];
    this.sending = true;
    from(calls).pipe(concatMap(call => call)).subscribe({
      complete: () => { this.sending = false; this.refresh(); },
      error: e => { this.sending = false; this.state.fail(e); },
    });
  }

  runChecks(): void { this.api.checks().subscribe({ next: r => { this.checks = r.checks; }, error: e => this.state.fail(e) }); }
  compareIndexes(): void { this.api.indexes().subscribe({ next: r => { this.comparisons = r.comparisons; }, error: e => this.state.fail(e) }); }

  orders(shard: ShardInfo): number { return shard.rows.find(r => r.table === 'orders')?.rows ?? 0; }
  share(shard: ShardInfo): number {
    const all = this.data!.shards.reduce((n, s) => n + this.orders(s), 0);
    return all ? Math.round((this.orders(shard) / all) * 100) : 0;
  }
  /** "shard-1-copy" → { shard 1, copy }. */
  parse(database: string): { label: string; css: string } {
    const [, id, copy] = /^shard-(\d+)(-copy)?$/.exec(database) ?? [];
    return id ? { label: `shard ${id}${copy ? ' copy' : ''}`, css: `shard-${id}` } : { label: database, css: 'shard-x' };
  }
  ofInstance(name: string): number { return this.data!.requests.filter(r => r.instance === name).length; }
  cacheText(r: TrailEntry): string { return r.cache.map(c => `${c.key}: ${c.hit ? 'found' : 'not found'}`).join(', '); }
  faster(c: IndexComparison): number { return Math.max(1, Math.round(c.withoutIndex.ms / Math.max(0.01, c.withIndex.ms))); }
}
