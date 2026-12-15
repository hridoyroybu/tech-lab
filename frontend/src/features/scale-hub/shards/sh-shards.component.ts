import { Component, computed, inject, signal } from '@angular/core';
import { ScaleApiService, ShardsView, describeError } from '../services/scale-api.service';
import { startPolling } from '../shared/poller';
import { SH_STYLES } from '../shared/scale-hub.styles';

/** Shard explorer: the 64 logical shards, which node owns each, and how full they are. */
@Component({
  selector: 'app-sh-shards',
  standalone: true,
  template: `
    @if (error()) { <div class="sh-error">{{ error() }}</div> }
    <p class="sh-muted">
      Application-level sharding: <code>sha256(account_id)</code> → first 8 bytes mod 64 → logical shard → physical node
      (from the <code>shard_map</code> table, version {{ view()?.version ?? '—' }}). Each node also refuses rows for shards it
      doesn't own (trigger, SQLSTATE SH001), so a stale router can't write to the wrong place.
    </p>

    <div class="sh-grid" style="margin-bottom:1rem">
      @for (n of totals(); track n.nodeId) {
        <div class="sh-card">
          <h3><span class="dot" [style.background]="color(n.nodeId)"></span> pg-shard-{{ n.nodeId }}</h3>
          <dl class="sh-kv">
            <dt>Logical shards</dt><dd>{{ n.shards }}</dd>
            <dt>Accounts</dt><dd>{{ n.accounts }}</dd>
            <dt>Payments</dt><dd>{{ n.payments }}</dd>
          </dl>
        </div>
      }
    </div>

    <div class="sh-card">
      <h3>Logical shards (colour = node, number = accounts)</h3>
      <div class="cells">
        @for (c of cells(); track c.shard) {
          <div class="cell" [style.borderColor]="color(c.nodeId)" [style.background]="c.accounts ? tint(c.nodeId) : 'transparent'"
               [title]="'shard ' + c.shard + ' → node ' + c.nodeId + ': ' + c.accounts + ' accounts, ' + c.payments + ' payments'">
            <span class="sh-muted">{{ c.shard }}</span>
            <b>{{ c.accounts || '' }}</b>
          </div>
        }
      </div>
    </div>
  `,
  styles: [SH_STYLES, `
    .cells { display: grid; grid-template-columns: repeat(16, 1fr); gap: 4px; }
    .cell { border: 2px solid; border-radius: 4px; padding: 2px 4px; min-height: 2.4rem; display: flex; flex-direction: column; font-size: .75rem; }
    .dot { display: inline-block; width: .7rem; height: .7rem; border-radius: 50%; margin-right: .3rem; }
    @media (max-width: 700px) { .cells { grid-template-columns: repeat(8, 1fr); } }
  `],
})
export class ShShardsComponent {
  private api = inject(ScaleApiService);
  view = signal<ShardsView | null>(null);
  error = signal('');

  cells = computed(() => {
    const v = this.view();
    if (!v) return [];
    const stats = new Map(v.nodes.flatMap(n => n.logicalShards.map(s => [s.shard, s] as const)));
    return v.map.map(m => ({ shard: m.logicalShard, nodeId: m.nodeId, accounts: stats.get(m.logicalShard)?.accounts ?? 0, payments: stats.get(m.logicalShard)?.payments ?? 0 }));
  });
  totals = computed(() => {
    const byNode = new Map<number, { nodeId: number; shards: number; accounts: number; payments: number }>();
    for (const c of this.cells()) {
      const t = byNode.get(c.nodeId) ?? { nodeId: c.nodeId, shards: 0, accounts: 0, payments: 0 };
      t.shards++; t.accounts += c.accounts; t.payments += c.payments;
      byNode.set(c.nodeId, t);
    }
    return [...byNode.values()].sort((a, b) => a.nodeId - b.nodeId);
  });

  color = (nodeId: number) => ['#6366f1', '#10b981', '#f59e0b', '#ef4444'][nodeId % 4];
  tint = (nodeId: number) => ['rgba(99,102,241,.15)', 'rgba(16,185,129,.15)', 'rgba(245,158,11,.15)', 'rgba(239,68,68,.15)'][nodeId % 4];

  constructor() {
    startPolling(async () => {
      try { this.view.set(await this.api.shards()); this.error.set(''); } catch (err) { this.error.set(describeError(err)); }
    }, 5000);
  }
}
